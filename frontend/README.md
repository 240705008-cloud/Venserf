# Frontend Venserf

Website Venserf dibangun dengan Vite + HTML/CSS/JavaScript murni (tanpa framework UI). Data diambil dari `/api` dan autentikasi memakai Supabase client.

## Halaman

| File | Fungsi |
| --- | --- |
| `index.html` | Beranda, pencarian, kategori, katalog vendor |
| `vendor.html` | Portal vendor |
| `vendor-detail.html` | Detail vendor (halaman penuh, ada tombol kembali) |
| `account.html` | Login/daftar, dashboard, profil, booking |

## Setup

```powershell
npm --prefix frontend ci
Copy-Item frontend\.env.example frontend\.env.local
```

Isi `frontend/.env.local`:

- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_PUBLISHABLE_KEY` (atau `VITE_SUPABASE_ANON_KEY` untuk proyek lama)
- `VITE_API_BASE_URL` — kosongkan untuk same-origin `/api` di Vercel; di lokal Vite proxy ke `http://localhost:3001`

Jalankan: `npm --prefix frontend run dev` → `http://localhost:5173`.
Build: `npm --prefix frontend run build` → `frontend/dist`.

## Catatan gaya

- CSS ada di `assets/css/styles.css`; tidak ada CSS per halaman.
- Scrollbar disembunyikan secara global, tetapi scrolling tetap berfungsi.
- Tombol kembali memakai `.back-button` agar tetap tampil di layar kecil (`.view-all` sengaja disembunyikan di mobile).
- URL foto profil/logo dicadangkan di `localStorage` (`venserf:*`) supaya tetap tampil saat kolom database belum tersedia; cadangan ini bukan pengganti penyimpanan Supabase.
- Pelanggan bisa membatalkan pesanan dari halaman akun serta mengubah/menghapus ulasannya di halaman detail vendor.
