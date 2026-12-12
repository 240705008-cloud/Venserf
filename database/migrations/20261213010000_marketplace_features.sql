-- Authenticated marketplace flow for Venserf.

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null,
  role text not null default 'customer' check (role in ('customer', 'vendor')),
  created_at timestamptz not null default now()
);

alter table public.vendors
  add column if not exists owner_id uuid references auth.users(id) on delete set null;
create unique index if not exists vendors_owner_id_unique
  on public.vendors(owner_id) where owner_id is not null;

alter table public.event_orders
  add column if not exists customer_id uuid references auth.users(id) on delete cascade;
alter table public.event_orders drop constraint if exists event_orders_status_check;
alter table public.event_orders add constraint event_orders_status_check
  check (status in ('draft', 'waiting_confirmation', 'waiting_payment', 'paid', 'confirmed', 'in_progress', 'completed', 'disputed', 'cancelled'));

alter table public.order_items
  add column if not exists availability_slot_id bigint references public.availability_slots(id);

create table if not exists public.rfqs (
  id bigint generated always as identity primary key,
  customer_id uuid not null references auth.users(id) on delete cascade,
  category_id bigint not null references public.service_categories(id),
  title text not null,
  brief text not null,
  event_date date not null,
  location text not null,
  budget bigint check (budget is null or budget >= 0),
  status text not null default 'open' check (status in ('open', 'quoted', 'accepted', 'closed')),
  created_at timestamptz not null default now()
);

alter table public.quotations
  add column if not exists rfq_id bigint references public.rfqs(id) on delete cascade;
create unique index if not exists quotations_one_reply_per_vendor_rfq
  on public.quotations(rfq_id, vendor_id) where rfq_id is not null;

create or replace function public.create_profile_for_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, full_name, role)
  values (
    new.id,
    coalesce(nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''), 'Pengguna Venserf'),
    case when new.raw_user_meta_data ->> 'role' = 'vendor' then 'vendor' else 'customer' end
  );
  return new;
end;
$$;

drop trigger if exists create_profile_after_signup on auth.users;
create trigger create_profile_after_signup
  after insert on auth.users
  for each row execute procedure public.create_profile_for_new_user();

insert into public.profiles (id, full_name, role)
select
  u.id,
  coalesce(nullif(trim(u.raw_user_meta_data ->> 'full_name'), ''), 'Pengguna Venserf'),
  case when u.raw_user_meta_data ->> 'role' = 'vendor' then 'vendor' else 'customer' end
from auth.users u
on conflict (id) do nothing;

create or replace function public.prevent_profile_role_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.role <> old.role then
    raise exception 'Peran akun tidak dapat diubah setelah pendaftaran.';
  end if;
  return new;
end;
$$;

drop trigger if exists prevent_profile_role_update on public.profiles;
create trigger prevent_profile_role_update
  before update on public.profiles
  for each row execute procedure public.prevent_profile_role_change();

drop function if exists public.get_vendor_bookings();
create function public.get_vendor_bookings()
returns table (
  order_item_id bigint,
  order_id bigint,
  service_name text,
  quantity integer,
  event_name text,
  event_date date,
  event_time time,
  event_location text,
  customer_name text,
  item_status text,
  availability_slot_id bigint
)
language sql
security definer
set search_path = ''
as $$
  select oi.id, eo.id, s.name, oi.quantity, eo.event_name, eo.event_date,
         eo.event_time, eo.location, eo.customer_name, oi.status, oi.availability_slot_id
  from public.order_items oi
  join public.event_orders eo on eo.id = oi.order_id
  join public.services s on s.id = oi.service_id
  join public.vendors v on v.id = s.vendor_id
  where v.owner_id = auth.uid()
  order by eo.event_date, eo.event_time;
$$;

create or replace function public.respond_to_booking(p_order_item_id bigint, p_accept boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  item_order_id bigint;
  item_slot_id bigint;
begin
  update public.order_items oi
     set status = case when p_accept then 'confirmed' else 'rejected' end
    from public.services s, public.vendors v
   where oi.id = p_order_item_id
     and s.id = oi.service_id
     and v.id = s.vendor_id
     and v.owner_id = auth.uid()
     and oi.status = 'waiting_confirmation'
  returning oi.order_id, oi.availability_slot_id into item_order_id, item_slot_id;

  if item_order_id is null then
    raise exception 'Pesanan tidak ditemukan atau sudah ditanggapi.';
  end if;

  if item_slot_id is not null then
    update public.availability_slots
       set status = case when p_accept then 'booked' else 'available' end
     where id = item_slot_id and status = 'held';
  end if;

  if p_accept then
    update public.event_orders
       set status = 'confirmed'
     where id = item_order_id
       and not exists (
         select 1 from public.order_items
          where order_id = item_order_id and status not in ('confirmed', 'completed')
       );
  else
    update public.availability_slots slot
       set status = 'available'
      from public.order_items oi
     where oi.order_id = item_order_id
       and oi.id <> p_order_item_id
       and oi.availability_slot_id = slot.id
       and oi.status = 'waiting_confirmation'
       and slot.status = 'held';
    update public.order_items
       set status = 'cancelled'
     where order_id = item_order_id
       and id <> p_order_item_id
       and status = 'waiting_confirmation';
    update public.event_orders set status = 'cancelled' where id = item_order_id;
  end if;
end;
$$;

create or replace function public.create_event_booking(
  p_event_name text,
  p_event_date date,
  p_event_time time,
  p_location text,
  p_participant_count integer,
  p_customer_name text,
  p_customer_phone text,
  p_items jsonb
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  new_order_id bigint;
  item jsonb;
  selected_service_id bigint;
  selected_slot_id bigint;
  selected_quantity integer;
  minimum_quantity integer;
begin
  if auth.uid() is null then
    raise exception 'Silakan masuk sebelum membuat pesanan.';
  end if;
  if not exists (
    select 1 from public.profiles where id = auth.uid() and role = 'customer'
  ) then
    raise exception 'Pemesanan hanya tersedia untuk akun pelanggan.';
  end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Keranjang pesanan kosong.';
  end if;
  if p_event_date < current_date then
    raise exception 'Tanggal acara tidak boleh di masa lalu.';
  end if;

  insert into public.event_orders (
    customer_id, event_name, event_date, event_time, location,
    participant_count, customer_name, customer_phone, status
  ) values (
    auth.uid(), trim(p_event_name), p_event_date, p_event_time, trim(p_location),
    p_participant_count, trim(p_customer_name), nullif(trim(p_customer_phone), ''),
    'waiting_confirmation'
  ) returning id into new_order_id;

  for item in select value from jsonb_array_elements(p_items)
  loop
    selected_service_id := (item ->> 'service_id')::bigint;
    selected_slot_id := (item ->> 'slot_id')::bigint;
    selected_quantity := (item ->> 'quantity')::integer;

    if selected_quantity < 1 then
      raise exception 'Jumlah layanan harus minimal satu.';
    end if;

    select s.minimum_order into minimum_quantity
      from public.services s
      join public.vendors v on v.id = s.vendor_id
     where s.id = selected_service_id and s.is_active and v.is_active;

    if minimum_quantity is null then
      raise exception 'Layanan tidak tersedia.';
    end if;
    if selected_quantity < minimum_quantity then
      raise exception 'Jumlah pesanan di bawah minimum layanan.';
    end if;

    update public.availability_slots
       set status = 'held'
     where id = selected_slot_id
       and service_id = selected_service_id
       and status = 'available'
       and start_at >= (p_event_date::timestamp at time zone 'Asia/Jakarta')
       and start_at < ((p_event_date + 1)::timestamp at time zone 'Asia/Jakarta')
       and start_at > now();

    if not found then
      raise exception 'Jadwal layanan tidak tersedia lagi. Muat ulang jadwal dan coba kembali.';
    end if;

    insert into public.order_items (
      order_id, service_id, availability_slot_id, quantity, unit_price, status
    )
    select new_order_id, s.id, selected_slot_id, selected_quantity, s.price, 'waiting_confirmation'
      from public.services s
      join public.vendors v on v.id = s.vendor_id
     where s.id = selected_service_id and s.is_active and v.is_active;

  end loop;

  return new_order_id;
end;
$$;

create or replace function public.accept_quotation(p_quotation_id bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  selected_rfq_id bigint;
begin
  if not exists (
    select 1 from public.profiles where id = auth.uid() and role = 'customer'
  ) then
    raise exception 'Hanya pelanggan yang dapat menerima penawaran.';
  end if;

  update public.quotations q
     set status = 'accepted'
    from public.rfqs r
   where q.id = p_quotation_id
     and q.rfq_id = r.id
     and r.customer_id = auth.uid()
     and r.status in ('open', 'quoted')
     and q.status = 'sent'
  returning q.rfq_id into selected_rfq_id;

  if selected_rfq_id is null then
    raise exception 'Penawaran tidak ditemukan atau tidak bisa diterima.';
  end if;

  update public.rfqs set status = 'accepted' where id = selected_rfq_id;
  update public.quotations
     set status = 'rejected'
   where rfq_id = selected_rfq_id and id <> p_quotation_id and status = 'sent';
end;
$$;

-- Remove the permissive training policies from the initial schema.
do $$
declare
  policy_row record;
begin
  for policy_row in
    select schemaname, tablename, policyname
      from pg_policies
     where schemaname = 'public'
       and tablename in (
         'service_categories', 'vendors', 'services', 'availability_slots',
         'event_orders', 'order_items', 'payments', 'quotations', 'reviews',
         'disputes', 'profiles', 'rfqs'
       )
  loop
    execute format('drop policy if exists %I on %I.%I',
      policy_row.policyname, policy_row.schemaname, policy_row.tablename);
  end loop;
end;
$$;

alter table public.profiles enable row level security;
alter table public.rfqs enable row level security;

revoke all on public.service_categories, public.vendors, public.services,
  public.availability_slots, public.event_orders, public.order_items,
  public.payments, public.quotations, public.reviews, public.disputes,
  public.profiles, public.rfqs from anon;
revoke all on all sequences in schema public from anon;
grant usage on schema public to anon, authenticated;

grant select on public.service_categories, public.vendors, public.services,
  public.availability_slots, public.reviews to anon, authenticated;
grant select, update on public.profiles to authenticated;
revoke all on public.vendors from authenticated;
grant select, insert, delete on public.vendors to authenticated;
grant update (name, category_id, location, description, phone) on public.vendors to authenticated;
grant select, insert, update, delete on public.services to authenticated;
revoke all on public.availability_slots from authenticated;
grant select, insert, delete on public.availability_slots to authenticated;
grant select on public.event_orders, public.order_items, public.payments,
  public.quotations, public.disputes to authenticated;
grant select, insert, update on public.rfqs to authenticated;
grant select, insert, update on public.quotations to authenticated;
grant insert on public.disputes, public.reviews to authenticated;
grant usage, select on all sequences in schema public to authenticated;
grant execute on function public.create_event_booking(text, date, time, text, integer, text, text, jsonb) to authenticated;
grant execute on function public.get_vendor_bookings() to authenticated;
grant execute on function public.respond_to_booking(bigint, boolean) to authenticated;
grant execute on function public.accept_quotation(bigint) to authenticated;
revoke all on function public.create_profile_for_new_user() from public, anon;
revoke all on function public.prevent_profile_role_change() from public, anon;
revoke all on function public.create_event_booking(text, date, time, text, integer, text, text, jsonb) from public, anon;
revoke all on function public.get_vendor_bookings() from public, anon;
revoke all on function public.respond_to_booking(bigint, boolean) from public, anon;
revoke all on function public.accept_quotation(bigint) from public, anon;

create policy "categories are public" on public.service_categories
  for select to anon, authenticated using (true);

create policy "active vendors are public" on public.vendors
  for select to anon, authenticated using (is_active or owner_id = auth.uid());
create policy "vendor owner inserts own profile" on public.vendors
  for insert to authenticated with check (
    owner_id = auth.uid()
    and is_verified = false
    and is_active = true
    and exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'vendor')
  );
create policy "vendor owner updates own profile" on public.vendors
  for update to authenticated using (owner_id = auth.uid())
  with check (
    owner_id = auth.uid()
    and exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'vendor')
  );
create policy "vendor owner deletes own profile" on public.vendors
  for delete to authenticated using (
    owner_id = auth.uid()
    and exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'vendor')
  );

create policy "active services are public" on public.services
  for select to anon, authenticated using (
    is_active and exists (select 1 from public.vendors v where v.id = vendor_id and v.is_active)
    or exists (select 1 from public.vendors v where v.id = vendor_id and v.owner_id = auth.uid())
  );
create policy "vendor owner inserts services" on public.services
  for insert to authenticated with check (
    exists (select 1 from public.vendors v where v.id = vendor_id and v.owner_id = auth.uid())
  );
create policy "vendor owner updates services" on public.services
  for update to authenticated using (
    exists (select 1 from public.vendors v where v.id = vendor_id and v.owner_id = auth.uid())
  ) with check (
    exists (select 1 from public.vendors v where v.id = vendor_id and v.owner_id = auth.uid())
  );
create policy "vendor owner deletes services" on public.services
  for delete to authenticated using (
    exists (select 1 from public.vendors v where v.id = vendor_id and v.owner_id = auth.uid())
  );

create policy "available slots are public" on public.availability_slots
  for select to anon, authenticated using (
    (status = 'available' and start_at > now())
    or exists (
      select 1 from public.services s join public.vendors v on v.id = s.vendor_id
       where s.id = service_id and v.owner_id = auth.uid()
    )
  );
create policy "vendor owner inserts slots" on public.availability_slots
  for insert to authenticated with check (status = 'available' and exists (
    select 1 from public.services s join public.vendors v on v.id = s.vendor_id
     where s.id = service_id and v.owner_id = auth.uid()
  ));
create policy "vendor owner deletes available slots" on public.availability_slots
  for delete to authenticated using (
    status = 'available' and exists (
      select 1 from public.services s join public.vendors v on v.id = s.vendor_id
       where s.id = service_id and v.owner_id = auth.uid()
    )
  );

create policy "customers read own orders" on public.event_orders
  for select to authenticated using (customer_id = auth.uid());
create policy "customers read own order items" on public.order_items
  for select to authenticated using (
    exists (select 1 from public.event_orders eo where eo.id = order_id and eo.customer_id = auth.uid())
  );
create policy "customers read own payments" on public.payments
  for select to authenticated using (
    exists (select 1 from public.event_orders eo where eo.id = order_id and eo.customer_id = auth.uid())
  );

create policy "customers manage own rfqs" on public.rfqs
  for all to authenticated using (
    customer_id = auth.uid()
    and exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'customer')
  )
  with check (
    customer_id = auth.uid()
    and status in ('open', 'quoted', 'accepted', 'closed')
    and exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'customer')
  );
create policy "vendors read open rfqs" on public.rfqs
  for select to authenticated using (
    status = 'open' and exists (
      select 1 from public.vendors v
       where v.owner_id = auth.uid() and v.category_id = rfqs.category_id
    )
  );
create policy "parties read quotations" on public.quotations
  for select to authenticated using (
    exists (select 1 from public.vendors v where v.id = vendor_id and v.owner_id = auth.uid())
    or exists (select 1 from public.rfqs r where r.id = rfq_id and r.customer_id = auth.uid())
  );
create policy "vendor owners create quotations" on public.quotations
  for insert to authenticated with check (
    status = 'sent' and
    exists (
      select 1 from public.vendors v
      join public.rfqs r on r.id = rfq_id
       where v.id = vendor_id and v.owner_id = auth.uid()
         and v.category_id = r.category_id and r.status = 'open'
    )
  );
create policy "vendor owners update quotations" on public.quotations
  for update to authenticated using (
    status = 'sent' and exists (
      select 1 from public.vendors v where v.id = vendor_id and v.owner_id = auth.uid()
    )
  ) with check (
    status = 'sent' and
    exists (
      select 1 from public.vendors v
      join public.rfqs r on r.id = rfq_id
       where v.id = vendor_id and v.owner_id = auth.uid()
         and v.category_id = r.category_id
    )
  );

create policy "reviews are public" on public.reviews
  for select to anon, authenticated using (true);
create policy "customers review completed own orders" on public.reviews
  for insert to authenticated with check (
    exists (
      select 1 from public.event_orders eo
      join public.order_items oi on oi.order_id = eo.id
      join public.services s on s.id = oi.service_id
       where eo.id = reviews.order_id and eo.customer_id = auth.uid()
         and eo.status = 'completed' and s.vendor_id = reviews.vendor_id
    )
  );
create policy "customers read own disputes" on public.disputes
  for select to authenticated using (
    exists (select 1 from public.event_orders eo where eo.id = order_id and eo.customer_id = auth.uid())
  );
create policy "customers create own disputes" on public.disputes
  for insert to authenticated with check (
    exists (select 1 from public.event_orders eo where eo.id = order_id and eo.customer_id = auth.uid())
  );
create policy "users read own profile" on public.profiles
  for select to authenticated using (id = auth.uid());
create policy "users update own profile" on public.profiles
  for update to authenticated using (id = auth.uid()) with check (id = auth.uid());
