-- TANDAIN - HOTFIX: tutup baca publik sekarang, sebelum migrasi 003.
-- Efek: SEMUA link galeri klien berhenti sampai 003 + frontend baru aktif.
-- Dashboard fotografer tetap jalan. Data tidak dihapus. Aman diulang.
begin;
drop policy if exists "projects_owner_select" on public.projects;
create policy "projects_owner_select" on public.projects
  for select to authenticated using (owner_id = (select auth.uid()));
drop policy if exists "projects_public_read" on public.projects;
drop policy if exists "Allow public access" on public.projects;
commit;
-- Harus tersisa 4 policy, semuanya {authenticated}:
select policyname, roles, cmd, qual from pg_policies
where schemaname = 'public' and tablename = 'projects' order by policyname;
