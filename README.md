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
cd frontend
npm install
Copy-Item .env.example .env.local
```

Isi `VITE_SUPABASE_URL` dan `VITE_SUPABASE_PUBLISHABLE_KEY` di `frontend/.env.local`, lalu:

```powershell
npm run dev
```

Homepage memuat katalog dan filter vendor. Halaman `/account.html` menangani daftar/masuk; `/vendor.html` adalah dashboard vendor untuk CRUD layanan, jadwal, respons booking, dan penawaran RFQ. Pelanggan dapat membuat keranjang pesanan multi-layanan serta RFQ. Jalankan migrasi marketplace setelah migrasi awal. Saat deploy ke Vercel, atur Root Directory ke `frontend`. Lihat `backend/README.md` untuk catatan backend.

> **Keamanan:** jalankan kedua migrasi secara berurutan. Migrasi awal memiliki policy latihan yang terbuka; migrasi kedua menggantinya dengan RLS berbasis akun. Jangan gunakan database hanya dengan migrasi awal. Jangan pernah memasukkan `service_role` key ke frontend.
