-- Skema MVP database Venserf untuk Supabase/PostgreSQL

create table if not exists public.service_categories (
  id bigint generated always as identity primary key,
  name text not null unique,
  slug text not null unique,
  icon text,
  created_at timestamptz not null default now()
);

create table if not exists public.vendors (
  id bigint generated always as identity primary key,
  name text not null,
  category_id bigint not null references public.service_categories(id),
  location text not null,
  description text,
  phone text,
  is_verified boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.services (
  id bigint generated always as identity primary key,
  vendor_id bigint not null references public.vendors(id) on delete cascade,
  name text not null,
  description text,
  price bigint not null default 0 check (price >= 0),
  price_unit text not null default 'paket',
  minimum_order integer not null default 1 check (minimum_order >= 1),
  image_url text,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.availability_slots (
  id bigint generated always as identity primary key,
  service_id bigint not null references public.services(id) on delete cascade,
  start_at timestamptz not null,
  end_at timestamptz not null,
  status text not null default 'available'
    check (status in ('available', 'held', 'waiting', 'booked', 'blocked')),
  created_at timestamptz not null default now(),
  check (end_at > start_at)
);

create table if not exists public.event_orders (
  id bigint generated always as identity primary key,
  event_name text not null,
  event_date date not null,
  event_time time,
  location text not null,
  participant_count integer check (participant_count >= 1),
  customer_name text not null,
  customer_phone text,
  status text not null default 'draft'
    check (status in ('draft', 'waiting_payment', 'paid', 'confirmed', 'in_progress', 'completed', 'disputed', 'cancelled')),
  created_at timestamptz not null default now()
);

create table if not exists public.order_items (
  id bigint generated always as identity primary key,
  order_id bigint not null references public.event_orders(id) on delete cascade,
  service_id bigint not null references public.services(id),
  quantity integer not null default 1 check (quantity >= 1),
  unit_price bigint not null check (unit_price >= 0),
  status text not null default 'waiting_confirmation'
    check (status in ('waiting_confirmation', 'confirmed', 'rejected', 'cancelled', 'completed')),
  notes text,
  created_at timestamptz not null default now()
);

create table if not exists public.payments (
  id bigint generated always as identity primary key,
  order_id bigint not null references public.event_orders(id) on delete cascade,
  type text not null check (type in ('down_payment', 'settlement', 'refund')),
  amount bigint not null check (amount >= 0),
  status text not null default 'pending'
    check (status in ('pending', 'paid', 'failed', 'refunded')),
  provider_reference text,
  paid_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.quotations (
  id bigint generated always as identity primary key,
  order_id bigint references public.event_orders(id) on delete cascade,
  vendor_id bigint not null references public.vendors(id) on delete cascade,
  brief text not null,
  amount bigint check (amount >= 0),
  valid_until timestamptz,
  status text not null default 'sent'
    check (status in ('draft', 'sent', 'accepted', 'rejected', 'expired')),
  created_at timestamptz not null default now()
);

create table if not exists public.reviews (
  id bigint generated always as identity primary key,
  order_id bigint not null references public.event_orders(id) on delete cascade,
  vendor_id bigint not null references public.vendors(id) on delete cascade,
  rating integer not null check (rating between 1 and 5),
  comment text,
  created_at timestamptz not null default now(),
  unique (order_id, vendor_id)
);

create table if not exists public.disputes (
  id bigint generated always as identity primary key,
  order_id bigint not null references public.event_orders(id) on delete cascade,
  reason text not null,
  status text not null default 'open'
    check (status in ('open', 'reviewing', 'resolved', 'rejected')),
  resolution text,
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);

-- Aktifkan RLS untuk seluruh tabel MVP
alter table public.service_categories enable row level security;
alter table public.vendors enable row level security;
alter table public.services enable row level security;
alter table public.availability_slots enable row level security;
alter table public.event_orders enable row level security;
alter table public.order_items enable row level security;
alter table public.payments enable row level security;
alter table public.quotations enable row level security;
alter table public.reviews enable row level security;
alter table public.disputes enable row level security;

-- Policy latihan terbuka. Ganti dengan autentikasi dan policy per pengguna sebelum produksi.
do $$
declare
  table_name text;
  operation text;
begin
  foreach table_name in array array[
    'service_categories',
    'vendors',
    'services',
    'availability_slots',
    'event_orders',
    'order_items',
    'payments',
    'quotations',
    'reviews',
    'disputes'
  ]
  loop
    foreach operation in array array['select', 'insert', 'update', 'delete']
    loop
      execute format(
        'drop policy if exists "latihan %s %s" on public.%I',
        operation, table_name, table_name
      );
      if operation = 'insert' then
        execute format(
          'create policy "latihan %s %s" on public.%I for insert to anon with check (true)',
          operation, table_name, table_name
        );
      elsif operation = 'update' then
        execute format(
          'create policy "latihan %s %s" on public.%I for update to anon using (true) with check (true)',
          operation, table_name, table_name
        );
      else
        execute format(
          'create policy "latihan %s %s" on public.%I for %s to anon using (true)',
          operation, table_name, table_name, operation
        );
      end if;
    end loop;
  end loop;
end $$;

grant usage on schema public to anon;
grant select, insert, update, delete on
  public.service_categories,
  public.vendors,
  public.services,
  public.availability_slots,
  public.event_orders,
  public.order_items,
  public.payments,
  public.quotations,
  public.reviews,
  public.disputes
to anon;

grant usage, select on
  public.service_categories_id_seq,
  public.vendors_id_seq,
  public.services_id_seq,
  public.availability_slots_id_seq,
  public.event_orders_id_seq,
  public.order_items_id_seq,
  public.payments_id_seq,
  public.quotations_id_seq,
  public.reviews_id_seq,
  public.disputes_id_seq
to anon;

insert into public.service_categories (name, slug, icon)
select * from (values
  ('Katering', 'katering', 'utensils'),
  ('Venue', 'venue', 'building'),
  ('Pemateri & MC', 'pemateri-mc', 'person'),
  ('Dekorasi & Dekor', 'dekorasi', 'home')
) as seed(name, slug, icon)
where not exists (
  select 1 from public.service_categories category
  where category.slug = seed.slug
);

insert into public.vendors (name, category_id, location, description, is_verified)
select seed.name, category.id, seed.location, seed.description, true
from (values
  ('Nusa Catering Aceh', 'katering', 'Banda Aceh', 'Penyedia katering untuk acara kampus, keluarga, dan kantor.'),
  ('Rumoh Lambeut Hall', 'venue', 'Banda Aceh', 'Venue serbaguna untuk seminar, kajian, pertemuan, dan acara keluarga.'),
  ('Rizky Maulana', 'pemateri-mc', 'Banda Aceh', 'Pemateri dan moderator untuk kegiatan kampus dan komunitas.'),
  ('Aceh Decor Studio', 'dekorasi', 'Aceh Besar', 'Dekorasi, tenda, kursi, dan perlengkapan pendukung acara.')
) as seed(name, category_slug, location, description)
join public.service_categories category on category.slug = seed.category_slug
where not exists (
  select 1 from public.vendors vendor
  where vendor.name = seed.name
);

insert into public.services (vendor_id, name, description, price, price_unit, minimum_order, is_active)
select vendor.id, seed.name, seed.description, seed.price, seed.price_unit, seed.minimum_order, true
from (values
  ('Nusa Catering Aceh', 'Nasi Kotak Rapat', 'Nasi kotak dengan lauk, buah, dan air mineral.', 25000, 'porsi', 30),
  ('Rumoh Lambeut Hall', 'Sewa Aula Setengah Hari', 'Aula ber-AC, kursi, sound system dasar, dan area parkir.', 1800000, 'setengah hari', 1),
  ('Rizky Maulana', 'Sesi Pemateri Seminar', 'Pemateri untuk satu sesi seminar atau kajian.', 750000, 'sesi', 1),
  ('Aceh Decor Studio', 'Paket Tenda Mini', 'Tenda, kursi, meja, dan pemasangan untuk acara keluarga.', 1200000, 'paket', 1)
) as seed(vendor_name, name, description, price, price_unit, minimum_order)
join public.vendors vendor on vendor.name = seed.vendor_name
where not exists (
  select 1 from public.services service
  where service.vendor_id = vendor.id and service.name = seed.name
);
