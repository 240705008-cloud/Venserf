-- Fallback: jika trigger signup belum membuat profil, API boleh membuat profil milik user sendiri.
-- Trigger public.create_profile_for_new_user() tetap menjadi jalur utama.
grant insert on public.profiles to authenticated;

drop policy if exists "users insert own profile" on public.profiles;
create policy "users insert own profile" on public.profiles
  for insert to authenticated
  with check (id = auth.uid());
