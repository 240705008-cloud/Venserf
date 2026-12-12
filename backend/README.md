# Backend Venserf

Backend Venserf menggunakan Supabase sebagai managed backend: PostgreSQL, REST API, dan Row Level Security. Frontend mengakses API Supabase menggunakan publishable key; tidak ada server Node.js terpisah pada MVP ini.

Migrasi database berada di `../database/migrations`. Jika kelak ada proses server-side, letakkan Supabase Edge Functions di folder ini dan simpan secret hanya di environment server, jangan di bundle frontend.

Jalankan migrasi awal di `../database/migrations/20261213000000_initial_schema.sql`, lalu migrasi fitur di `../database/migrations/20261213010000_marketplace_features.sql`. Migrasi kedua menambahkan profil autentikasi, kepemilikan vendor, pemesanan atomik, penawaran, dan policy RLS berbasis pengguna.

**Peringatan:** migrasi awal membuka akses latihan untuk role `anon`; migrasi kedua mencabut akses tulis tersebut. Pastikan kedua migrasi dijalankan berurutan sebelum memakai fitur akun dan marketplace.
