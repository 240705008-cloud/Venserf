import { supabase } from "../lib/supabase.js";

function getClient() {
  if (!supabase) throw new Error("Supabase belum dikonfigurasi.");
  return supabase;
}

export async function getSlotsForDate(serviceIds, date) {
  if (!serviceIds.length || !date) return [];
  const dayStart = new Date(`${date}T00:00:00+07:00`);
  const start = dayStart.toISOString();
  const end = new Date(dayStart.getTime() + 86400000).toISOString();
  const { data, error } = await getClient()
    .from("availability_slots")
    .select("id, service_id, start_at, end_at")
    .in("service_id", serviceIds)
    .eq("status", "available")
    .gte("start_at", start)
    .lt("start_at", end)
    .order("start_at");
  if (error) throw error;
  return data;
}

export async function createBooking({ event, items }) {
  const { data, error } = await getClient().rpc("create_event_booking", {
    p_event_name: event.name,
    p_event_date: event.date,
    p_event_time: event.time || null,
    p_location: event.location,
    p_participant_count: event.participants ? Number(event.participants) : null,
    p_customer_name: event.customerName,
    p_customer_phone: event.customerPhone || null,
    p_items: items.map((item) => ({
      service_id: item.serviceId,
      slot_id: item.slotId,
      quantity: item.quantity,
    })),
  });
  if (error) throw error;
  return data;
}

export async function getMyOrders(customerId) {
  const { data, error } = await getClient()
    .from("event_orders")
    .select("id, event_name, event_date, event_time, location, status, order_items(quantity, unit_price, services(name))")
    .eq("customer_id", customerId)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return data;
}

export async function getMyQuotations(customerId) {
  const { data, error } = await getClient()
    .from("quotations")
    .select("id, brief, amount, valid_until, status, rfqs!inner(title, customer_id), vendors(name)")
    .eq("rfqs.customer_id", customerId)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return data;
}

export async function acceptQuotation(quotationId) {
  const { error } = await getClient().rpc("accept_quotation", {
    p_quotation_id: quotationId,
  });
  if (error) throw error;
}

export async function createRfq(rfq) {
  const { data, error } = await getClient()
    .from("rfqs")
    .insert(rfq)
    .select("id")
    .single();
  if (error) throw error;
  return data;
}

export async function getServicesForVendor(vendorId) {
  const { data, error } = await getClient()
    .from("services")
    .select("id, name, description, price, price_unit, minimum_order, is_active")
    .eq("vendor_id", vendorId)
    .order("name");
  if (error) throw error;
  return data;
}

export async function saveService(serviceId, service) {
  const query = getClient().from("services");
  const result = serviceId
    ? await query.update(service).eq("id", serviceId)
    : await query.insert(service);
  if (result.error) throw result.error;
}

export async function deleteService(serviceId) {
  const { error } = await getClient().from("services").delete().eq("id", serviceId);
  if (error) throw error;
}

export async function getSlotsForVendor(vendorId) {
  const { data, error } = await getClient()
    .from("availability_slots")
    .select("id, service_id, start_at, end_at, status, services!inner(name, vendor_id)")
    .eq("services.vendor_id", vendorId)
    .order("start_at");
  if (error) throw error;
  return data;
}

export async function saveSlot(slotId, slot) {
  const query = getClient().from("availability_slots");
  const result = slotId
    ? await query.update(slot).eq("id", slotId)
    : await query.insert(slot);
  if (result.error) throw result.error;
}

export async function deleteSlot(slotId) {
  const { error } = await getClient().from("availability_slots").delete().eq("id", slotId);
  if (error) throw error;
}

export async function getVendorInbox() {
  const { data: bookings, error: bookingError } = await getClient().rpc("get_vendor_bookings");
  if (bookingError) throw bookingError;

  const { data: authData, error: authError } = await getClient().auth.getUser();
  if (authError) throw authError;
  if (!authData.user) throw new Error("Silakan masuk sebagai vendor.");

  const { data: profile, error: profileError } = await getClient()
    .from("vendors")
    .select("id, category_id")
    .eq("owner_id", authData.user.id)
    .single();
  if (profileError) throw profileError;

  const { data: rfqs, error: rfqError } = await getClient()
    .from("rfqs")
    .select("id, title, brief, event_date, location, budget, category_id, service_categories(name)")
    .eq("status", "open")
    .eq("category_id", profile.category_id)
    .order("created_at", { ascending: false });
  if (rfqError) throw rfqError;

  return { bookings, rfqs, vendorId: profile.id };
}

export async function respondToBooking(orderItemId, accept) {
  const { error } = await getClient().rpc("respond_to_booking", {
    p_order_item_id: orderItemId,
    p_accept: accept,
  });
  if (error) throw error;
}

export async function sendQuotation(quotation) {
  const { error } = await getClient().from("quotations").insert(quotation);
  if (error) throw error;
}
