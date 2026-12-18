# Venserf

Marketplace jasa acara (Venserf) dengan frontend statis Vite + backend API Express yang bisa dijalankan di **Vercel**. Auth/database memakai **Supabase**.

## Struktur

```text
Venserf/
├── api/         # Entry Vercel Function untuk /api/*
├── frontend/    # Website (Vite, HTML/CSS/JS) + Supabase client
├── backend/     # REST API Node.js + Express (dipakai lokal & Vercel)
├── database/    # Migrasi skema PostgreSQL/Supabase
├── marketing/   # Poster promo, generator, dan akun vendor demo (lihat marketing/README.md)
└── .agents/     # Skill/panduan untuk agent coding
```

## Stack

- Frontend: Vite + JavaScript (tanpa framework UI)
- Backend/API: Node.js + Express (serverless di Vercel via `api/index.js`)
- Auth + Database: Supabase (PostgreSQL, Auth, RLS)
- Deploy: Vercel (frontend + API dalam satu project)

## Fitur utama

- Katalog vendor dengan pencarian dan filter kategori/tanggal/lokasi, halaman detail vendor, galeri foto, dan favorit.
- Keranjang acara, pemesanan berbasis slot ketersediaan, RFQ + penawaran vendor, dan chat dalam platform.
- Dashboard vendor: CRUD profil bisnis, layanan & harga, slot jadwal, galeri foto, kanal kontak, dan logo.
- Akun pelanggan: profil & foto profil, pesanan (bisa dibatalkan sebelum diproses), penawaran, dan ulasan (bisa diubah/dihapus).
- Autentikasi dan data memakai Supabase dengan RLS; tidak memakai `service_role`.

## Setup Supabase

1. Buat project Supabase.
2. Jalankan semua file di `database/migrations` **berurutan** lewat SQL Editor (termasuk `20261217000000_profile_insert_policy.sql` untuk perbaikan auto-create profil), lalu jalankan `database/fixes/20261219000000_profile_media.sql` untuk kolom foto profil/logo, bucket Storage, dan policy CRUD tambahan.
3. Ambil **Project URL** dan **Publishable key** (anon/publishable), bukan `service_role`.
4. Di Supabase Auth > URL Configuration, tambahkan redirect URL:
   - `http://localhost:5173/account.html` (lokal)
   - `https://<domain-vercel>/account.html` (production)

## Tanpa verifikasi email saat daftar/masuk

Verifikasi email dikontrol oleh project Supabase, bukan oleh kode frontend/backend:

1. Buka **Supabase Dashboard > Authentication > Sign In / Providers > Email**.
2. Matikan **Confirm email** / **Email confirmations**, lalu **Save**.
3. Untuk akun uji yang sudah terdaftar tapi belum terverifikasi, hapus akunnya di **Authentication > Users**, lalu daftar ulang (atau konfirmasi manual dari dashboard).
4. Redirect URL tetap disimpan karena dipakai untuk **reset password**.

Setelah opsi ini dimatikan, `signUp` langsung mendapat session dan aplikasi otomatis membuka dashboard tanpa perlu klik link email.

## Jalankan lokal

```powershell
npm --prefix backend install
npm --prefix frontend install
Copy-Item backend\.env.example backend\.env
Copy-Item frontend\.env.example frontend\.env.local
```

Isi env:

- `backend/.env`: `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`
- `frontend/.env.local`: `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`  
  (`VITE_API_BASE_URL` boleh kosong saat lokal karena Vite proxy ke backend)

Jalankan backend lalu frontend (2 terminal):

```powershell
npm --prefix backend run dev
```

```powershell
npm --prefix frontend run dev
```

Frontend: `http://localhost:5173` (proxy `/api` ke `http://localhost:3001`).

## Cek cepat

Dari root repo, jalankan build frontend + seluruh test backend sekaligus:

```powershell
npm run check
```

## Deploy ke Vercel (satu project)

Project ini sudah disiapkan untuk Vercel-only:
- `vercel.json` build frontend (`frontend/dist`)
- `/api/*` diarahkan ke Vercel Function (`api/index.js`) yang membungkus Express app
- `render.yaml` sudah tidak dipakai

Langkah:
1. Import repo ke Vercel (Root Directory: `.`).
2. Isi Environment Variables di Vercel (Project Settings):
   - `SUPABASE_URL`
   - `SUPABASE_PUBLISHABLE_KEY`
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_PUBLISHABLE_KEY`
   - (opsional) `VITE_API_BASE_URL` kosongkan untuk same-origin `/api`
3. Deploy.

Catatan:
- Jangan pakai/commit `service_role` key.
- Migrasi RLS marketplace wajib dijalankan lengkap (jangan hanya migrasi awal).

## Troubleshooting cepat

- Kalau masih muncul **`Profil akun tidak ditemukan`** padahal kode sudah di-push, berarti Vercel belum memakai deploy terbaru. Cek:
  - `https://<domain-vercel>/api/version` → harus mengembalikan `2026-12-18-schema-tolerant`
  - Vercel → Deployments → pilih deployment terakhir → **Redeploy** (centang *Use existing build cache* = OFF)
- Kalau daftar muncul **User already registered**, cukup **Login** dengan email + kata sandi yang sama. Kode terbaru juga otomatis mencoba login saat hal ini terjadi.
- Kalau login bilang **Email belum diverifikasi**, matikan `Confirm email` di Supabase project yang dipakai Vercel, lalu hapus akun uji lama di `Authentication > Users` dan daftar ulang.
- Kalau **foto profil/logo vendor tidak berubah** setelah diunggah, cek Supabase: bucket `venserf-media` dan kolom `avatar_url`/`logo_url` bisa jadi belum ada. Aplikasi sekarang otomatis memakai cadangan: foto dikecilkan lalu disimpan di `localStorage` browser perangkat tersebut, sehingga tetap tampil di akun Anda (data URL tidak dimasukkan ke JWT Supabase agar login tidak bermasalah). Agar foto juga tampil untuk **pengunjung lain**, jalankan `database/fixes/20261219000000_profile_media.sql` di SQL Editor lalu unggah ulang.
- Deteksi skema di backend diperbarui setiap 60 detik, jadi setelah menjalankan SQL tidak perlu langsung redeploy agar perubahan kolom terdeteksi.
