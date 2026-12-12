# Venserf

Marketplace jasa acara. Project dikelompokkan menjadi tiga folder utama:

```text
Venserf/
├── frontend/   # Website, UI, Supabase client, dan CRUD demo
├── backend/    # Catatan arsitektur layanan backend Supabase
└── database/   # Migrasi skema PostgreSQL dan data awal
```

## Database

1. Buat project Supabase.
2. Buka **SQL Editor** dan jalankan `database/migrations/20261213000000_initial_schema.sql`.
3. Ambil Project URL dan Publishable key dari Supabase.

## Menjalankan frontend

```powershell
cd backend
npm install
Copy-Item .env.example .env
```

Isi `SUPABASE_URL` dan `SUPABASE_PUBLISHABLE_KEY` di `backend/.env`. Isi `VITE_SUPABASE_URL` dan `VITE_SUPABASE_PUBLISHABLE_KEY` di `frontend/.env.local` untuk autentikasi browser.

```powershell
cd backend
npm run dev
```

Di terminal lain:

```powershell
cd frontend
npm run dev
```

Homepage memuat katalog dan filter vendor. Halaman `/account.html` menangani daftar/masuk; `/vendor.html` adalah dashboard vendor untuk mengelola layanan, jadwal, booking, dan RFQ. Frontend memanggil API Express melalui `/api`; Vite meneruskan request ke backend. Jalankan dua migrasi secara berurutan. Lihat `backend/README.md` untuk detail endpoint dan deployment.

> **Keamanan:** jalankan kedua migrasi secara berurutan. Migrasi awal memiliki policy latihan yang terbuka; migrasi kedua menggantinya dengan RLS berbasis akun. Jangan gunakan database hanya dengan migrasi awal. Jangan pernah memasukkan `service_role` key ke frontend.
