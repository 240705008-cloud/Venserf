---
name: expert
description: Panduan kerja untuk repo Venserf — stack, struktur folder, perintah, dan hal yang wajib dijaga saat mengubah kode. Pakai saat memodifikasi frontend Vite, backend Express, migrasi Supabase, atau deploy Vercel.
---

# Venserf expert

## Peta repo

- `frontend/` — Vite + HTML/CSS/JS murni. Halaman: `index.html`, `account.html`, `vendor.html`, `vendor-detail.html`. Styling terpusat di `frontend/assets/css/styles.css`.
- `backend/` — Express REST API. Entrypoint lokal `src/server.js`, app factory `src/app.js`, route di `src/routes/api.js`.
- `api/index.js` — Vercel Function untuk `/api/*`; app dibuat sekali dan dipakai ulang agar rate-limit tidak reset tiap request.
- `database/migrations/` — skema Postgres/Supabase. Jalankan **berurutan** berdasarkan nama file.
- `database/scripts/` — seed vendor demo.
- `marketing/` — poster promo, generator Pillow, dan daftar akun vendor demo.
- `vercel.json` — build `frontend/dist` + rewrite `/api/*` dan rute clean URL.

## Perintah

```powershell
npm run dev       # frontend Vite di :5173 (proxy /api ke :3001)
npm run dev:api   # backend Express di :3001
npm run check     # build frontend + test backend
npm test          # test backend saja
```

## Aturan penting

- Gunakan **publishable/anon key**, jangan pernah commit `service_role` atau isi `.env`.
- Backend memvalidasi access token Supabase dan memakai token user, supaya **RLS tetap aktif**.
- Semua klien memanggil `/api`; di production Vercel ini same-origin, jangan hardcode URL backend.
- Endpoint `GET /api/version` dipakai untuk memastikan Vercel memakai deploy terbaru.
- Scrollbar sengaja disembunyikan lewat CSS global, tetapi scrolling tetap berfungsi — jangan menghapus aturan `overflow` yang diperlukan.
- Tombol kembali di `vendor-detail.html` memakai class `.back-button` (bukan `.view-all`, yang disembunyikan di layar kecil).
- Foto profil/logo diunggah ke bucket `venserf-media` lalu URL-nya disimpan di `profiles.avatar_url` / `vendors.logo_url`. Jika kolom belum ada, backend mengembalikan `persisted: false` / `schemaWarning`, dan frontend memakai cadangan `localStorage` (`services/profile-media.js`). Perbaikannya ada di `database/fixes/20261219000000_profile_media.sql`.
- Deteksi kemampuan skema di `backend/src/routes/api.js` memakai cache 60 detik agar migrasi baru terdeteksi tanpa redeploy.
