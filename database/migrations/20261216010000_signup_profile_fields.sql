create or replace function public.create_profile_for_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, username, full_name, phone, address, bio, role)
  values (
    new.id,
    nullif(lower(trim(new.raw_user_meta_data ->> 'username')), ''),
    coalesce(nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''), 'Pengguna Venserf'),
    nullif(trim(new.raw_user_meta_data ->> 'phone'), ''),
    nullif(trim(new.raw_user_meta_data ->> 'address'), ''),
    nullif(trim(new.raw_user_meta_data ->> 'bio'), ''),
    case when new.raw_user_meta_data ->> 'role' = 'vendor' then 'vendor' else 'customer' end
  );
  return new;
end;
$$;

update public.profiles p
set username = coalesce(p.username, nullif(lower(trim(u.raw_user_meta_data ->> 'username')), '')),
    phone = coalesce(p.phone, nullif(trim(u.raw_user_meta_data ->> 'phone'), '')),
    address = coalesce(p.address, nullif(trim(u.raw_user_meta_data ->> 'address'), '')),
    bio = coalesce(p.bio, nullif(trim(u.raw_user_meta_data ->> 'bio'), ''))
from auth.users u
where p.id = u.id;
