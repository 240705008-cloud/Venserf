-- Social features for Venserf: avatars, vendor contact channels, gallery reviews,
-- service image galleries, and customer/vendor conversations.
-- Semua pernyataan dibuat idempoten agar aman dijalankan ulang.

-- ---------------------------------------------------------------------------
-- Kolom baru pada tabel yang sudah ada
-- ---------------------------------------------------------------------------

alter table public.profiles
  add column if not exists avatar_url text;

alter table public.vendors
  add column if not exists logo_url text,
  add column if not exists whatsapp text,
  add column if not exists contact_email text,
  add column if not exists instagram text,
  add column if not exists telegram text,
  add column if not exists tiktok text,
  add column if not exists website text;

-- Policy insert reviews lama ("customers review completed own orders") sengaja
-- tidak diubah; dua kolom baru bersifat opsional sehingga policy tersebut tetap berlaku.
alter table public.reviews
  add column if not exists title text,
  add column if not exists image_url text;

-- Izinkan vendor mengisi kanal kontak baru (grant update lama hanya mencakup
-- name, category_id, location, description, phone).
grant update (logo_url, whatsapp, contact_email, instagram, telegram, tiktok, website)
  on public.vendors to authenticated;

-- ---------------------------------------------------------------------------
-- Galeri gambar layanan
-- ---------------------------------------------------------------------------

create table if not exists public.service_images (
  id bigint generated always as identity primary key,
  service_id bigint not null references public.services(id) on delete cascade,
  image_url text not null,
  caption text,
  position integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists service_images_service_id_position_idx
  on public.service_images (service_id, position);

-- ---------------------------------------------------------------------------
-- Percakapan dan pesan
-- ---------------------------------------------------------------------------

create table if not exists public.conversations (
  id bigint generated always as identity primary key,
  customer_id uuid not null references auth.users(id) on delete cascade,
  vendor_id bigint not null references public.vendors(id) on delete cascade,
  service_id bigint references public.services(id) on delete set null,
  order_id bigint references public.event_orders(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists conversations_participant_context_unique
  on public.conversations (
    customer_id,
    vendor_id,
    coalesce(service_id, 0),
    coalesce(order_id, 0)
  );

create table if not exists public.messages (
  id bigint generated always as identity primary key,
  conversation_id bigint not null references public.conversations(id) on delete cascade,
  sender_id uuid not null references auth.users(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 2000),
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists messages_conversation_created_idx
  on public.messages (conversation_id, created_at);

-- ---------------------------------------------------------------------------
-- Storage bucket publik untuk media (avatar, logo, gambar layanan/ulasan)
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'venserf-media',
  'venserf-media',
  true,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp']::text[]
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "venserf media public select" on storage.objects;
create policy "venserf media public select" on storage.objects
  for select to anon, authenticated
  using (bucket_id = 'venserf-media');

drop policy if exists "venserf media owner insert" on storage.objects;
create policy "venserf media owner insert" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'venserf-media'
    and split_part(name, '/', 1) = auth.uid()::text
  );

drop policy if exists "venserf media owner update" on storage.objects;
create policy "venserf media owner update" on storage.objects
  for update to authenticated
  using (
    bucket_id = 'venserf-media'
    and split_part(name, '/', 1) = auth.uid()::text
  )
  with check (
    bucket_id = 'venserf-media'
    and split_part(name, '/', 1) = auth.uid()::text
  );

drop policy if exists "venserf media owner delete" on storage.objects;
create policy "venserf media owner delete" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'venserf-media'
    and split_part(name, '/', 1) = auth.uid()::text
  );

-- ---------------------------------------------------------------------------
-- RLS dan policy untuk tabel baru
-- ---------------------------------------------------------------------------

alter table public.service_images enable row level security;
alter table public.conversations enable row level security;
alter table public.messages enable row level security;

-- service_images: publik untuk dibaca, hanya owner vendor yang boleh mengubah.
drop policy if exists "service images are public" on public.service_images;
create policy "service images are public" on public.service_images
  for select to anon, authenticated using (true);

drop policy if exists "vendor owner inserts service images" on public.service_images;
create policy "vendor owner inserts service images" on public.service_images
  for insert to authenticated
  with check (
    exists (
      select 1 from public.services s
      join public.vendors v on v.id = s.vendor_id
      where s.id = service_images.service_id and v.owner_id = auth.uid()
    )
  );

drop policy if exists "vendor owner updates service images" on public.service_images;
create policy "vendor owner updates service images" on public.service_images
  for update to authenticated
  using (
    exists (
      select 1 from public.services s
      join public.vendors v on v.id = s.vendor_id
      where s.id = service_images.service_id and v.owner_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.services s
      join public.vendors v on v.id = s.vendor_id
      where s.id = service_images.service_id and v.owner_id = auth.uid()
    )
  );

drop policy if exists "vendor owner deletes service images" on public.service_images;
create policy "vendor owner deletes service images" on public.service_images
  for delete to authenticated
  using (
    exists (
      select 1 from public.services s
      join public.vendors v on v.id = s.vendor_id
      where s.id = service_images.service_id and v.owner_id = auth.uid()
    )
  );

-- conversations: hanya pelanggan dan owner vendor yang terlibat.
drop policy if exists "participants read conversations" on public.conversations;
create policy "participants read conversations" on public.conversations
  for select to authenticated
  using (
    customer_id = auth.uid()
    or exists (
      select 1 from public.vendors v
      where v.id = conversations.vendor_id and v.owner_id = auth.uid()
    )
  );

drop policy if exists "customers insert conversations" on public.conversations;
create policy "customers insert conversations" on public.conversations
  for insert to authenticated
  with check (
    customer_id = auth.uid()
    and exists (
      select 1 from public.vendors v
      where v.id = conversations.vendor_id and v.is_active
    )
  );

drop policy if exists "participants update conversations" on public.conversations;
create policy "participants update conversations" on public.conversations
  for update to authenticated
  using (
    customer_id = auth.uid()
    or exists (
      select 1 from public.vendors v
      where v.id = conversations.vendor_id and v.owner_id = auth.uid()
    )
  )
  with check (
    customer_id = auth.uid()
    or exists (
      select 1 from public.vendors v
      where v.id = conversations.vendor_id and v.owner_id = auth.uid()
    )
  );

-- messages: pesan hanya bisa dibaca/ditulis oleh peserta percakapan.
drop policy if exists "participants read messages" on public.messages;
create policy "participants read messages" on public.messages
  for select to authenticated
  using (
    exists (
      select 1 from public.conversations c
      where c.id = messages.conversation_id
        and (
          c.customer_id = auth.uid()
          or exists (
            select 1 from public.vendors v
            where v.id = c.vendor_id and v.owner_id = auth.uid()
          )
        )
    )
  );

drop policy if exists "participants insert own messages" on public.messages;
create policy "participants insert own messages" on public.messages
  for insert to authenticated
  with check (
    sender_id = auth.uid()
    and exists (
      select 1 from public.conversations c
      where c.id = messages.conversation_id
        and (
          c.customer_id = auth.uid()
          or exists (
            select 1 from public.vendors v
            where v.id = c.vendor_id and v.owner_id = auth.uid()
          )
        )
    )
  );

drop policy if exists "participants update messages" on public.messages;
create policy "participants update messages" on public.messages
  for update to authenticated
  using (
    exists (
      select 1 from public.conversations c
      where c.id = messages.conversation_id
        and (
          c.customer_id = auth.uid()
          or exists (
            select 1 from public.vendors v
            where v.id = c.vendor_id and v.owner_id = auth.uid()
          )
        )
    )
  )
  with check (
    exists (
      select 1 from public.conversations c
      where c.id = messages.conversation_id
        and (
          c.customer_id = auth.uid()
          or exists (
            select 1 from public.vendors v
            where v.id = c.vendor_id and v.owner_id = auth.uid()
          )
        )
    )
  );

-- ---------------------------------------------------------------------------
-- Grants: tabel baru hanya untuk authenticated (kecuali service_images yang
-- publik untuk dibaca). Tidak ada grant anon pada conversations/messages.
-- ---------------------------------------------------------------------------

grant usage on schema public to authenticated;

grant select on public.service_images to anon, authenticated;
grant select, insert, update, delete on public.service_images to authenticated;

grant select, insert, update on public.conversations to authenticated;
grant select, insert, update on public.messages to authenticated;

grant usage, select on
  public.service_images_id_seq,
  public.conversations_id_seq,
  public.messages_id_seq
to authenticated;

-- ---------------------------------------------------------------------------
-- Helper RPC: data reviews dan ringkasan percakapan lintas tabel yang RLS-nya
-- tidak bisa dibaca langsung oleh publik/peserta lain.
-- ---------------------------------------------------------------------------

create or replace function public.get_vendor_reviews(p_vendor_id bigint)
returns table (
  id bigint,
  rating integer,
  title text,
  comment text,
  image_url text,
  created_at timestamptz,
  customer_full_name text,
  customer_avatar_url text
)
language sql
security definer
set search_path = ''
as $$
  select r.id, r.rating, r.title, r.comment, r.image_url, r.created_at,
         coalesce(nullif(trim(p.full_name), ''), 'Pengguna Venserf'),
         p.avatar_url
  from public.reviews r
  left join public.event_orders eo on eo.id = r.order_id
  left join public.profiles p on p.id = eo.customer_id
  where r.vendor_id = p_vendor_id
  order by r.created_at desc;
$$;

grant execute on function public.get_vendor_reviews(bigint) to anon, authenticated;
revoke all on function public.get_vendor_reviews(bigint) from public;

create or replace function public.get_conversation_summaries(p_user_id uuid)
returns table (
  id bigint,
  customer_id uuid,
  vendor_id bigint,
  service_id bigint,
  order_id bigint,
  created_at timestamptz,
  updated_at timestamptz,
  customer_name text,
  vendor_name text,
  service_name text
)
language sql
security definer
set search_path = ''
as $$
  select c.id, c.customer_id, c.vendor_id, c.service_id, c.order_id,
         c.created_at, c.updated_at,
         coalesce(nullif(trim(cp.full_name), ''), 'Pengguna Venserf'),
         v.name,
         s.name
  from public.conversations c
  left join public.profiles cp on cp.id = c.customer_id
  left join public.vendors v on v.id = c.vendor_id
  left join public.services s on s.id = c.service_id
  where p_user_id = auth.uid()
    and (
      c.customer_id = auth.uid()
      or exists (
        select 1 from public.vendors vv
        where vv.id = c.vendor_id and vv.owner_id = auth.uid()
      )
    )
  order by c.updated_at desc;
$$;

grant execute on function public.get_conversation_summaries(uuid) to authenticated;
revoke all on function public.get_conversation_summaries(uuid) from public, anon;
