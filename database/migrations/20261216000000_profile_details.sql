alter table public.profiles
  add column if not exists username text,
  add column if not exists phone text,
  add column if not exists address text,
  add column if not exists bio text;

alter table public.profiles
  drop constraint if exists profiles_username_format_check;
alter table public.profiles
  add constraint profiles_username_format_check
  check (username is null or username ~ '^[a-z0-9_]{3,30}$');

create unique index if not exists profiles_username_unique
  on public.profiles (lower(username))
  where username is not null;
