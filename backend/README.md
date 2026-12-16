# Backend Venserf

Backend API menggunakan Node.js dan Express. Frontend memanggil API `/api`; backend memvalidasi access token Supabase pada setiap endpoint privat, lalu mengakses PostgreSQL dengan token pengguna agar Row Level Security tetap diterapkan. `service_role` tidak digunakan. Helmet memasang header keamanan HTTP dan API membatasi permintaan ke 120 per menit per IP.

## Konfigurasi

1. Salin `.env.example` menjadi `.env` di folder `backend/`.
2. Isi `SUPABASE_URL` dan `SUPABASE_PUBLISHABLE_KEY` dari proyek Supabase. Gunakan publishable/anon key, bukan secret atau `service_role`.
3. Isi `VITE_SUPABASE_URL` dan `VITE_SUPABASE_PUBLISHABLE_KEY` di `frontend/.env.local` untuk proses autentikasi browser.
4. Jalankan semua migrasi pada `../database/migrations` secara berurutan berdasarkan nama file.

Jika backend berada di belakang reverse proxy, set `TRUST_PROXY_HOPS` ke jumlah hop proxy tepercaya. Biarkan `0` saat dijalankan langsung.

## Menjalankan lokal

Pasang dependencies sekali dari masing-masing folder:

```powershell
cd backend
npm install
```

```powershell
cd frontend
npm install
```

Jalankan backend di terminal pertama:

```powershell
cd backend
npm run dev
```

Jalankan frontend di terminal kedua:

```powershell
cd frontend
npm run dev
```

Vite meneruskan request `/api` ke Express di `http://localhost:3001`. Cek status backend di `/api/health`.

## Deployment Vercel + Render

`render.yaml` menyiapkan Express API di Render. Buat Blueprint dari repository, lalu isi `SUPABASE_URL` dan `SUPABASE_PUBLISHABLE_KEY` saat diminta. Render memberi URL backend setelah service dibuat.

Di Vercel, atur **Root Directory** ke `.` (root repository) dan redeploy. `vercel.json` akan membangun folder `frontend` sebagai situs statis; Express tidak dijalankan sebagai Vercel Function. Tambahkan environment variables:

- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_PUBLISHABLE_KEY`
- `VITE_API_BASE_URL` dengan URL Render, tanpa `/api` di akhir

Jika URL Render berubah, perbarui `VITE_API_BASE_URL` di Vercel dan redeploy frontend. Jangan commit file `.env`.
