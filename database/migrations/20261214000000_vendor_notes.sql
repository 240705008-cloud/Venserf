-- Store a private note for each vendor in a multi-vendor event order.

alter table public.event_orders
  add column if not exists vendor_notes jsonb not null default '{}'::jsonb;

drop function if exists public.create_event_booking(text, date, time, text, integer, text, text, jsonb);

create function public.create_event_booking(
  p_event_name text,
  p_event_date date,
  p_event_time time,
  p_location text,
  p_participant_count integer,
  p_customer_name text,
  p_customer_phone text,
  p_items jsonb,
  p_vendor_notes jsonb
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  new_order_id bigint;
  item jsonb;
  note jsonb;
  selected_service_id bigint;
  selected_slot_id bigint;
  selected_quantity integer;
  selected_vendor_id bigint;
  selected_note text;
  minimum_quantity integer;
  vendor_notes_json jsonb := '{}'::jsonb;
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
  if jsonb_typeof(p_vendor_notes) <> 'array' then
    raise exception 'Catatan vendor tidak valid.';
  end if;
  if p_event_date < current_date then
    raise exception 'Tanggal acara tidak boleh di masa lalu.';
  end if;

  for note in select value from jsonb_array_elements(p_vendor_notes)
  loop
    selected_vendor_id := (note ->> 'vendor_id')::bigint;
    selected_note := trim(note ->> 'note');
    if selected_vendor_id is null or selected_note = '' then
      raise exception 'Catatan vendor tidak valid.';
    end if;
    vendor_notes_json := jsonb_set(
      vendor_notes_json,
      array[selected_vendor_id::text],
      to_jsonb(selected_note),
      true
    );
  end loop;

  insert into public.event_orders (
    customer_id, event_name, event_date, event_time, location,
    participant_count, customer_name, customer_phone, vendor_notes, status
  ) values (
    auth.uid(), trim(p_event_name), p_event_date, p_event_time, trim(p_location),
    p_participant_count, trim(p_customer_name), nullif(trim(p_customer_phone), ''),
    vendor_notes_json, 'waiting_confirmation'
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

  if exists (
    select 1
      from jsonb_array_elements(p_vendor_notes) note
     where not exists (
       select 1
         from public.order_items oi
         join public.services s on s.id = oi.service_id
         join public.vendors v on v.id = s.vendor_id
        where oi.order_id = new_order_id
          and v.id = (note ->> 'vendor_id')::bigint
     )
  ) then
    raise exception 'Catatan vendor tidak sesuai dengan layanan dalam pesanan.';
  end if;

  return new_order_id;
end;
$$;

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
  availability_slot_id bigint,
  vendor_note text
)
language sql
security definer
set search_path = ''
as $$
  select oi.id, eo.id, s.name, oi.quantity, eo.event_name, eo.event_date,
         eo.event_time, eo.location, eo.customer_name, oi.status,
         oi.availability_slot_id, eo.vendor_notes ->> v.id::text
  from public.order_items oi
  join public.event_orders eo on eo.id = oi.order_id
  join public.services s on s.id = oi.service_id
  join public.vendors v on v.id = s.vendor_id
  where v.owner_id = auth.uid()
  order by eo.event_date, eo.event_time;
$$;

grant execute on function public.create_event_booking(text, date, time, text, integer, text, text, jsonb, jsonb) to authenticated;
revoke all on function public.create_event_booking(text, date, time, text, integer, text, text, jsonb, jsonb) from public, anon;
grant execute on function public.get_vendor_bookings() to authenticated;
revoke all on function public.get_vendor_bookings() from public, anon;
