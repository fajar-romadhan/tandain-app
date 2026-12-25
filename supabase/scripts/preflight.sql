-- TANDAIN - Cek sebelum 003. Hanya membaca, tanpa menampilkan PIN atau nama klien.
select
  count(*) as total,
  count(*) filter (where owner_id is null) as tanpa_pemilik,
  count(*) filter (where not coalesce(locked,false)) as belum_terkunci,
  count(*) filter (where char_length(slug) < 16) as slug_pendek,
  count(*) filter (where btrim(coalesce(pin,'')) <> '') as punya_pin,
  count(*) filter (where char_length(btrim(coalesce(pin,''))) between 1 and 5) as pin_kurang_6,
  count(*) filter (where coalesce(quota,0) <= 0) as kuota_kosong_atau_nol,
  count(*) filter (where jsonb_array_length(coalesce(selected_file_names,'[]')) > coalesce(quota,0)) as pilihan_lebih_kuota,
  count(*) filter (where exists (select 1 from jsonb_array_elements(coalesce(photos,'[]')) f where coalesce(f->>'name','') = '')) as foto_tanpa_name,
  count(*) filter (where (select count(*) <> count(distinct f->>'name') from jsonb_array_elements(coalesce(photos,'[]')) f)) as nama_file_kembar
from public.projects;
select column_name, data_type from information_schema.columns
where table_schema='public' and table_name='projects' order by ordinal_position;
select policyname, roles, cmd, qual from pg_policies where schemaname='public' order by tablename, policyname;
