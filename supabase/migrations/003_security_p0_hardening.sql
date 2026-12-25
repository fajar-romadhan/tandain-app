-- =====================================================================
-- TANDAIN - Migrasi 003 (REVISI 2, hasil audit)
-- Urutan: preflight.sql -> uji di proyek STAGING -> persetujuan Founder -> live.
-- Merusak frontend lama: promote frontend baru segera setelah COMMIT.
-- PIN plaintext lama hilang permanen setelah COMMIT.
-- =====================================================================
begin;

-- Hentikan migrasi bila kolom yang dipakai RPC tidak ada di DB.
do $$
declare v_missing text;
begin
  select string_agg(c, ', ') into v_missing
  from unnest(array['id','slug','client_name','session_date','quota','pin','has_watermark',
    'status','locked','active_selector_device_id','photos','selected_file_names',
    'submission_history','revision_round','created_at','last_opened_at','expires_at',
    'studio_name','studio_whatsapp','wa_template','owner_id']) c
  where not exists (select 1 from information_schema.columns
    where table_schema='public' and table_name='projects' and column_name=c);
  if v_missing is not null then
    raise exception 'Kolom projects belum ada: %', v_missing;
  end if;
end $$;

create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------
-- 1. PIN Hashing: tambah pin_hash, migrasikan PIN eksisting, larang plaintext
-- ---------------------------------------------------------------------
alter table public.projects add column if not exists pin_hash text;

update public.projects
set
  pin_hash = extensions.crypt(btrim(pin), extensions.gen_salt('bf', 10)),
  pin = null
where pin is not null
  and btrim(pin) <> ''
  and pin_hash is null;

update public.projects
set pin = null
where pin is not null and btrim(pin) = '';

create or replace function public.projects_hash_pin_before_write()
returns trigger
language plpgsql
set search_path = pg_catalog, public, extensions
as $$
declare
  v_clean_pin text;
begin
  if tg_op = 'INSERT' then
    -- UPSERT ke baris yang sudah ada: biarkan PIN lewat ke trigger UPDATE,
    -- yang akan meng-hash dan mengosongkannya.
    if exists (select 1 from public.projects p where p.id = new.id) then
      return new;
    end if;

    -- Aturan slug hanya untuk proyek baru, sehingga link lama tetap bisa disimpan.
    if new.slug is null or new.slug !~ '^[a-z0-9][a-z0-9_-]{15,63}$' then
      raise exception 'Slug proyek baru minimal 16 karakter acak.' using errcode = '22023';
    end if;

    if new.pin is not null and btrim(new.pin) <> '' then
      v_clean_pin := btrim(new.pin);
      if char_length(v_clean_pin) < 6 or char_length(v_clean_pin) > 16 then
        raise exception 'PIN harus 6 sampai 16 karakter.' using errcode = '22023';
      end if;
      new.pin_hash := extensions.crypt(v_clean_pin, extensions.gen_salt('bf', 10));
    else
      new.pin_hash := null;
    end if;
    new.pin := null;
    return new;
  end if;

  if new.pin is not null then
    v_clean_pin := btrim(new.pin);
    if v_clean_pin = '' then
      new.pin_hash := null;
    else
      if char_length(v_clean_pin) < 6 or char_length(v_clean_pin) > 16 then
        raise exception 'PIN harus 6 sampai 16 karakter.' using errcode = '22023';
      end if;
      new.pin_hash := extensions.crypt(v_clean_pin, extensions.gen_salt('bf', 10));
    end if;
    new.pin := null;
  else
    new.pin_hash := old.pin_hash;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_projects_hash_pin on public.projects;
create trigger trg_projects_hash_pin
  before insert or update on public.projects
  for each row
  execute function public.projects_hash_pin_before_write();

-- Tanpa CHECK (pin is null): CHECK dievaluasi sebelum ON CONFLICT dan akan
-- menggagalkan ganti PIN lewat upsert. Trigger yang mengosongkan kolom pin.
alter table public.projects drop constraint if exists projects_pin_must_be_null;

-- 2. Slug: aturan ada di trigger INSERT di atas. CHECK ... NOT VALID tidak dipakai,
-- karena tetap berlaku pada setiap UPDATE baris lama.
alter table public.projects drop constraint if exists projects_slug_entropy_check;

-- ---------------------------------------------------------------------
-- 3. Tutup kebocoran RLS: hapus projects_public_read & batasi ke owner saja
-- ---------------------------------------------------------------------
alter table public.projects enable row level security;
alter table public.studio_profiles enable row level security;

revoke all on table public.projects from anon;
revoke all on table public.studio_profiles from anon;

drop policy if exists "projects_public_read" on public.projects;
drop policy if exists "projects_owner_select" on public.projects;
drop policy if exists "projects_owner_insert" on public.projects;
drop policy if exists "projects_owner_update" on public.projects;
drop policy if exists "projects_owner_delete" on public.projects;

create policy "projects_owner_select" on public.projects
  for select to authenticated
  using (owner_id = (select auth.uid()));

create policy "projects_owner_insert" on public.projects
  for insert to authenticated
  with check (owner_id = (select auth.uid()));

create policy "projects_owner_update" on public.projects
  for update to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

create policy "projects_owner_delete" on public.projects
  for delete to authenticated
  using (owner_id = (select auth.uid()));

drop policy if exists "studio_profiles_owner_all" on public.studio_profiles;
create policy "studio_profiles_owner_all" on public.studio_profiles
  for all to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

-- ---------------------------------------------------------------------
-- 4. Tabel Rate-Limit Percobaan PIN (Internal, tidak terekspos ke REST API)
-- ---------------------------------------------------------------------
create table if not exists public.pin_attempt_buckets (
  slug text not null,
  scope text not null check (scope in ('client', 'global', 'trusted')),
  bucket_key text not null,
  attempt_count integer not null default 0,
  window_started_at timestamptz not null default now(),
  locked_until timestamptz,
  primary key (slug, scope, bucket_key)
);

alter table public.pin_attempt_buckets enable row level security;
revoke all on table public.pin_attempt_buckets from public, anon, authenticated;

create index if not exists pin_attempt_buckets_cleanup_idx
  on public.pin_attempt_buckets (window_started_at);

-- ---------------------------------------------------------------------
-- 5. Helper Internal Verifikasi PIN + Rate Limiting Anti-Permanent-Lockout
-- ---------------------------------------------------------------------
create or replace function public._tandain_verify_pin(
  p_slug text,
  p_pin_hash text,
  p_pin_input text,
  p_device_id text default null
) returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, extensions
as $$
declare
  v_now timestamptz := now();
  v_headers jsonb;
  v_ip text;
  v_client_raw text;
  v_client_key text;
  v_client_bucket public.pin_attempt_buckets%rowtype;
  v_global_bucket public.pin_attempt_buckets%rowtype;
  v_retry_sec integer;
  v_next_client_count integer;
  v_next_global_count integer;
  v_trusted boolean;
  c_client_max constant integer := 5;
  c_client_window constant interval := interval '15 minutes';
  c_client_cooldown constant interval := interval '15 minutes';
  c_global_max constant integer := 30;
  c_global_window constant interval := interval '15 minutes';
  c_global_cooldown constant interval := interval '30 minutes';
begin
  if p_pin_hash is null then
    return jsonb_build_object('ok', true, 'code', 'OK');
  end if;

  if p_pin_input is null or btrim(p_pin_input) = '' then
    return jsonb_build_object('ok', false, 'code', 'PIN_REQUIRED');
  end if;

  begin
    v_headers := coalesce(nullif(current_setting('request.headers', true), ''), '{}')::jsonb;
  exception when others then
    v_headers := '{}'::jsonb;
  end;

  v_ip := btrim(split_part(
    coalesce(v_headers ->> 'cf-connecting-ip', v_headers ->> 'x-forwarded-for', ''),
    ',',
    1
  ));

  if v_ip <> '' then
    v_client_raw := 'ip:' || v_ip;
  else
    v_client_raw := 'dev:' || coalesce(nullif(btrim(p_device_id), ''), 'anon');
  end if;

  v_client_key := encode(extensions.digest(v_client_raw, 'sha256'), 'hex');

  -- Serialkan percobaan per galeri agar request paralel tidak lolos hitungan.
  perform pg_advisory_xact_lock(hashtextextended('tandain_pin:' || p_slug, 0));

  delete from public.pin_attempt_buckets
  where window_started_at < v_now - interval '24 hours'
    and (locked_until is null or locked_until < v_now);

  select * into v_client_bucket
  from public.pin_attempt_buckets
  where slug = p_slug and scope = 'client' and bucket_key = v_client_key
  for update;

  if found and v_client_bucket.locked_until is not null and v_client_bucket.locked_until > v_now then
    v_retry_sec := greatest(1, ceil(extract(epoch from (v_client_bucket.locked_until - v_now)))::integer);
    return jsonb_build_object('ok', false, 'code', 'RATE_LIMITED', 'retry_after_seconds', v_retry_sec);
  end if;

  select * into v_global_bucket
  from public.pin_attempt_buckets
  where slug = p_slug and scope = 'global' and bucket_key = 'all'
  for update;

  -- Klien yang pernah berhasil (24 jam) tidak ikut terblokir serangan orang lain.
  v_trusted := exists (
    select 1 from public.pin_attempt_buckets
    where slug = p_slug and scope = 'trusted' and bucket_key = v_client_key
  );

  if not v_trusted and v_global_bucket.locked_until is not null and v_global_bucket.locked_until > v_now then
    v_retry_sec := greatest(1, ceil(extract(epoch from (v_global_bucket.locked_until - v_now)))::integer);
    return jsonb_build_object('ok', false, 'code', 'RATE_LIMITED', 'retry_after_seconds', v_retry_sec);
  end if;

  if extensions.crypt(btrim(p_pin_input), p_pin_hash) = p_pin_hash then
    delete from public.pin_attempt_buckets
    where slug = p_slug and scope = 'client' and bucket_key = v_client_key;
    insert into public.pin_attempt_buckets (slug, scope, bucket_key, window_started_at)
    values (p_slug, 'trusted', v_client_key, v_now)
    on conflict (slug, scope, bucket_key) do update set window_started_at = excluded.window_started_at;
    return jsonb_build_object('ok', true, 'code', 'OK');
  end if;

  if not exists (
    select 1 from public.pin_attempt_buckets
    where slug = p_slug and scope = 'client' and bucket_key = v_client_key
  ) then
    v_next_client_count := 1;
    insert into public.pin_attempt_buckets (slug, scope, bucket_key, attempt_count, window_started_at, locked_until)
    values (p_slug, 'client', v_client_key, 1, v_now, null);
  else
    if v_client_bucket.window_started_at < v_now - c_client_window
       or (v_client_bucket.locked_until is not null and v_client_bucket.locked_until <= v_now) then
      v_next_client_count := 1;
      update public.pin_attempt_buckets
      set attempt_count = 1, window_started_at = v_now, locked_until = null
      where slug = p_slug and scope = 'client' and bucket_key = v_client_key;
    else
      v_next_client_count := v_client_bucket.attempt_count + 1;
      update public.pin_attempt_buckets
      set
        attempt_count = v_next_client_count,
        locked_until = case when v_next_client_count >= c_client_max then v_now + c_client_cooldown else null end
      where slug = p_slug and scope = 'client' and bucket_key = v_client_key;
    end if;
  end if;

  if not exists (
    select 1 from public.pin_attempt_buckets
    where slug = p_slug and scope = 'global' and bucket_key = 'all'
  ) then
    v_next_global_count := 1;
    insert into public.pin_attempt_buckets (slug, scope, bucket_key, attempt_count, window_started_at, locked_until)
    values (p_slug, 'global', 'all', 1, v_now, null);
  else
    if v_global_bucket.window_started_at < v_now - c_global_window
       or (v_global_bucket.locked_until is not null and v_global_bucket.locked_until <= v_now) then
      v_next_global_count := 1;
      update public.pin_attempt_buckets
      set attempt_count = 1, window_started_at = v_now, locked_until = null
      where slug = p_slug and scope = 'global' and bucket_key = 'all';
    else
      v_next_global_count := v_global_bucket.attempt_count + 1;
      update public.pin_attempt_buckets
      set
        attempt_count = v_next_global_count,
        locked_until = case when v_next_global_count >= c_global_max then v_now + c_global_cooldown else null end
      where slug = p_slug and scope = 'global' and bucket_key = 'all';
    end if;
  end if;

  if v_next_client_count >= c_client_max then
    return jsonb_build_object(
      'ok', false,
      'code', 'RATE_LIMITED',
      'retry_after_seconds', extract(epoch from c_client_cooldown)::integer
    );
  end if;

  return jsonb_build_object(
    'ok', false,
    'code', 'INVALID_PIN',
    'remaining_attempts', greatest(0, c_client_max - v_next_client_count)
  );
end;
$$;

revoke all on function public._tandain_verify_pin(text, text, text, text) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 6. RPC Baca Galeri Klien (output kolom terbatas; tanpa PIN/owner/Drive URL)
-- ---------------------------------------------------------------------
create or replace function public.client_get_project(
  p_slug text,
  p_pin text default null,
  p_device_id text default null
) returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, extensions
as $$
declare
  v_proj public.projects%rowtype;
  v_pin_check jsonb;
begin
  if p_slug is null or btrim(p_slug) = '' then
    return jsonb_build_object('ok', false, 'code', 'NOT_FOUND');
  end if;

  select * into v_proj
  from public.projects
  where slug = btrim(p_slug);

  if not found then
    return jsonb_build_object('ok', false, 'code', 'NOT_FOUND');
  end if;

  if v_proj.expires_at is not null and v_proj.expires_at <= now() then
    return jsonb_build_object('ok', false, 'code', 'EXPIRED');
  end if;

  if v_proj.pin_hash is not null then
    if p_pin is null or btrim(p_pin) = '' then
      return jsonb_build_object(
        'ok', false,
        'code', 'PIN_REQUIRED',
        'studio_name', coalesce(v_proj.studio_name, '')
      );
    end if;

    v_pin_check := public._tandain_verify_pin(v_proj.slug, v_proj.pin_hash, p_pin, p_device_id);
    if coalesce((v_pin_check ->> 'ok')::boolean, false) is not true then
      return v_pin_check;
    end if;
  end if;

  return jsonb_build_object(
    'ok', true,
    'code', 'OK',
    'project', jsonb_build_object(
      'id', v_proj.id,
      'slug', v_proj.slug,
      'client_name', v_proj.client_name,
      'session_date', v_proj.session_date,
      'quota', v_proj.quota,
      'has_pin', (v_proj.pin_hash is not null),
      'has_watermark', v_proj.has_watermark,
      'status', v_proj.status,
      'locked', v_proj.locked,
      'active_selector_device_id', v_proj.active_selector_device_id,
      'photos', coalesce(v_proj.photos, '[]'::jsonb),
      'selected_file_names', coalesce(v_proj.selected_file_names, '[]'::jsonb),
      'submission_history', coalesce(v_proj.submission_history, '[]'::jsonb),
      'revision_round', coalesce(v_proj.revision_round, 1),
      'created_at', v_proj.created_at,
      'last_opened_at', v_proj.last_opened_at,
      'expires_at', v_proj.expires_at,
      'studio_name', v_proj.studio_name,
      'studio_whatsapp', v_proj.studio_whatsapp,
      'wa_template', v_proj.wa_template
    )
  );
end;
$$;

revoke all on function public.client_get_project(text, text, text) from public;
grant execute on function public.client_get_project(text, text, text) to anon, authenticated;

-- ---------------------------------------------------------------------
-- 7. RPC Update Pilihan Klien (ganti overload 001; validasi PIN, kuota, locked)
-- ---------------------------------------------------------------------
drop function if exists public.client_update_project(text, jsonb, text, boolean, text, jsonb, timestamptz);

create or replace function public.client_update_project(
  p_slug text,
  p_pin text default null,
  p_device_id text default null,
  p_selected_file_names jsonb default null,
  p_status text default null,
  p_locked boolean default null,
  p_active_selector_device_id text default null,
  p_last_opened_at timestamptz default null
) returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, extensions
as $$
declare
  v_proj public.projects%rowtype;
  v_pin_check jsonb;
  v_clean_names jsonb;
  v_selected_count integer;
  v_invalid_count integer;
  v_next_locked boolean;
  v_next_status text;
  v_next_history jsonb;
  v_now timestamptz := now();
begin
  if p_slug is null or btrim(p_slug) = '' then
    return jsonb_build_object('ok', false, 'code', 'NOT_FOUND');
  end if;

  select * into v_proj
  from public.projects
  where slug = btrim(p_slug)
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'code', 'NOT_FOUND');
  end if;

  if v_proj.expires_at is not null and v_proj.expires_at <= v_now then
    return jsonb_build_object('ok', false, 'code', 'EXPIRED');
  end if;

  if v_proj.pin_hash is not null then
    v_pin_check := public._tandain_verify_pin(v_proj.slug, v_proj.pin_hash, p_pin, p_device_id);
    if coalesce((v_pin_check ->> 'ok')::boolean, false) is not true then
      return v_pin_check;
    end if;
  end if;

  if v_proj.locked is true then
    return jsonb_build_object(
      'ok', false,
      'code', 'PROJECT_LOCKED',
      'error', 'Pilihan foto sudah dikunci. Hubungi fotografer jika perlu revisi.'
    );
  end if;

  if p_selected_file_names is not null then
    if jsonb_typeof(p_selected_file_names) <> 'array' then
      return jsonb_build_object('ok', false, 'code', 'INVALID_PAYLOAD', 'error', 'selected_file_names harus berupa array.');
    end if;

    if exists (
      select 1
      from jsonb_array_elements(p_selected_file_names) as el
      where jsonb_typeof(el) <> 'string' or btrim(el #>> '{}') = ''
    ) then
      return jsonb_build_object('ok', false, 'code', 'INVALID_PAYLOAD', 'error', 'Nama file pilihan tidak valid.');
    end if;

    select coalesce(jsonb_agg(to_jsonb(t.fname) order by t.first_ord), '[]'::jsonb), count(*)
    into v_clean_names, v_selected_count
    from (
      select el #>> '{}' as fname, min(ord) as first_ord
      from jsonb_array_elements(p_selected_file_names) with ordinality as u(el, ord)
      group by el #>> '{}'
    ) t;

    if v_selected_count > coalesce(v_proj.quota, 0) then
      return jsonb_build_object(
        'ok', false,
        'code', 'QUOTA_EXCEEDED',
        'quota', v_proj.quota,
        'attempted', v_selected_count,
        'error', format('Pilihan melebihi kuota maksimal %s foto.', v_proj.quota)
      );
    end if;

    select count(*) into v_invalid_count
    from jsonb_array_elements_text(v_clean_names) as s(fname)
    where not exists (
      select 1
      from jsonb_array_elements(coalesce(v_proj.photos, '[]'::jsonb)) as p(item)
      where (p.item ->> 'name') = s.fname
    );

    if v_invalid_count > 0 then
      return jsonb_build_object(
        'ok', false,
        'code', 'INVALID_PHOTO_SELECTION',
        'error', 'Terdapat nama foto yang tidak ditemukan pada galeri ini.'
      );
    end if;
  else
    v_clean_names := coalesce(v_proj.selected_file_names, '[]'::jsonb);
  end if;

  v_next_locked := v_proj.locked or coalesce(p_locked, false);

  if v_next_locked and jsonb_array_length(v_clean_names) = 0 then
    return jsonb_build_object('ok', false, 'code', 'EMPTY_SELECTION', 'error', 'Pilih minimal satu foto sebelum mengirim.');
  end if;

  if v_next_locked then
    v_next_status := 'udah_kirim';
    v_next_history := coalesce(v_proj.submission_history, '[]'::jsonb) || jsonb_build_array(
      jsonb_build_object(
        'round', coalesce(v_proj.revision_round, 1),
        'fileNames', v_clean_names,
        'submittedAt', to_char(v_now at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
      )
    );
  else
    v_next_status := case
      when p_status = 'lagi_milih' then p_status
      else v_proj.status
    end;
    v_next_history := coalesce(v_proj.submission_history, '[]'::jsonb);
  end if;

  update public.projects set
    selected_file_names = v_clean_names,
    status = v_next_status,
    locked = v_next_locked,
    active_selector_device_id = coalesce(nullif(btrim(p_active_selector_device_id), ''), active_selector_device_id),
    submission_history = v_next_history,
    last_opened_at = v_now
  where id = v_proj.id;

  return jsonb_build_object(
    'ok', true,
    'code', 'OK',
    'status', v_next_status,
    'locked', v_next_locked,
    'selected_file_names', v_clean_names,
    'submission_history', v_next_history
  );
end;
$$;

revoke all on function public.client_update_project(text, text, text, jsonb, text, boolean, text, timestamptz) from public;
grant execute on function public.client_update_project(text, text, text, jsonb, text, boolean, text, timestamptz) to anon, authenticated;

commit;
