import { Router } from "express";
import { isMissingColumnError, requireAuth, requireRole } from "../middleware/auth.js";
import {
  ApiError,
  createSupabaseClient,
  getDataOrThrow,
  isSupabaseConfigured,
} from "../lib/supabase.js";
import { optionalAvatarUrl, validateProfile } from "../lib/profile.js";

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

// Opsional: null/undefined/'' menjadi null, string lain dipangkas dan dibatasi panjangnya.
function optionalText(value, label, maxLength) {
  if (value === undefined || value === null || value === "") return null;
  if (typeof value !== "string" || value.trim().length > maxLength) {
    throw new ApiError(400, `${label} maksimal ${maxLength} karakter.`);
  }
  return value.trim() || null;
}

const INLINE_IMAGE = /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=\s]+$/i;

function optionalUrl(value, label, maxLength = 1000) {
  if (typeof value === "string" && INLINE_IMAGE.test(value.trim())) {
    const inline = value.trim().replace(/\s/g, "");
    if (inline.length > 180_000) throw new ApiError(400, `${label} terlalu besar.`);
    return inline;
  }
  const url = optionalText(value, label, maxLength);
  if (url && !/^https?:\/\/\S+$/i.test(url)) {
    throw new ApiError(400, `${label} harus http/https atau data gambar.`);
  }
  return url;
}

function requireImageUrl(value, label) {
  const url = optionalUrl(value, label);
  if (!url) throw new ApiError(400, `${label} wajib diisi.`);
  return url;
}

function requireRating(value) {
  const rating = Number(value);
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    throw new ApiError(400, "Rating harus berupa bilangan bulat 1 sampai 5.");
  }
  return rating;
}

function optionalPosition(value) {
  if (value === undefined || value === null || value === "") return 0;
  const position = Number(value);
  if (!Number.isSafeInteger(position) || position < 0) {
    throw new ApiError(400, "Posisi gambar harus berupa bilangan bulat nol atau lebih.");
  }
  return position;
}

const VENDOR_CONTACT_COLUMNS = ["whatsapp", "contact_email", "instagram", "telegram", "tiktok", "website"];
const CONVERSATION_COLUMNS = "id, customer_id, vendor_id, service_id, order_id, created_at, updated_at";
const CONTACT_SCHEMA_WARNING = "Kolom kontak/logo vendor belum tersedia di database. Jalankan database/fixes/20261219000000_profile_media.sql di Supabase SQL Editor.";

// Prod kadang punya kolom kontak tanpa kolom logo (atau sebaliknya).
function vendorContactColumns(caps) {
  return [...(caps.vendorContacts ? VENDOR_CONTACT_COLUMNS : []), ...(caps.vendorLogo ? ["logo_url"] : [])].join(", ");
}
const FULL_VENDOR_CONTACT_COLUMNS = vendorContactColumns({ vendorContacts: true, vendorLogo: true });

// Database production belum selalu menjalankan migrasi social_features.
// Deteksi sekali per proses agar endpoint publik tidak 502 hanya karena
// kolom/tabel/RPC opsional belum tersedia.
const SCHEMA_CACHE_MS = 60 * 1000;
let schemaCapabilities = null;
let schemaCapabilitiesCheckedAt = 0;
let schemaCapabilitiesPromise = null;

async function readSchemaCapabilities(client) {
  const [logo, contact, images, review, rpc] = await Promise.all([
    client.from("vendors").select("logo_url").limit(1),
    client.from("vendors").select("contact_email").limit(1),
    client.from("service_images").select("id").limit(1),
    client.from("reviews").select("title").limit(1),
    client.rpc("get_vendor_reviews", { p_vendor_id: 1 }),
  ]);
  return {
    vendorLogo: !logo.error,
    vendorContacts: !contact.error,
    serviceImages: !images.error,
    reviewDetails: !review.error,
    reviewsRpc: !rpc.error,
  };
}

async function getSchemaCapabilities(client) {
  const isFresh = schemaCapabilities
    && Date.now() - schemaCapabilitiesCheckedAt < SCHEMA_CACHE_MS;
  if (isFresh) return schemaCapabilities;
  if (!schemaCapabilitiesPromise) {
    schemaCapabilitiesPromise = readSchemaCapabilities(client)
      .then((caps) => {
        schemaCapabilities = caps;
        schemaCapabilitiesCheckedAt = Date.now();
        return caps;
      })
      .finally(() => {
        schemaCapabilitiesPromise = null;
      });
  }
  return schemaCapabilitiesPromise;
}

function vendorCatalogSelect(caps) {
  return [
    "id",
    "name",
    caps.vendorLogo ? "logo_url" : null,
    "category_id",
    "location",
    "description",
    "is_verified",
    "service_categories(name)",
    "services!inner(id, name, price, price_unit, minimum_order, image_url, is_active)",
    "reviews(rating)",
  ].filter(Boolean).join(", ");
}

async function getVendorReviewRows(client, vendorId, caps) {
  if (caps.reviewsRpc && caps.reviewDetails) {
    const result = await client.rpc("get_vendor_reviews", { p_vendor_id: vendorId });
    if (!result.error) return result.data ?? [];
  }
  const columns = `id, rating, comment, created_at, order_id${caps.reviewDetails ? ", title, image_url" : ""}`;
  const rows = getDataOrThrow(await client
    .from("reviews")
    .select(columns)
    .eq("vendor_id", vendorId));
  const orderIds = [...new Set(rows.map((row) => row.order_id).filter(Boolean))];
  let owners = new Map();
  if (orderIds.length) {
    const orders = getDataOrThrow(await client
      .from("event_orders").select("id, customer_id").in("id", orderIds));
    owners = new Map(orders.map((order) => [order.id, order.customer_id]));
  }
  return rows.map((row) => ({
    ...row,
    title: row.title ?? null,
    image_url: row.image_url ?? null,
    customer_id: owners.get(row.order_id) ?? null,
    customer_full_name: row.customer_full_name ?? "Pengguna Venserf",
    customer_avatar_url: row.customer_avatar_url ?? null,
  }));
}

function pickVendorContacts(row) {
  return {
    whatsapp: row?.whatsapp ?? null,
    contact_email: row?.contact_email ?? null,
    instagram: row?.instagram ?? null,
    telegram: row?.telegram ?? null,
    tiktok: row?.tiktok ?? null,
    website: row?.website ?? null,
    logo_url: row?.logo_url ?? null,
  };
}

function serviceVendorIds(service) {
  const linked = service?.services;
  return (Array.isArray(linked) ? linked : [linked]).map((item) => item?.vendor_id);
}

// Pesanan selesai milik user yang memuat layanan dari vendor tertentu.
async function findCompletedVendorOrder(client, userId, vendorId, orderId = null) {
  let query = client
    .from("event_orders")
    .select("id")
    .eq("customer_id", userId)
    .eq("status", "completed");
  if (orderId !== null) query = query.eq("id", orderId);
  else query = query.order("created_at", { ascending: false }).limit(100);

  const orders = getDataOrThrow(await query);
  for (const order of orders) {
    const items = getDataOrThrow(await client
      .from("order_items")
      .select("id, services!inner(vendor_id)")
      .eq("order_id", order.id));
    if (items.some((item) => serviceVendorIds(item).includes(vendorId))) return order;
  }
  return null;
}

// Peserta percakapan = pelanggan pemilik atau owner vendor.
async function getConversationForParticipant(req, conversationId) {
  const conversation = getDataOrThrow(await req.supabase
    .from("conversations")
    .select("id, customer_id, vendor_id, service_id, order_id")
    .eq("id", conversationId)
    .maybeSingle());
  if (!conversation) throw new ApiError(404, "Percakapan tidak ditemukan.");

  const vendor = getDataOrThrow(await req.supabase
    .from("vendors")
    .select("id, owner_id")
    .eq("id", conversation.vendor_id)
    .maybeSingle());
  if (conversation.customer_id !== req.user.id && vendor?.owner_id !== req.user.id) {
    throw new ApiError(403, "Anda bukan peserta percakapan ini.");
  }
  return conversation;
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
  const service = {
    vendor_id: vendorId,
    name: requireText(input.name, "Nama layanan", 140),
    description: typeof input.description === "string" && input.description.trim()
      ? input.description.trim().slice(0, 1000)
      : null,
    price,
    price_unit: requireText(input.price_unit, "Satuan harga", 30),
    minimum_order: requirePositiveInteger(input.minimum_order, "Minimum pesanan"),
  };
  if (Object.prototype.hasOwnProperty.call(input, "image_url")) {
    service.image_url = optionalUrl(input.image_url, "URL gambar");
  }
  return service;
}

router.get("/health", (_req, res) => {
  res.json({ status: "ok", supabaseConfigured: isSupabaseConfigured() });
});

// Dipakai untuk memastikan Vercel sudah menjalankan build terbaru.
router.get("/version", (_req, res) => {
  res.json({ version: "2026-12-18-schema-tolerant" });
});

router.get("/categories", asyncRoute(async (_req, res) => {
  const client = createSupabaseClient();
  const result = await client.from("service_categories").select("id, name").order("name");
  res.json(getDataOrThrow(result));
}));

router.get("/vendors", asyncRoute(async (_req, res) => {
  const client = createSupabaseClient();
  const caps = await getSchemaCapabilities(client);
  const result = await client
    .from("vendors")
    .select(vendorCatalogSelect(caps))
    .eq("is_active", true)
    .eq("services.is_active", true)
    .order("name");
  res.json(getDataOrThrow(result));
}));

// Detail vendor: data dasar + galeri layanan + ulasan (dengan identitas pelanggan).
router.get("/vendors/:id", asyncRoute(async (req, res) => {
  const client = createSupabaseClient();
  const caps = await getSchemaCapabilities(client);
  const vendorId = requirePositiveInteger(req.params.id, "ID vendor");
  const availableContactColumns = vendorContactColumns(caps);
  const contactColumns = availableContactColumns ? `, ${availableContactColumns}` : "";
  const vendor = getDataOrThrow(await client
    .from("vendors")
    .select(`id, name, category_id, location, description, phone, is_verified, is_active${contactColumns}, service_categories(name)`)
    .eq("id", vendorId)
    .maybeSingle());
  if (!vendor) throw new ApiError(404, "Vendor tidak ditemukan.");

  const services = getDataOrThrow(await client
    .from("services")
    .select("id, name, description, price, price_unit, minimum_order, image_url")
    .eq("vendor_id", vendorId)
    .eq("is_active", true)
    .order("name"));

  let imagesByService = new Map();
  if (services.length && caps.serviceImages) {
    const images = getDataOrThrow(await client
      .from("service_images")
      .select("id, service_id, image_url, caption, position")
      .in("service_id", services.map((service) => service.id))
      .order("position"));
    imagesByService = images.reduce((groups, image) => {
      if (!groups.has(image.service_id)) groups.set(image.service_id, []);
      groups.get(image.service_id).push({
        id: image.id,
        image_url: image.image_url,
        caption: image.caption ?? null,
        position: image.position,
      });
      return groups;
    }, new Map());
  }

  // RPC security definer dipakai karena event_orders/profiles tidak bisa dibaca publik.
  // Fallback ke tabel reviews jika migrasi social_features belum terpasang.
  const reviewRows = await getVendorReviewRows(client, vendorId, caps);
  const reviews = reviewRows.map((row) => ({
    id: row.id,
    rating: row.rating,
    title: row.title ?? null,
    comment: row.comment ?? null,
    image_url: row.image_url ?? null,
    created_at: row.created_at,
    customer: {
      full_name: row.customer_full_name,
      avatar_url: row.customer_avatar_url ?? null,
    },
  }));

  res.json({
    vendor: {
      ...vendor,
      services: services.map((service) => ({
        id: service.id,
        name: service.name,
        description: service.description ?? null,
        price: service.price,
        price_unit: service.price_unit,
        minimum_order: service.minimum_order,
        image_url: service.image_url ?? null,
        service_images: imagesByService.get(service.id) ?? [],
      })),
      reviews,
    },
  });
}));

// Daftar ulasan vendor, lengkap dengan identitas pelanggan.
router.get("/reviews", asyncRoute(async (req, res) => {
  const client = createSupabaseClient();
  const caps = await getSchemaCapabilities(client);
  const vendorId = requirePositiveInteger(req.query.vendorId, "ID vendor");
  const rows = await getVendorReviewRows(client, vendorId, caps);
  res.json(rows.map((row) => ({
    id: row.id,
    rating: row.rating,
    title: row.title ?? null,
    comment: row.comment ?? null,
    image_url: row.image_url ?? null,
    created_at: row.created_at,
    customerId: row.customer_id ?? null,
    customer: {
      full_name: row.customer_full_name,
      avatar_url: row.customer_avatar_url ?? null,
    },
  })));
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
    avatar_url: req.profile.avatar_url ?? req.user.user_metadata?.avatar_url ?? null,
    vendor_logo_url: req.user.user_metadata?.vendor_logo_url ?? null,
    role: req.profile.role,
    email: req.user.email,
    email_confirmed: Boolean(req.user.email_confirmed_at),
    vendor_signup: req.profile.role === "vendor"
      ? req.user.user_metadata?.vendor_signup ?? null
      : null,
  });
});

protectedRouter.put("/auth/profile", requireAuth, asyncRoute(async (req, res) => {
  const payload = validateProfile(req.body ?? {});
  const { avatar_url: _avatar, ...withoutAvatar } = payload;
  const { address: _address, bio: _bio, ...withoutBioAddress } = withoutAvatar;
  const { phone: _phone, ...withoutPhone } = withoutBioAddress;
  const { username: _username, ...withoutUsername } = withoutPhone;

  // Migrasi lama bisa belum punya kolom opsional apa pun. Coba bertahap
  // dari paling lengkap sampai paling dasar agar profil tetap bisa disimpan.
  const attempts = [
    { body: payload, columns: "id, username, full_name, phone, address, bio, role, avatar_url" },
    { body: withoutAvatar, columns: "id, username, full_name, phone, address, bio, role" },
    { body: withoutBioAddress, columns: "id, username, full_name, phone, role" },
    { body: withoutPhone, columns: "id, username, full_name, role" },
    { body: withoutUsername, columns: "id, full_name, role" },
  ];
  let result = null;
  for (const attempt of attempts) {
    result = await req.supabase
      .from("profiles")
      .update(attempt.body)
      .eq("id", req.user.id)
      .select(attempt.columns)
      .single();
    if (!isMissingColumnError(result.error)) break;
  }
  if (result.error?.code === "23505") {
    throw new ApiError(409, "Username sudah digunakan.");
  }
  res.json({
    ...getDataOrThrow(result),
    avatar_url: result.data?.avatar_url ?? payload.avatar_url ?? req.user.user_metadata?.avatar_url ?? null,
    vendor_logo_url: req.user.user_metadata?.vendor_logo_url ?? null,
    email: req.user.email,
    email_confirmed: Boolean(req.user.email_confirmed_at),
  });
}));

protectedRouter.patch("/auth/avatar", requireAuth, asyncRoute(async (req, res) => {
  const avatarUrl = optionalAvatarUrl(req.body?.avatar_url);
  const result = await req.supabase
    .from("profiles")
    .update({ avatar_url: avatarUrl })
    .eq("id", req.user.id)
    .select("id, username, full_name, phone, address, bio, role, avatar_url")
    .maybeSingle();
  const persisted = !result.error;
  if (result.error && !isMissingColumnError(result.error)) {
    throw result.error;
  }
  res.json({
    ...(result.data ?? req.profile),
    avatar_url: result.data?.avatar_url ?? avatarUrl,
    vendor_logo_url: req.user.user_metadata?.vendor_logo_url ?? null,
    persisted,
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

protectedRouter.patch("/orders/:id/cancel", requireAuth, requireRole("customer"), asyncRoute(async (req, res) => {
  const orderId = requirePositiveInteger(req.params.id, "ID pesanan");
  const result = await req.supabase
    .from("event_orders")
    .update({ status: "cancelled" })
    .eq("id", orderId)
    .eq("customer_id", req.user.id)
    .in("status", ["draft", "waiting_confirmation", "waiting_payment", "paid", "confirmed"])
    .select("id, status")
    .maybeSingle();
  const order = getDataOrThrow(result);
  if (!order) throw new ApiError(409, "Pesanan tidak dapat dibatalkan pada status ini.");
  res.json(order);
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

// Ulasan: order_id opsional. Tanpa order_id, pesanan completed terbaru untuk
// vendor dicari otomatis; dengan order_id, tetap divalidasi kepemilikan/statusnya.
protectedRouter.post("/reviews", requireAuth, requireRole("customer"), asyncRoute(async (req, res) => {
  const input = req.body ?? {};
  const vendorId = requirePositiveInteger(input.vendor_id, "ID vendor");
  const rating = requireRating(input.rating);
  const rawOrderId = input.order_id;
  const orderId = rawOrderId === undefined || rawOrderId === null || rawOrderId === ""
    ? null
    : requirePositiveInteger(rawOrderId, "ID pesanan");

  const order = await findCompletedVendorOrder(req.supabase, req.user.id, vendorId, orderId);
  if (!order) {
    throw new ApiError(400, "Anda belum memiliki pesanan selesai dengan vendor ini.");
  }
  const vendor = getDataOrThrow(await req.supabase
    .from("vendors").select("id").eq("id", vendorId).maybeSingle());
  if (!vendor) throw new ApiError(404, "Vendor tidak ditemukan.");

  const caps = await getSchemaCapabilities(req.supabase);
  const payload = {
    order_id: order.id,
    vendor_id: vendorId,
    rating,
    comment: optionalText(input.comment, "Komentar", 1000),
  };
  if (caps.reviewDetails) {
    payload.title = optionalText(input.title, "Judul ulasan", 120);
    payload.image_url = optionalUrl(input.image_url, "URL gambar");
  }
  const result = await req.supabase
    .from("reviews")
    .insert(payload)
    .select("id")
    .single();
  res.status(201).json(getDataOrThrow(result));
}));

protectedRouter.patch("/reviews/:id", requireAuth, requireRole("customer"), asyncRoute(async (req, res) => {
  const reviewId = requirePositiveInteger(req.params.id, "ID ulasan");
  const caps = await getSchemaCapabilities(req.supabase);
  const payload = {
    rating: requireRating(req.body?.rating),
    comment: optionalText(req.body?.comment, "Komentar", 1000),
  };
  if (caps.reviewDetails) {
    payload.title = optionalText(req.body?.title, "Judul ulasan", 120);
    payload.image_url = optionalUrl(req.body?.image_url, "URL gambar");
  }
  const columns = `id, rating, comment${caps.reviewDetails ? ", title, image_url" : ""}`;
  const result = await req.supabase
    .from("reviews").update(payload).eq("id", reviewId).select(columns).maybeSingle();
  const review = getDataOrThrow(result);
  if (!review) throw new ApiError(404, "Ulasan tidak ditemukan atau bukan milik Anda.");
  res.json(review);
}));

protectedRouter.delete("/reviews/:id", requireAuth, requireRole("customer"), asyncRoute(async (req, res) => {
  const reviewId = requirePositiveInteger(req.params.id, "ID ulasan");
  const result = await req.supabase
    .from("reviews").delete().eq("id", reviewId).select("id").maybeSingle();
  if (!getDataOrThrow(result)) throw new ApiError(404, "Ulasan tidak ditemukan atau bukan milik Anda.");
  res.status(204).end();
}));

// Kanal kontak vendor dipakai kartu profil dan halaman publik vendor.
protectedRouter.get("/vendor/contacts", requireAuth, requireRole("vendor"), asyncRoute(async (req, res) => {
  const caps = await getSchemaCapabilities(req.supabase);
  const columns = vendorContactColumns(caps);
  if (!columns) return res.json({ ...pickVendorContacts(null), schemaWarning: CONTACT_SCHEMA_WARNING });
  const result = await req.supabase
    .from("vendors")
    .select(columns)
    .eq("owner_id", req.user.id)
    .maybeSingle();
  res.json({ ...pickVendorContacts(getDataOrThrow(result)), ...(columns !== FULL_VENDOR_CONTACT_COLUMNS ? { schemaWarning: CONTACT_SCHEMA_WARNING } : {}) });
}));

protectedRouter.put("/vendor/contacts", requireAuth, requireRole("vendor"), asyncRoute(async (req, res) => {
  const caps = await getSchemaCapabilities(req.supabase);
  const columns = vendorContactColumns(caps);
  if (!columns) return res.json({ ...pickVendorContacts(null), schemaWarning: CONTACT_SCHEMA_WARNING });
  const input = req.body ?? {};
  const contacts = caps.vendorContacts ? {
    whatsapp: optionalText(input.whatsapp, "WhatsApp", 200),
    contact_email: optionalText(input.contact_email, "Email kontak", 200),
    instagram: optionalText(input.instagram, "Instagram", 200),
    telegram: optionalText(input.telegram, "Telegram", 200),
    tiktok: optionalText(input.tiktok, "Tiktok", 200),
    website: optionalText(input.website, "Situs web", 200),
  } : {};
  // Data URL hasil fallback Storage boleh besar, jadi pakai validator gambar.
  if (caps.vendorLogo) contacts.logo_url = optionalUrl(input.logo_url, "URL logo");

  const existing = getDataOrThrow(await req.supabase
    .from("vendors").select("id").eq("owner_id", req.user.id).maybeSingle());

  let result;
  if (existing) {
    result = await req.supabase
      .from("vendors")
      .update(contacts)
      .eq("id", existing.id)
      .eq("owner_id", req.user.id)
      .select(columns)
      .single();
  } else {
    // Belum punya vendor: buat profil minimum agar kontak bisa disimpan.
    const category = getDataOrThrow(await req.supabase
      .from("service_categories").select("id").order("id").limit(1).maybeSingle());
    if (!category) throw new ApiError(409, "Kategori layanan belum tersedia.");
    result = await req.supabase
      .from("vendors")
      .insert({
        ...contacts,
        owner_id: req.user.id,
        name: (req.profile?.full_name || "Vendor Venserf").slice(0, 120),
        category_id: category.id,
        location: (req.profile?.address || "-").slice(0, 160),
      })
      .select(columns)
      .single();
  }
  res.json({ ...pickVendorContacts(getDataOrThrow(result)), ...(columns !== FULL_VENDOR_CONTACT_COLUMNS ? { schemaWarning: CONTACT_SCHEMA_WARNING } : {}) });
}));

protectedRouter.get("/vendor/services/:id/images", requireAuth, requireRole("vendor"), asyncRoute(async (req, res) => {
  const caps = await getSchemaCapabilities(req.supabase);
  if (!caps.serviceImages) return res.json([]);
  const vendor = await requireVendor(req);
  const serviceId = requirePositiveInteger(req.params.id, "ID layanan");
  const service = getDataOrThrow(await req.supabase
    .from("services")
    .select("id")
    .eq("id", serviceId)
    .eq("vendor_id", vendor.id)
    .maybeSingle());
  if (!service) throw new ApiError(404, "Layanan tidak ditemukan.");

  const result = await req.supabase
    .from("service_images")
    .select("id, image_url, caption, position")
    .eq("service_id", serviceId)
    .order("position");
  res.json(getDataOrThrow(result));
}));

protectedRouter.put("/vendor/services/:id/images", requireAuth, requireRole("vendor"), asyncRoute(async (req, res) => {
  const vendor = await requireVendor(req);
  const serviceId = requirePositiveInteger(req.params.id, "ID layanan");
  const service = getDataOrThrow(await req.supabase
    .from("services")
    .select("id")
    .eq("id", serviceId)
    .eq("vendor_id", vendor.id)
    .maybeSingle());
  if (!service) throw new ApiError(404, "Layanan tidak ditemukan.");

  const input = req.body ?? {};
  if (!Array.isArray(input.images) || input.images.length > 10) {
    throw new ApiError(400, "Gambar layanan maksimal 10 item.");
  }
  const images = input.images.map((image, index) => ({
    service_id: serviceId,
    image_url: requireImageUrl(image?.image_url, `URL gambar ke-${index + 1}`),
    caption: optionalText(image?.caption, `Keterangan gambar ke-${index + 1}`, 200),
    position: optionalPosition(image?.position ?? index),
  }));

  const caps = await getSchemaCapabilities(req.supabase);
  if (!caps.serviceImages) {
    // Skema lama: hanya cover layanan yang bisa disimpan.
    getDataOrThrow(await req.supabase
      .from("services")
      .update({ image_url: images[0]?.image_url ?? null })
      .eq("id", serviceId)
      .eq("vendor_id", vendor.id));
    return res.json([]);
  }

  // Transaksi manual: hapus galeri lama lalu masukkan daftar baru + sinkronkan cover layanan.
  getDataOrThrow(await req.supabase
    .from("service_images").delete().eq("service_id", serviceId));
  const savedImages = images.length
    ? getDataOrThrow(await req.supabase
      .from("service_images")
      .insert(images)
      .select("id, image_url, caption, position")
      .order("position"))
    : [];
  getDataOrThrow(await req.supabase
    .from("services")
    .update({ image_url: savedImages[0]?.image_url ?? null })
    .eq("id", serviceId)
    .eq("vendor_id", vendor.id));
  res.json(savedImages);
}));

protectedRouter.get("/conversations", requireAuth, asyncRoute(async (req, res) => {
  // RPC security definer mengambil nama peserta yang tidak bisa dibaca langsung
  // oleh pelanggan/vendor karena RLS pada profiles.
  const summaries = getDataOrThrow(await req.supabase.rpc("get_conversation_summaries", {
    p_user_id: req.user.id,
  }));
  const ids = summaries.map((conversation) => conversation.id);

  const messages = ids.length
    ? getDataOrThrow(await req.supabase
      .from("messages")
      .select("id, conversation_id, sender_id, body, read_at, created_at")
      .in("conversation_id", ids)
      .order("created_at", { ascending: false }))
    : [];

  const stats = messages.reduce((groups, message) => {
    if (!groups.has(message.conversation_id)) {
      groups.set(message.conversation_id, { last: null, unread: 0 });
    }
    const group = groups.get(message.conversation_id);
    if (!group.last) {
      group.last = {
        body: message.body,
        created_at: message.created_at,
        sender_id: message.sender_id,
      };
    }
    if (message.read_at === null && message.sender_id !== req.user.id) {
      group.unread += 1;
    }
    return groups;
  }, new Map());

  res.json(summaries.map((conversation) => {
    const group = stats.get(conversation.id) ?? { last: null, unread: 0 };
    return {
      ...conversation,
      customer_name: conversation.customer_name,
      vendor_name: conversation.vendor_name ?? null,
      service_name: conversation.service_name ?? null,
      last_message: group.last,
      unread_count: group.unread,
    };
  }));
}));

protectedRouter.post("/conversations", requireAuth, requireRole("customer"), asyncRoute(async (req, res) => {
  const input = req.body ?? {};
  const vendorId = requirePositiveInteger(input.vendorId, "ID vendor");
  const serviceId = input.serviceId === undefined || input.serviceId === null || input.serviceId === ""
    ? null
    : requirePositiveInteger(input.serviceId, "ID layanan");
  const orderId = input.orderId === undefined || input.orderId === null || input.orderId === ""
    ? null
    : requirePositiveInteger(input.orderId, "ID pesanan");

  const vendor = getDataOrThrow(await req.supabase
    .from("vendors").select("id, is_active").eq("id", vendorId).maybeSingle());
  if (!vendor || !vendor.is_active) {
    throw new ApiError(404, "Vendor tidak ditemukan atau tidak aktif.");
  }
  if (serviceId !== null) {
    const service = getDataOrThrow(await req.supabase
      .from("services").select("id").eq("id", serviceId).eq("vendor_id", vendorId).maybeSingle());
    if (!service) throw new ApiError(404, "Layanan tidak ditemukan untuk vendor ini.");
  }
  if (orderId !== null) {
    const order = getDataOrThrow(await req.supabase
      .from("event_orders")
      .select("id")
      .eq("id", orderId)
      .eq("customer_id", req.user.id)
      .maybeSingle());
    if (!order) throw new ApiError(404, "Pesanan tidak ditemukan.");
    const items = getDataOrThrow(await req.supabase
      .from("order_items")
      .select("id, services!inner(vendor_id)")
      .eq("order_id", orderId));
    if (!items.some((item) => serviceVendorIds(item).includes(vendorId))) {
      throw new ApiError(400, "Pesanan bukan milik vendor ini.");
    }
  }

  let query = req.supabase
    .from("conversations")
    .select(CONVERSATION_COLUMNS)
    .eq("customer_id", req.user.id)
    .eq("vendor_id", vendorId);
  query = serviceId === null ? query.is("service_id", null) : query.eq("service_id", serviceId);
  query = orderId === null ? query.is("order_id", null) : query.eq("order_id", orderId);
  const existing = getDataOrThrow(await query.maybeSingle());
  if (existing) {
    res.json(existing);
    return;
  }

  const result = await req.supabase
    .from("conversations")
    .insert({
      customer_id: req.user.id,
      vendor_id: vendorId,
      service_id: serviceId,
      order_id: orderId,
    })
    .select(CONVERSATION_COLUMNS)
    .single();
  res.status(201).json(getDataOrThrow(result));
}));

protectedRouter.get("/conversations/:id/messages", requireAuth, asyncRoute(async (req, res) => {
  const conversationId = requirePositiveInteger(req.params.id, "ID percakapan");
  await getConversationForParticipant(req, conversationId);
  const result = await req.supabase
    .from("messages")
    .select("id, sender_id, body, read_at, created_at")
    .eq("conversation_id", conversationId)
    .order("created_at", { ascending: true });
  res.json(getDataOrThrow(result));
}));

protectedRouter.post("/conversations/:id/messages", requireAuth, asyncRoute(async (req, res) => {
  const conversationId = requirePositiveInteger(req.params.id, "ID percakapan");
  await getConversationForParticipant(req, conversationId);
  const result = await req.supabase
    .from("messages")
    .insert({
      conversation_id: conversationId,
      sender_id: req.user.id,
      body: requireText(req.body?.body, "Pesan", 2000),
    })
    .select("id, sender_id, body, read_at, created_at")
    .single();
  res.status(201).json(getDataOrThrow(result));
}));

protectedRouter.patch("/conversations/:id/read", requireAuth, asyncRoute(async (req, res) => {
  const conversationId = requirePositiveInteger(req.params.id, "ID percakapan");
  await getConversationForParticipant(req, conversationId);
  getDataOrThrow(await req.supabase
    .from("messages")
    .update({ read_at: new Date().toISOString() })
    .eq("conversation_id", conversationId)
    .neq("sender_id", req.user.id)
    .is("read_at", null)
    .select("id"));
  res.status(204).end();
}));

router.use(protectedRouter);

export default router;
