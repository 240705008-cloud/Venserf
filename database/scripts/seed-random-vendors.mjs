/**
 * Seed 20 random vendor accounts with logos and photo galleries into Supabase.
 *
 * Usage:
 *   node database/scripts/seed-random-vendors.mjs [--limit 1]
 *
 * Reads credentials from backend/.env (or frontend/.env.local). It uses the
 * publishable key only: each vendor is created with its own access token so
 * Supabase RLS policies stay active. Safe to re-run (existing vendors skipped).
 *
 * Skema: mendeteksi otomatis apakah migrasi social_features sudah terpasang.
 * Jika belum, logo/kontak/galeri dilewati dan gambar produk disimpan di
 * kolom services.image_url (sudah ada di skema dasar dan ditampilkan kartu vendor).
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

function readEnv(file) {
  const out = {};
  if (!fs.existsSync(file)) return out;
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m) out[m[1]] = m[2].replace(/^['"]|['"]$/g, "");
  }
  return out;
}

const backendEnv = readEnv(path.join(root, "backend/.env"));
const frontendEnv = readEnv(path.join(root, "frontend/.env.local"));
const URL_BASE = backendEnv.SUPABASE_URL || frontendEnv.VITE_SUPABASE_URL;
const KEY = backendEnv.SUPABASE_PUBLISHABLE_KEY || backendEnv.SUPABASE_ANON_KEY
  || frontendEnv.VITE_SUPABASE_PUBLISHABLE_KEY;
const PASSWORD = "Venserf2026!";

if (!URL_BASE || !KEY) {
  console.error("Supabase URL / key tidak ditemukan. Isi backend/.env terlebih dahulu.");
  process.exit(1);
}

const limitArg = process.argv.indexOf("--limit");
const LIMIT = limitArg > -1 ? Number(process.argv[limitArg + 1]) : 20;

/* ------------------------------------------------------------------ */
/* Data                                                               */
/* ------------------------------------------------------------------ */

const CATEGORY_IDS = { Katering: 1, Venue: 2, "Pemateri & MC": 3, Dekorasi: 4 };

const VENDORS = [
  { name: "Dapur Rasa Aceh", category: "Katering", location: "Banda Aceh", owner: "Cut Meutia" },
  { name: "Katering Lambeut", category: "Katering", location: "Aceh Besar", owner: "Teuku Rizky" },
  { name: "Citarasa Nusantara", category: "Katering", location: "Lhokseumawe", owner: "Sri Wahyuni" },
  { name: "Sajian Sederhana", category: "Katering", location: "Sigli", owner: "Ahmad Farhan" },
  { name: "Bumbu Kuala Catering", category: "Katering", location: "Meulaboh", owner: "Nur Aini" },
  { name: "Aula Serambi Hall", category: "Venue", location: "Banda Aceh", owner: "Teuku Adnan" },
  { name: "Gedung Teungku Chik", category: "Venue", location: "Aceh Besar", owner: "Zulfikar" },
  { name: "Rumoh Gadang Venue", category: "Venue", location: "Banda Aceh", owner: "Cut Nurul" },
  { name: "Ballroom Ujong", category: "Venue", location: "Langsa", owner: "Ridwan Hakim" },
  { name: "Taman Meuligoe", category: "Venue", location: "Tapaktuan", owner: "Marthalia" },
  { name: "MC Andi Pratama", category: "Pemateri & MC", location: "Banda Aceh", owner: "Andi Pratama" },
  { name: "Studio Narasumber Aceh", category: "Pemateri & MC", location: "Aceh Besar", owner: "Fauzi Rahman" },
  { name: "Pemateri Inspira", category: "Pemateri & MC", location: "Lhokseumawe", owner: "Maya Sari" },
  { name: "MC Rahmawati", category: "Pemateri & MC", location: "Banda Aceh", owner: "Rahmawati" },
  { name: "Talkshow Serambi", category: "Pemateri & MC", location: "Sigli", owner: "Yusuf Mansur" },
  { name: "Aceh Decor Atelier", category: "Dekorasi", location: "Banda Aceh", owner: "Dewi Anggraini" },
  { name: "Bunga & Lampu Studio", category: "Dekorasi", location: "Aceh Besar", owner: "Raka Pratama" },
  { name: "Dekor Melati", category: "Dekorasi", location: "Meulaboh", owner: "Melati Putri" },
  { name: "Rumoh Hias", category: "Dekorasi", location: "Banda Aceh", owner: "Intan Permata" },
  { name: "Cahaya Senja Decor", category: "Dekorasi", location: "Langsa", owner: "Bagus Setiawan" }
];

const PHOTOS = {
  Katering: [
    "1555244162-803834f70033", "1414235077428-338989a2e8c0", "1546039907-7fa05f864c02",
    "1504674900247-0877df9cc836", "1517248135467-4c7edcad34c4", "1556911220-bff31c812dba",
    "1467003909585-2f8a72700288", "1540189549336-e6e99c3679fe"
  ],
  Venue: [
    "1519167758481-83f550bb49b3", "1511795409834-ef04bbd61622", "1492684223066-81342ee5ff30",
    "1505236858219-8359eb29e329", "1464366400600-7168b8af9bc3", "1519671482749-fd09be7ccebf",
    "1530026405186-ed1f139313f8", "1497366754035-f200968a6e72", "1431540015161-0bf868a2d407"
  ],
  "Pemateri & MC": [
    "1540575467063-178a50c2df87", "1531058020387-3be344556be6", "1475721027785-f74eccf877e2",
    "1505373877841-8d25f7d46678", "1552664730-d307ca884978", "1517457373958-b7bdd4587205",
    "1591115765373-5207764f72e7"
  ],
  Dekorasi: [
    "1465495976277-4387d4b0b4c6", "1519225421980-715cb0215aed", "1507504031003-b417219a0fde",
    "1523438885200-e635ba2c371e", "1520854221256-17451cc331bf", "1519741497674-611481863552",
    "1470225620780-dba8ba36b745", "1493663284031-b7e3aefcae8c"
  ]
};
// ID terakhir pada daftar Dekorasi tidak valid; buang.
PHOTOS.Dekorasi = PHOTOS.Dekorasi.filter((id) => id !== "1493663284031-b7e3aefcae8c");

const SERVICES = {
  Katering: [
    ["Paket Nasi Kotak Rapat", "Nasi kotak lengkap dengan lauk dan sayur, cocok untuk rapat dan seminar.", 28000, "porsi", 30],
    ["Paket Prasmanan Pernikahan", "Prasmanan dengan menu pilihan dan layanan prasmanan lengkap.", 185000, "porsi", 50]
  ],
  Venue: [
    ["Sewa Aula Setengah Hari", "Aula nyaman dengan kapasitas 200 orang, lengkap dengan sound system.", 1750000, "paket", 1],
    ["Sewa Ballroom Full Day", "Ballroom luas untuk acara besar dengan fasilitas lengkap.", 4200000, "paket", 1]
  ],
  "Pemateri & MC": [
    ["MC Acara Profesional", "Pembawa acara berpengalaman untuk seminar, wedding, dan company event.", 950000, "sesi", 1],
    ["Sesi Pemateri Seminar", "Pemateri ahli dengan materi yang disesuaikan dengan kebutuhan acara.", 1750000, "sesi", 1]
  ],
  Dekorasi: [
    ["Paket Dekorasi Pernikahan", "Dekorasi pelaminan, bunga, dan pencahayaan sesuai tema acara.", 3200000, "paket", 1],
    ["Dekorasi Booth & Backdrop", "Backdrop dan dekorasi booth untuk workshop dan pameran.", 1250000, "paket", 1]
  ]
};

const DESCRIPTIONS = {
  Katering: (n) => `${n} menyajikan katering acara dengan menu Nusantara, higienis, dan layanan antar tepat waktu untuk rapat, seminar, maupun pernikahan.`,
  Venue: (n) => `${n} menyediakan ruang acara yang nyaman dengan fasilitas lengkap untuk meeting, seminar, pernikahan, dan acara komunitas.`,
  "Pemateri & MC": (n) => `${n} menghadirkan pembawa acara dan pemateri profesional untuk membuat acara Anda berjalan lancar dan berkesan.`,
  Dekorasi: (n) => `${n} merancang dekorasi acara yang estetik dan personal, mulai dari pernikahan hingga acara korporat.`
};

const LOGO_COLORS = ["2d7a5d", "e5b842", "de7255", "1a4335", "3f7d8c", "8a5a44"];

/* ------------------------------------------------------------------ */
/* Helpers                                                            */
/* ------------------------------------------------------------------ */

function mulberry32(seed) {
  return function () {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = mulberry32(20261218);
const pick = (arr) => arr[Math.floor(rand() * arr.length)];
const shuffle = (arr) => [...arr].sort(() => rand() - 0.5);

function photoUrl(id, width = 1200) {
  return `https://images.unsplash.com/photo-${id}?auto=format&fit=crop&w=${width}&q=80`;
}
function logoUrl(name, color) {
  return `https://api.dicebear.com/9.x/initials/png?seed=${encodeURIComponent(name)}&backgroundColor=${color}&radius=50&size=256`;
}
async function request(url, options) {
  const response = await fetch(url, options);
  const text = await response.text();
  let body = null;
  try { body = text ? JSON.parse(text) : null; } catch { body = text; }
  return { ok: response.ok, status: response.status, body };
}
async function rest(resource, { token = KEY, method = "GET", body, prefer } = {}) {
  const headers = { apikey: KEY, Authorization: `Bearer ${token}` };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (prefer) headers.Prefer = prefer;
  const res = await request(`${URL_BASE}/rest/v1/${resource}`, {
    method, headers, body: body === undefined ? undefined : JSON.stringify(body)
  });
  if (!res.ok) {
    const detail = typeof res.body === "string" ? res.body : JSON.stringify(res.body);
    throw new Error(`${method} ${resource} -> ${res.status}: ${detail.slice(0, 400)}`);
  }
  return res.body;
}
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Cek apakah kolom/tabel sudah ada di skema Supabase yang aktif. */
async function supported(resource, column) {
  const res = await request(
    `${URL_BASE}/rest/v1/${resource}?select=${encodeURIComponent(column)}&limit=1`,
    { headers: { apikey: KEY, Authorization: `Bearer ${KEY}` } }
  );
  return res.ok;
}

/* ------------------------------------------------------------------ */
/* Main                                                               */
/* ------------------------------------------------------------------ */

async function main() {
  const categories = await rest("service_categories?select=id,name&order=id");
  const categoryMap = Object.fromEntries(categories.map((c) => [c.name, c.id]));
  console.log(`Kategori ditemukan: ${categories.length}`);

  // Migrasi social_features belum selalu terpasang di database. Deteksi
  // kemampuan skema agar seed tetap bisa dijalankan (gambar produk memakai
  // kolom services.image_url yang ada di skema dasar).
  const [hasLogo, hasContactEmail, hasWhatsapp, hasInstagram, hasWebsite,
    hasAvatar, hasServiceImages] = await Promise.all([
    supported("vendors", "logo_url"),
    supported("vendors", "contact_email"),
    supported("vendors", "whatsapp"),
    supported("vendors", "instagram"),
    supported("vendors", "website"),
    supported("profiles", "avatar_url"),
    supported("service_images", "id")
  ]);
  console.log(`Skema aktif: logo=${hasLogo}, kontak=${hasContactEmail}, `
    + `galeri=${hasServiceImages}, avatar=${hasAvatar}`);

  const selected = shuffle(VENDORS).slice(0, LIMIT);
  let created = 0;
  const credentials = [];

  for (let i = 0; i < selected.length; i += 1) {
    const v = selected[i];
    const index = String(i + 1).padStart(2, "0");
    const email = `vendor${index}.demo@example.com`;
    const username = `vendor${index}`;
    const logo = logoUrl(v.name, LOGO_COLORS[i % LOGO_COLORS.length]);
    const categoryId = categoryMap[v.category] || CATEGORY_IDS[v.category];
    const phone = `0812${String(30000000 + i * 137911).slice(0, 8)}`;

    // 1. Sign up (idempotent: if already registered, sign in instead).
    const signup = await request(`${URL_BASE}/auth/v1/signup`, {
      method: "POST",
      headers: { apikey: KEY, "Content-Type": "application/json" },
      body: JSON.stringify({
        email,
        password: PASSWORD,
        data: {
          full_name: v.name,
          username,
          phone,
          address: v.location,
          bio: DESCRIPTIONS[v.category](v.name),
          role: "vendor",
          vendor_signup: {
            name: v.name,
            category_id: categoryId,
            location: v.location,
            phone,
            description: DESCRIPTIONS[v.category](v.name)
          }
        }
      })
    });
    let token = signup.body?.access_token || signup.body?.session?.access_token;
    let userId = signup.body?.user?.id;
    const alreadyRegistered = /already registered|already exists/i.test(
      typeof signup.body === "string" ? signup.body : JSON.stringify(signup.body)
    );
    if (!token) {
      const signin = await request(`${URL_BASE}/auth/v1/token?grant_type=password`, {
        method: "POST",
        headers: { apikey: KEY, "Content-Type": "application/json" },
        body: JSON.stringify({ email, password: PASSWORD })
      });
      if (!signin.ok) {
        console.error(`✗ ${v.name}: gagal login (${signin.status}) ${JSON.stringify(signin.body).slice(0, 200)}`);
        continue;
      }
      token = signin.body.access_token;
      userId = signin.body.user?.id;
    }
    if (!userId) {
      console.error(`✗ ${v.name}: tidak ada user id dari auth`);
      continue;
    }

    // 2. Skip if this account already owns a vendor (re-run safe).
    const existing = await rest(`vendors?owner_id=eq.${userId}&select=id,name`);
    if (existing.length) {
      console.log(`• ${v.name}: sudah ada (id ${existing[0].id}), dilewati`);
      continue;
    }

    // 3. Create vendor row. is_verified sengaja tidak diisi (default false)
    //    karena policy insert mengharuskan is_verified = false.
    const vendorBody = {
      owner_id: userId,
      name: v.name,
      category_id: categoryId,
      location: v.location,
      description: DESCRIPTIONS[v.category](v.name),
      phone,
      is_active: true
    };
    if (hasLogo) vendorBody.logo_url = logo;
    if (hasWhatsapp) vendorBody.whatsapp = `62${phone.slice(1)}`;
    if (hasContactEmail) vendorBody.contact_email = `${username}@example.com`;
    if (hasInstagram) vendorBody.instagram = `@${username}`;
    if (hasWebsite) vendorBody.website = "https://venserf.vercel.app";
    const [vendor] = await rest("vendors", {
      method: "POST",
      token,
      prefer: "return=representation",
      body: vendorBody
    });

    // 4. Avatar profil mengikuti logo vendor (jika kolom tersedia).
    if (hasAvatar) {
      await rest(`profiles?id=eq.${userId}`, {
        method: "PATCH",
        token,
        prefer: "return=minimal",
        body: { avatar_url: logo }
      });
    }

    // 5. Services + photo galleries.
    const serviceDefs = shuffle(SERVICES[v.category]);
    for (const [sName, sDesc, price, priceUnit, minOrder] of serviceDefs) {
      const galleryIds = shuffle(PHOTOS[v.category]).slice(0, 4 + Math.floor(rand() * 2));
      const images = galleryIds.map((id, position) => ({
        image_url: photoUrl(id),
        caption: `${sName} — tampilan ${position + 1}`,
        position
      }));

      const [service] = await rest("services", {
        method: "POST",
        token,
        prefer: "return=representation",
        body: {
          vendor_id: vendor.id,
          name: sName,
          description: sDesc,
          price: price + Math.floor(rand() * 5) * 50000,
          price_unit: priceUnit,
          minimum_order: minOrder,
          is_active: true,
          image_url: images[0].image_url
        }
      });

      if (hasServiceImages) {
        await rest("service_images", {
          method: "POST",
          token,
          prefer: "return=minimal",
          body: images.map((img) => ({ ...img, service_id: service.id }))
        });
      }
    }

    created += 1;
    credentials.push({ email, password: PASSWORD, vendor: v.name });
    console.log(`✓ ${v.name} (${v.category}, ${v.location}) — `
      + `${hasLogo ? "logo + " : ""}2 layanan + `
      + `${hasServiceImages ? "galeri" : "gambar produk"}`);
    await sleep(120);
  }

  console.log(`\nSelesai. ${created} vendor baru dibuat.`);
  if (credentials.length) {
    console.log("\nKredensial demo (password sama untuk semua):");
    console.log(`Password: ${PASSWORD}`);
    for (const c of credentials) console.log(`  ${c.email}  — ${c.vendor}`);
  }
}

main().catch((error) => {
  console.error("Gagal:", error.message);
  process.exit(1);
});
