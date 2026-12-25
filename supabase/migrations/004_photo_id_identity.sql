-- =====================================================================
-- TANDAIN - DRAF Migrasi 004: Identitas Foto Berbasis Drive File ID
-- + RPC Metadata Ringan (Hemat Egress & CPU Bcrypt)
-- STATUS: DRAF — JANGAN DITERAPKAN KE DB LIVE SEBELUM UJI STAGING & IZIN FOUNDER!
-- Backward-compatible dengan frontend 003 (kolom & argumen baru opsional).
-- =====================================================================
begin;

-- 1. Tambah kolom selected_photo_ids (array Drive File ID unik)
alter table public.projects
  add column if not exists selected_photo_ids jsonb not null default '[]'::jsonb;

-- 2. Backfill aman untuk proyek eksisting: petakan selected_file_names -> photo.id
--    Bila terdapat nama file kembar, ambil kemunculan pertama agar tidak gagal migrasi.
update public.projects p
set selected_photo_ids = coalesce(
  (
    select jsonb_agg(to_jsonb(mapped.photo_id) order by mapped.ord)
    from (
      select
        s.ord,
        (
          select ph.item ->> 'id'
          from jsonb_array_elements(coalesce(p.photos, '[]'::jsonb)) with ordinality as ph(item, ph_ord)
          where (ph.item ->> 'name') = s.fname
            and coalesce(ph.item ->> 'id', '') <> ''
          order by ph.ph_ord
          limit 1
        ) as photo_id
      from jsonb_array_elements_text(coalesce(p.selected_file_names, '[]'::jsonb)) with ordinality as s(fname, ord)
    ) mapped
    where mapped.photo_id is not null
  ),
  '[]'::jsonb
)
where jsonb_array_length(coalesce(p.selected_photo_ids, '[]'::jsonb)) = 0
  and jsonb_array_length(coalesce(p.selected_file_names, '[]'::jsonb)) > 0;

-- 3. Perbarui client_get_project agar mengembalikan selected_photo_ids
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
      'selected_photo_ids', coalesce(v_proj.selected_photo_ids, '[]'::jsonb),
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

-- 4. RPC Polling Ringan tanpa array photos JSONB (menghemat >95% egress Supabase)
create or replace function public.client_get_project_meta(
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
    v_pin_check := public._tandain_verify_pin(v_proj.slug, v_proj.pin_hash, p_pin, p_device_id);
    if coalesce((v_pin_check ->> 'ok')::boolean, false) is not true then
      return v_pin_check;
    end if;
  end if;

  return jsonb_build_object(
    'ok', true,
    'code', 'OK',
    'meta', jsonb_build_object(
      'status', v_proj.status,
      'locked', v_proj.locked,
      'has_watermark', v_proj.has_watermark,
      'quota', v_proj.quota,
      'revision_round', coalesce(v_proj.revision_round, 1),
      'active_selector_device_id', v_proj.active_selector_device_id,
      'selected_file_names', coalesce(v_proj.selected_file_names, '[]'::jsonb),
      'selected_photo_ids', coalesce(v_proj.selected_photo_ids, '[]'::jsonb),
      'expires_at', v_proj.expires_at
    )
  );
end;
$$;

revoke all on function public.client_get_project_meta(text, text, text) from public;
grant execute on function public.client_get_project_meta(text, text, text) to anon, authenticated;

-- 5. Perbarui client_update_project agar mendukung p_selected_photo_ids (opsional, backward-compatible)
drop function if exists public.client_update_project(text, text, text, jsonb, text, boolean, text, timestamptz);

create or replace function public.client_update_project(
  p_slug text,
  p_pin text default null,
  p_device_id text default null,
  p_selected_file_names jsonb default null,
  p_status text default null,
  p_locked boolean default null,
  p_active_selector_device_id text default null,
  p_last_opened_at timestamptz default null,
  p_selected_photo_ids jsonb default null
) returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, extensions
as $$
declare
  v_proj public.projects%rowtype;
  v_pin_check jsonb;
  v_clean_ids jsonb;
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

  -- Jalur A (Utama - Anti Nama Kembar): validasi berdasarkan Drive File ID unik
  if p_selected_photo_ids is not null then
    if jsonb_typeof(p_selected_photo_ids) <> 'array' then
      return jsonb_build_object('ok', false, 'code', 'INVALID_PAYLOAD', 'error', 'selected_photo_ids harus berupa array.');
    end if;

    if exists (
      select 1
      from jsonb_array_elements(p_selected_photo_ids) as el
      where jsonb_typeof(el) <> 'string' or btrim(el #>> '{}') = ''
    ) then
      return jsonb_build_object('ok', false, 'code', 'INVALID_PAYLOAD', 'error', 'ID foto pilihan tidak valid.');
    end if;

    select coalesce(jsonb_agg(to_jsonb(t.pid) order by t.first_ord), '[]'::jsonb), count(*)
    into v_clean_ids, v_selected_count
    from (
      select el #>> '{}' as pid, min(ord) as first_ord
      from jsonb_array_elements(p_selected_photo_ids) with ordinality as u(el, ord)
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
    from jsonb_array_elements_text(v_clean_ids) as s(pid)
    where not exists (
      select 1
      from jsonb_array_elements(coalesce(v_proj.photos, '[]'::jsonb)) as p(item)
      where (p.item ->> 'id') = s.pid
    );

    if v_invalid_count > 0 then
      return jsonb_build_object(
        'ok', false,
        'code', 'INVALID_PHOTO_SELECTION',
        'error', 'Terdapat ID foto yang tidak ditemukan pada galeri ini.'
      );
    end if;

    -- Turunkan selected_file_names secara deterministik dari ID terpilih
    select coalesce(jsonb_agg(to_jsonb(mapped.fname) order by mapped.ord), '[]'::jsonb)
    into v_clean_names
    from (
      select
        s.ord,
        (
          select p.item ->> 'name'
          from jsonb_array_elements(coalesce(v_proj.photos, '[]'::jsonb)) as p(item)
          where (p.item ->> 'id') = s.pid
          limit 1
        ) as fname
      from jsonb_array_elements_text(v_clean_ids) with ordinality as s(pid, ord)
    ) mapped
    where mapped.fname is not null;

  -- Jalur B (Kompatibilitas Mundur 003): validasi berdasarkan nama file
  elsif p_selected_file_names is not null then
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

    select coalesce(jsonb_agg(to_jsonb(mapped.pid) order by mapped.ord), '[]'::jsonb)
    into v_clean_ids
    from (
      select
        s.ord,
        (
          select p.item ->> 'id'
          from jsonb_array_elements(coalesce(v_proj.photos, '[]'::jsonb)) with ordinality as p(item, ph_ord)
          where (p.item ->> 'name') = s.fname
          order by ph_ord
          limit 1
        ) as pid
      from jsonb_array_elements_text(v_clean_names) with ordinality as s(fname, ord)
    ) mapped
    where mapped.pid is not null;
  else
    v_clean_names := coalesce(v_proj.selected_file_names, '[]'::jsonb);
    v_clean_ids := coalesce(v_proj.selected_photo_ids, '[]'::jsonb);
    if greatest(jsonb_array_length(v_clean_names), jsonb_array_length(v_clean_ids)) > coalesce(v_proj.quota, 0) then
      return jsonb_build_object(
        'ok', false,
        'code', 'QUOTA_EXCEEDED',
        'quota', v_proj.quota,
        'error', format('Pilihan melebihi kuota maksimal %s foto.', v_proj.quota)
      );
    end if;
  end if;

  v_next_locked := v_proj.locked or coalesce(p_locked, false);

  if v_next_locked and jsonb_array_length(v_clean_names) = 0 and jsonb_array_length(v_clean_ids) = 0 then
    return jsonb_build_object('ok', false, 'code', 'EMPTY_SELECTION', 'error', 'Pilih minimal satu foto sebelum mengirim.');
  end if;

  if v_next_locked then
    v_next_status := 'udah_kirim';
    v_next_history := coalesce(v_proj.submission_history, '[]'::jsonb) || jsonb_build_array(
      jsonb_build_object(
        'round', coalesce(v_proj.revision_round, 1),
        'fileNames', v_clean_names,
        'photoIds', v_clean_ids,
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
    selected_photo_ids = v_clean_ids,
    status = v_next_status,
    locked = v_next_locked,
    active_selector_device_id = coalesce(left(nullif(btrim(p_active_selector_device_id), ''), 128), active_selector_device_id),
    submission_history = v_next_history,
    last_opened_at = v_now
  where id = v_proj.id;

  return jsonb_build_object(
    'ok', true,
    'code', 'OK',
    'status', v_next_status,
    'locked', v_next_locked,
    'selected_file_names', v_clean_names,
    'selected_photo_ids', v_clean_ids,
    'submission_history', v_next_history
  );
end;
$$;

revoke all on function public.client_update_project(text, text, text, jsonb, text, boolean, text, timestamptz, jsonb) from public;
grant execute on function public.client_update_project(text, text, text, jsonb, text, boolean, text, timestamptz, jsonb) to anon, authenticated;

commit;
