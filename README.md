# Venserf

Marketplace jasa acara. Project dikelompokkan menjadi tiga folder utama:

```text
Venserf/
├── frontend/   # Website, UI, Supabase client, dan CRUD demo
├── backend/    # REST API Node.js + Express
└── database/   # Migrasi skema PostgreSQL dan data awal
```

## Database

1. Buat project Supabase.
2. Buka **SQL Editor** dan jalankan semua file di `database/migrations` berurutan berdasarkan nama file.
3. Simpan Project URL dan Publishable key dari Supabase untuk konfigurasi frontend dan backend.

## Menjalankan lokal

```powershell
npm --prefix backend install
npm --prefix frontend install
Copy-Item backend\.env.example backend\.env
Copy-Item frontend\.env.example frontend\.env.local
```

Isi `SUPABASE_URL` dan `SUPABASE_PUBLISHABLE_KEY` di `backend/.env`, lalu isi variabel `VITE_...` di `frontend/.env.local`. Jangan gunakan `service_role` key.

```powershell
npm --prefix backend run dev
```

Di terminal lain:

```powershell
npm --prefix frontend run dev
```

Homepage memuat katalog dan filter vendor. Halaman `/account.html` menangani daftar/masuk, pemulihan kata sandi, profil, dan dashboard pelanggan untuk pesanan, penawaran, serta vendor tersimpan. `/vendor.html` menyediakan dashboard bisnis dengan navigasi untuk profil vendor, layanan, jadwal, booking, dan RFQ. Jalankan migrasi di `database/migrations` berurutan; migrasi `20261216000000_profile_details.sql` menambahkan kolom username, telepon, alamat, dan bio. Tambahkan URL `https://<domain-frontend>/account.html` ke **Supabase Authentication → URL Configuration → Redirect URLs** agar verifikasi email dan pemulihan kata sandi kembali ke aplikasi. Frontend memanggil API Express melalui `/api`; Vite meneruskan request ke backend. Lihat `backend/README.md` untuk detail endpoint dan deployment.

## Deploy ke Vercel + Render

Render membaca `render.yaml` untuk membuat API. Di Vercel, atur **Root Directory** ke `.` (root repository), agar `vercel.json` membangun frontend sebagai situs statis dan tidak menjalankan Express sebagai Vercel Function. Isi `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, dan `VITE_API_BASE_URL` dengan URL service Render (tanpa `/api`), kemudian redeploy.

> **Keamanan:** migrasi awal memiliki policy latihan yang terbuka; migrasi marketplace berikutnya menggantinya dengan RLS berbasis akun. Jalankan seluruh migrasi secara berurutan. Jangan gunakan database hanya dengan migrasi awal. Jangan pernah memasukkan `service_role` key ke frontend.
