-- Venserf: perbaikan media profil/logo + CRUD pelanggan
-- Jalankan file ini di Supabase > SQL Editor (SQL New query > Run).
-- Aman dijalankan berulang karena semua pernyataan idempoten.
-- Sebaiknya jalankan juga semua file di database/migrations/ terlebih dahulu.

-- ---------------------------------------------------------------------------
-- 1. Kolom yang dipakai foto profil, logo vendor, dan detail ulasan
-- ---------------------------------------------------------------------------

alter table public.profiles add column if not exists avatar_url text;
alter table public.vendors add column if not exists logo_url text;
alter table public.reviews add column if not exists title text;
alter table public.reviews add column if not exists image_url text;

grant update (avatar_url) on public.profiles to authenticated;
grant update (logo_url) on public.vendors to authenticated;

-- ---------------------------------------------------------------------------
-- 2. Bucket Storage untuk avatar, logo, dan gambar layanan/ulasan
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
-- 3. RPC ulasan menyertakan customer_id agar pelanggan bisa mengubah/hapus
--    ulasannya sendiri dari halaman detail vendor.
-- ---------------------------------------------------------------------------

create or replace function public.get_vendor_reviews(p_vendor_id bigint)
returns table (
  id bigint,
  rating integer,
  title text,
  comment text,
  image_url text,
  created_at timestamptz,
  customer_id uuid,
  customer_full_name text,
  customer_avatar_url text
)
language sql
security definer
set search_path = ''
as $$
  select r.id, r.rating, r.title, r.comment, r.image_url, r.created_at,
         eo.customer_id,
         coalesce(nullif(trim(p.full_name), ''), 'Pengguna Venserf'),
         p.avatar_url
  from public.reviews r
  left join public.event_orders eo on eo.id = r.order_id
  left join public.profiles p on p.id = eo.customer_id
  where r.vendor_id = p_vendor_id
  order by r.created_at desc;
$$;

grant execute on function public.get_vendor_reviews(bigint) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 4. Pelanggan dapat membatalkan pesanan sebelum proses berjalan
-- ---------------------------------------------------------------------------

grant update (status) on public.event_orders to authenticated;

drop policy if exists "customers cancel own pending orders" on public.event_orders;
create policy "customers cancel own pending orders" on public.event_orders
  for update to authenticated
  using (
    customer_id = auth.uid()
    and status in ('draft', 'waiting_confirmation', 'waiting_payment', 'paid', 'confirmed')
  )
  with check (
    customer_id = auth.uid()
    and status = 'cancelled'
  );

-- ---------------------------------------------------------------------------
-- 5. Pelanggan dapat mengubah/menghapus ulasannya sendiri
-- ---------------------------------------------------------------------------

grant update (rating, title, comment, image_url) on public.reviews to authenticated;
grant delete on public.reviews to authenticated;

drop policy if exists "customers update own reviews" on public.reviews;
create policy "customers update own reviews" on public.reviews
  for update to authenticated
  using (
    exists (
      select 1 from public.event_orders eo
      where eo.id = reviews.order_id and eo.customer_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.event_orders eo
      where eo.id = reviews.order_id and eo.customer_id = auth.uid()
    )
  );

drop policy if exists "customers delete own reviews" on public.reviews;
create policy "customers delete own reviews" on public.reviews
  for delete to authenticated
  using (
    exists (
      select 1 from public.event_orders eo
      where eo.id = reviews.order_id and eo.customer_id = auth.uid()
    )
  );
