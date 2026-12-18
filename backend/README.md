# Backend Venserf

Backend API menggunakan Node.js + Express. Frontend memanggil `/api`; backend memvalidasi access token Supabase pada endpoint privat lalu mengakses data dengan token user supaya **RLS Supabase tetap aktif**. Tidak memakai `service_role`.

## Mode jalan

- **Lokal:** `backend/src/server.js` menjalankan Express server.
- **Vercel:** `api/index.js` (root project) membungkus app Express sebagai Vercel Function untuk route `/api/*`.

## Konfigurasi

1. Salin `.env.example` menjadi `.env` di folder `backend/`.
2. Isi `SUPABASE_URL` dan `SUPABASE_PUBLISHABLE_KEY` (publishable/anon key).
3. Isi env frontend di `frontend/.env.local` (`VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`).
4. Jalankan semua migrasi di `../database/migrations` secara berurutan.

`TRUST_PROXY_HOPS` biarkan `0` untuk lokal. Di Vercel tidak perlu set manual kecuali kamu punya proxy tambahan.

## Menjalankan lokal

```powershell
cd backend
npm install
npm run dev
```

API lokal: `http://localhost:3001` (health: `/api/health`).

Frontend Vite (folder `frontend`) diproxy ke API lokal lewat `vite.config.js`.

## Endpoint utama (ringkas)

- `GET /api/health`
- `GET /api/version` (versi skema API, dipakai untuk cek deploy di Vercel)
- `GET /api/categories`
- `GET /api/vendors`
- `GET /api/slots?date=YYYY-MM-DD&serviceIds=...`
- `GET /api/auth/me`, `PUT /api/auth/profile`, `PATCH /api/auth/avatar` (auth)
- `PATCH /api/orders/:id/cancel` (pelanggan, sebelum pesanan diproses)
- `POST /api/reviews`, `PATCH /api/reviews/:id`, `DELETE /api/reviews/:id` (pelanggan)
- Endpoint booking/RFQ/vendor dashboard (auth + role sesuai route)

## Deploy

Untuk deployment, gunakan setup Vercel di root repo (lihat `README.md` root). Render tidak lagi dipakai di repo ini.
