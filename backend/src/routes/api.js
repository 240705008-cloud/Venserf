import { Router } from "express";
import { requireAuth, requireRole } from "../middleware/auth.js";
import {
  ApiError,
  createSupabaseClient,
  getDataOrThrow,
  isSupabaseConfigured,
} from "../lib/supabase.js";
import { validateProfile } from "../lib/profile.js";

const router = Router();

function asyncRoute(handler) {
  return (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
}

function requireText(value, label, maxLength) {
  if (typeof value !== "string" || !value.trim() || value.trim().length > maxLength) {
    throw new ApiError(400, `${label} wajib diisi dan maksimal ${maxLength} karakter.`);
  }
  return value.trim();
}

function requirePositiveInteger(value, label) {
  const number = Number(value);
  if (!Number.isSafeInteger(number) || number < 1) {
    throw new ApiError(400, `${label} harus berupa bilangan bulat positif.`);
  }
  return number;
}

function requireValidDate(value, label) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new ApiError(400, `${label} harus menggunakan format YYYY-MM-DD.`);
  }
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year
    || date.getUTCMonth() !== month - 1
    || date.getUTCDate() !== day
  ) {
    throw new ApiError(400, `${label} tidak valid.`);
  }
  return value;
}

async function requireVendor(req) {
  return getDataOrThrow(
    await req.supabase
      .from("vendors")
      .select("id, category_id")
      .eq("owner_id", req.user.id)
      .single(),
  );
}

function validateService(input, vendorId) {
  const price = Number(input.price);
  if (!Number.isFinite(price) || price < 0) {
    throw new ApiError(400, "Harga layanan harus berupa angka nol atau lebih.");
  }
  return {
    vendor_id: vendorId,
    name: requireText(input.name, "Nama layanan", 140),
    description: typeof input.description === "string" && input.description.trim()
      ? input.description.trim().slice(0, 1000)
      : null,
    price,
    price_unit: requireText(input.price_unit, "Satuan harga", 30),
    minimum_order: requirePositiveInteger(input.minimum_order, "Minimum pesanan"),
  };
}

router.get("/health", (_req, res) => {
  res.json({ status: "ok", supabaseConfigured: isSupabaseConfigured() });
});

// Dipakai untuk memastikan Vercel sudah menjalankan build terbaru.
router.get("/version", (_req, res) => {
  res.json({ version: "2026-12-17-auth-fix-2" });
});

router.get("/categories", asyncRoute(async (_req, res) => {
  const client = createSupabaseClient();
  const result = await client.from("service_categories").select("id, name").order("name");
  res.json(getDataOrThrow(result));
}));

router.get("/vendors", asyncRoute(async (_req, res) => {
  const client = createSupabaseClient();
  const result = await client
    .from("vendors")
    .select("id, name, category_id, location, description, is_verified, service_categories(name), services!inner(id, name, price, price_unit, minimum_order, image_url, is_active), reviews(rating)")
    .eq("is_active", true)
    .eq("services.is_active", true)
    .order("name");
  res.json(getDataOrThrow(result));
}));

router.get("/slots", asyncRoute(async (req, res) => {
  const date = requireValidDate(req.query.date, "Tanggal");
  const ids = String(req.query.serviceIds ?? "")
    .split(",")
    .filter(Boolean)
    .map((id) => requirePositiveInteger(id, "ID layanan"));
  if (ids.length > 100) throw new ApiError(400, "Maksimal 100 layanan per pencarian.");
  if (!ids.length) {
    res.json([]);
    return;
  }

  const dayStart = new Date(`${date}T00:00:00+07:00`);
  const start = dayStart.toISOString();
  const end = new Date(dayStart.getTime() + 86400000).toISOString();
  const client = createSupabaseClient();
  const result = await client
    .from("availability_slots")
    .select("id, service_id, start_at, end_at")
    .in("service_id", ids)
    .eq("status", "available")
    .gte("start_at", start)
    .lt("start_at", end)
    .order("start_at");
  res.json(getDataOrThrow(result));
}));

const protectedRouter = Router();

protectedRouter.get("/auth/me", requireAuth, (req, res) => {
  res.json({
    id: req.profile.id,
    username: req.profile.username,
    full_name: req.profile.full_name,
    phone: req.profile.phone,
    address: req.profile.address,
    bio: req.profile.bio,
    role: req.profile.role,
    email: req.user.email,
    email_confirmed: Boolean(req.user.email_confirmed_at),
    vendor_signup: req.profile.role === "vendor"
      ? req.user.user_metadata?.vendor_signup ?? null
      : null,
  });
});

protectedRouter.put("/auth/profile", requireAuth, asyncRoute(async (req, res) => {
  const result = await req.supabase
    .from("profiles")
    .update(validateProfile(req.body ?? {}))
    .eq("id", req.user.id)
    .select("id, username, full_name, phone, address, bio, role")
    .single();
  if (result.error?.code === "23505") {
    throw new ApiError(409, "Username sudah digunakan.");
  }
  res.json({
    ...getDataOrThrow(result),
    email: req.user.email,
    email_confirmed: Boolean(req.user.email_confirmed_at),
  });
}));

protectedRouter.post("/bookings", requireAuth, requireRole("customer"), asyncRoute(async (req, res) => {
  const input = req.body ?? {};
  if (!Array.isArray(input.items) || input.items.length < 1 || input.items.length > 20) {
    throw new ApiError(400, "Pemesanan harus berisi 1 sampai 20 layanan.");
  }
  const items = input.items.map((item) => ({
    service_id: requirePositiveInteger(item.serviceId, "ID layanan"),
    slot_id: requirePositiveInteger(item.slotId, "ID slot"),
    quantity: requirePositiveInteger(item.quantity, "Jumlah layanan"),
  }));
  if (input.vendorNotes !== undefined && !Array.isArray(input.vendorNotes)) {
    throw new ApiError(400, "Catatan vendor harus berupa daftar.");
  }
  const vendorNotes = (input.vendorNotes ?? []).map((vendorNote) => ({
    vendor_id: requirePositiveInteger(vendorNote.vendorId, "ID vendor"),
    note: requireText(vendorNote.note, "Catatan vendor", 500),
  }));
  const uniqueVendorIds = new Set(vendorNotes.map((vendorNote) => vendorNote.vendor_id));
  if (uniqueVendorIds.size !== vendorNotes.length) {
    throw new ApiError(400, "Catatan vendor tidak boleh duplikat.");
  }
  const eventTime = input.event?.time || null;
  if (eventTime && !/^([01]\d|2[0-3]):[0-5]\d$/.test(eventTime)) {
    throw new ApiError(400, "Waktu acara tidak valid.");
  }
  const result = await req.supabase.rpc("create_event_booking", {
    p_event_name: requireText(input.event?.name, "Nama acara", 120),
    p_event_date: requireValidDate(input.event?.date, "Tanggal acara"),
    p_event_time: eventTime,
    p_location: requireText(input.event?.location, "Lokasi", 200),
    p_participant_count: input.event?.participants
      ? requirePositiveInteger(input.event.participants, "Jumlah peserta")
      : null,
    p_customer_name: requireText(input.event?.customerName, "Nama pemesan", 120),
    p_customer_phone: input.event?.customerPhone
      ? requireText(input.event.customerPhone, "Nomor telepon", 40)
      : null,
    p_items: items,
    p_vendor_notes: vendorNotes,
  });
  res.status(201).json({ orderId: getDataOrThrow(result) });
}));

protectedRouter.post("/rfqs", requireAuth, requireRole("customer"), asyncRoute(async (req, res) => {
  const input = req.body ?? {};
  const budget = input.budget === null || input.budget === undefined || input.budget === ""
    ? null
    : Number(input.budget);
  if (budget !== null && (!Number.isFinite(budget) || budget < 0)) {
    throw new ApiError(400, "Anggaran harus berupa angka nol atau lebih.");
  }
  const result = await req.supabase
    .from("rfqs")
    .insert({
      customer_id: req.user.id,
      category_id: requirePositiveInteger(input.category_id, "Kategori"),
      title: requireText(input.title, "Judul kebutuhan", 140),
      brief: requireText(input.brief, "Rincian kebutuhan", 2000),
      event_date: requireValidDate(input.event_date, "Tanggal acara"),
      location: requireText(input.location, "Lokasi", 200),
      budget,
    })
    .select("id")
    .single();
  res.status(201).json(getDataOrThrow(result));
}));

protectedRouter.get("/orders", requireAuth, requireRole("customer"), asyncRoute(async (req, res) => {
  const result = await req.supabase
    .from("event_orders")
    .select("id, event_name, event_date, event_time, location, status, order_items(quantity, unit_price, services(name))")
    .eq("customer_id", req.user.id)
    .order("created_at", { ascending: false });
  res.json(getDataOrThrow(result));
}));

protectedRouter.get("/quotations", requireAuth, requireRole("customer"), asyncRoute(async (req, res) => {
  const result = await req.supabase
    .from("quotations")
    .select("id, brief, amount, valid_until, status, rfqs!inner(title, customer_id), vendors(name)")
    .eq("rfqs.customer_id", req.user.id)
    .order("created_at", { ascending: false });
  res.json(getDataOrThrow(result));
}));

protectedRouter.post("/quotations/:id/accept", requireAuth, requireRole("customer"), asyncRoute(async (req, res) => {
  const quotationId = requirePositiveInteger(req.params.id, "ID penawaran");
  const result = await req.supabase.rpc("accept_quotation", {
    p_quotation_id: quotationId,
  });
  getDataOrThrow(result);
  res.status(204).end();
}));

protectedRouter.get("/vendor/profile", requireAuth, requireRole("vendor"), asyncRoute(async (req, res) => {
  const result = await req.supabase
    .from("vendors")
    .select("id, name, category_id, location, description, phone, is_verified, is_active")
    .eq("owner_id", req.user.id)
    .maybeSingle();
  res.json({ vendor: getDataOrThrow(result) });
}));

protectedRouter.put("/vendor/profile", requireAuth, requireRole("vendor"), asyncRoute(async (req, res) => {
  const input = req.body ?? {};
  const vendorInput = {
    name: requireText(input.name, "Nama bisnis", 120),
    category_id: requirePositiveInteger(input.category_id, "Kategori"),
    location: requireText(input.location, "Lokasi", 160),
    phone: typeof input.phone === "string" && input.phone.trim()
      ? input.phone.trim().slice(0, 40)
      : null,
    description: typeof input.description === "string" && input.description.trim()
      ? input.description.trim().slice(0, 1000)
      : null,
  };
  const existing = getDataOrThrow(await req.supabase
    .from("vendors")
    .select("id")
    .eq("owner_id", req.user.id)
    .maybeSingle());
  const result = existing
    ? await req.supabase.from("vendors").update(vendorInput)
      .eq("id", existing.id).eq("owner_id", req.user.id)
      .select("id, name, category_id, location, description, phone, is_verified, is_active")
      .single()
    : await req.supabase.from("vendors")
      .insert({ ...vendorInput, owner_id: req.user.id })
      .select("id, name, category_id, location, description, phone, is_verified, is_active")
      .single();
  res.json({ vendor: getDataOrThrow(result) });
}));

protectedRouter.get("/vendor/services", requireAuth, requireRole("vendor"), asyncRoute(async (req, res) => {
  const vendor = getDataOrThrow(await req.supabase
    .from("vendors").select("id").eq("owner_id", req.user.id).single());
  const result = await req.supabase
    .from("services")
    .select("id, name, description, price, price_unit, minimum_order, is_active")
    .eq("vendor_id", vendor.id)
    .order("name");
  res.json(getDataOrThrow(result));
}));

protectedRouter.post("/vendor/services", requireAuth, requireRole("vendor"), asyncRoute(async (req, res) => {
  const vendor = await requireVendor(req);
  const result = await req.supabase
    .from("services")
    .insert(validateService(req.body ?? {}, vendor.id))
    .select("id")
    .single();
  res.status(201).json(getDataOrThrow(result));
}));

protectedRouter.put("/vendor/services/:id", requireAuth, requireRole("vendor"), asyncRoute(async (req, res) => {
  const vendor = await requireVendor(req);
  const serviceId = requirePositiveInteger(req.params.id, "ID layanan");
  const result = await req.supabase
    .from("services")
    .update(validateService(req.body ?? {}, vendor.id))
    .eq("id", serviceId)
    .eq("vendor_id", vendor.id)
    .select("id")
    .maybeSingle();
  const data = getDataOrThrow(result);
  if (!data) throw new ApiError(404, "Layanan tidak ditemukan.");
  res.json(data);
}));

protectedRouter.patch("/vendor/services/:id/status", requireAuth, requireRole("vendor"), asyncRoute(async (req, res) => {
  const vendor = await requireVendor(req);
  const serviceId = requirePositiveInteger(req.params.id, "ID layanan");
  if (typeof req.body?.is_active !== "boolean") {
    throw new ApiError(400, "Status layanan harus berupa true atau false.");
  }
  const result = await req.supabase
    .from("services")
    .update({ is_active: req.body.is_active })
    .eq("id", serviceId)
    .eq("vendor_id", vendor.id)
    .select("id, is_active")
    .maybeSingle();
  const data = getDataOrThrow(result);
  if (!data) throw new ApiError(404, "Layanan tidak ditemukan.");
  res.json(data);
}));

protectedRouter.delete("/vendor/services/:id", requireAuth, requireRole("vendor"), asyncRoute(async (req, res) => {
  const vendor = await requireVendor(req);
  const serviceId = requirePositiveInteger(req.params.id, "ID layanan");
  const result = await req.supabase
    .from("services")
    .delete()
    .eq("id", serviceId)
    .eq("vendor_id", vendor.id)
    .select("id")
    .maybeSingle();
  const data = getDataOrThrow(result);
  if (!data) throw new ApiError(404, "Layanan tidak ditemukan.");
  res.status(204).end();
}));

protectedRouter.get("/vendor/slots", requireAuth, requireRole("vendor"), asyncRoute(async (req, res) => {
  const vendor = getDataOrThrow(await req.supabase
    .from("vendors").select("id").eq("owner_id", req.user.id).single());
  const result = await req.supabase
    .from("availability_slots")
    .select("id, service_id, start_at, end_at, status, services!inner(name, vendor_id)")
    .eq("services.vendor_id", vendor.id)
    .order("start_at");
  res.json(getDataOrThrow(result));
}));

protectedRouter.post("/vendor/slots", requireAuth, requireRole("vendor"), asyncRoute(async (req, res) => {
  const vendor = await requireVendor(req);
  const input = req.body ?? {};
  const serviceId = requirePositiveInteger(input.service_id, "ID layanan");
  const start = new Date(input.start_at);
  const end = new Date(input.end_at);
  if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime()) || end <= start) {
    throw new ApiError(400, "Waktu selesai harus setelah waktu mulai.");
  }
  const service = getDataOrThrow(await req.supabase
    .from("services")
    .select("id")
    .eq("id", serviceId)
    .eq("vendor_id", vendor.id)
    .maybeSingle());
  if (!service) throw new ApiError(404, "Layanan tidak ditemukan.");
  const result = await req.supabase
    .from("availability_slots")
    .insert({
      service_id: service.id,
      start_at: start.toISOString(),
      end_at: end.toISOString(),
      status: "available",
    })
    .select("id")
    .single();
  res.status(201).json(getDataOrThrow(result));
}));

protectedRouter.delete("/vendor/slots/:id", requireAuth, requireRole("vendor"), asyncRoute(async (req, res) => {
  const serviceIds = getDataOrThrow(await req.supabase
    .from("services")
    .select("id")
    .eq("vendor_id", (await requireVendor(req)).id));
  const result = await req.supabase
    .from("availability_slots")
    .delete()
    .eq("id", requirePositiveInteger(req.params.id, "ID slot"))
    .in("service_id", serviceIds.map((service) => service.id))
    .eq("status", "available")
    .select("id")
    .maybeSingle();
  const data = getDataOrThrow(result);
  if (!data) throw new ApiError(404, "Slot tidak ditemukan atau sudah dipesan.");
  res.status(204).end();
}));

protectedRouter.get("/vendor/inbox", requireAuth, requireRole("vendor"), asyncRoute(async (req, res) => {
  const vendor = await requireVendor(req);
  const bookings = getDataOrThrow(await req.supabase.rpc("get_vendor_bookings"));
  const rfqs = getDataOrThrow(await req.supabase
    .from("rfqs")
    .select("id, title, brief, event_date, location, budget, category_id, service_categories(name)")
    .eq("status", "open")
    .eq("category_id", vendor.category_id)
    .order("created_at", { ascending: false }));
  res.json({ bookings, rfqs, vendorId: vendor.id });
}));

protectedRouter.patch("/vendor/bookings/:id", requireAuth, requireRole("vendor"), asyncRoute(async (req, res) => {
  if (typeof req.body?.accept !== "boolean") {
    throw new ApiError(400, "Nilai accept harus berupa true atau false.");
  }
  const result = await req.supabase.rpc("respond_to_booking", {
    p_order_item_id: requirePositiveInteger(req.params.id, "ID pemesanan"),
    p_accept: req.body.accept,
  });
  getDataOrThrow(result);
  res.status(204).end();
}));

protectedRouter.post("/vendor/quotations", requireAuth, requireRole("vendor"), asyncRoute(async (req, res) => {
  const vendor = await requireVendor(req);
  const input = req.body ?? {};
  const amount = Number(input.amount);
  if (!Number.isFinite(amount) || amount < 0) {
    throw new ApiError(400, "Harga penawaran harus berupa angka nol atau lebih.");
  }
  const validUntil = input.valid_until || null;
  if (validUntil && !Number.isFinite(new Date(validUntil).getTime())) {
    throw new ApiError(400, "Tanggal berlaku penawaran tidak valid.");
  }
  const result = await req.supabase
    .from("quotations")
    .insert({
      rfq_id: requirePositiveInteger(input.rfq_id, "ID RFQ"),
      vendor_id: vendor.id,
      brief: requireText(input.brief, "Ruang lingkup penawaran", 2000),
      amount,
      valid_until: validUntil,
    })
    .select("id")
    .single();
  res.status(201).json(getDataOrThrow(result));
}));

router.use(protectedRouter);

export default router;
