# Aset promosi Venserf

Folder ini berisi aset pemasaran untuk 20 akun vendor demo yang dibuat oleh
`database/scripts/seed-random-vendors.mjs`.

## Poster promosi

`promo/` berisi 20 poster PNG 1080×1080 (1 per vendor) dengan nama vendor,
kategori, lokasi, layanan unggulan, harga, dan ajakan booking.

Regenerate poster:

```powershell
python marketing/generate_posters.py
```

Poster dibuat dengan Pillow (tanpa API gambar eksternal), jadi bisa dijalankan
ulang kapan saja. File fonts memakai Arial dari Windows; sesuaikan `FONT_DIR`
di script jika dijalankan di OS lain.

## Akun vendor demo

Password untuk semua akun: `Venserf2026!`

| Email | Vendor |
| --- | --- |
| vendor01.demo@example.com | Cahaya Senja Decor |
| vendor02.demo@example.com | Dapur Rasa Aceh |
| vendor03.demo@example.com | Gedung Teungku Chik |
| vendor04.demo@example.com | Ballroom Ujong |
| vendor05.demo@example.com | Bumbu Kuala Catering |
| vendor06.demo@example.com | Aula Serambi Hall |
| vendor07.demo@example.com | Studio Narasumber Aceh |
| vendor08.demo@example.com | Talkshow Serambi |
| vendor09.demo@example.com | Dekor Melati |
| vendor10.demo@example.com | MC Rahmawati |
| vendor11.demo@example.com | Pemateri Inspira |
| vendor12.demo@example.com | Aceh Decor Atelier |
| vendor13.demo@example.com | MC Andi Pratama |
| vendor14.demo@example.com | Katering Lambeut |
| vendor15.demo@example.com | Sajian Sederhana |
| vendor16.demo@example.com | Rumoh Hias |
| vendor17.demo@example.com | Citarasa Nusantara |
| vendor18.demo@example.com | Bunga & Lampu Studio |
| vendor19.demo@example.com | Rumoh Gadang Venue |
| vendor20.demo@example.com | Taman Meuligoe |

## Catatan skema

Database Supabase yang aktif belum menjalankan migrasi
`database/migrations/20261218000000_social_features.sql`, sehingga kolom
`logo_url`/kontak dan tabel `service_images` belum ada. Seed otomatis
mendeteksi ini dan menyimpan gambar produk di `services.image_url` (kolom yang
sudah ada dan ditampilkan kartu vendor). Setelah migrasi tersebut dijalankan,
jalankan ulang seed dengan menghapus vendor demo terlebih dahulu untuk
mendapatkan logo, kanal kontak, dan galeri lengkap.
