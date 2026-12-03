# E-Surat Kecamatan Sanga-sanga

Sistem pelayanan surat online: warga mendaftar dan mengajukan surat, admin kecamatan memverifikasi dan
menerbitkan surat bertanda tangan digital (QR), dan siapa pun dapat memeriksa keaslian surat.

## Menjalankan

```bash
npm install                 # sekali saja
cp .env.example .env        # lalu isi SUPABASE_URL, SUPABASE_SECRET_KEY, JWT_SECRET
                            # (Windows: salin manual .env.example menjadi .env)
```

1. Di **Supabase Dashboard → SQL Editor**, tempel dan jalankan isi `database/schema.sql` (sekali, untuk setup awal).
2. Isi `SEED_ADMIN_NIP`, `SEED_ADMIN_NAMA`, `SEED_ADMIN_JABATAN`, `SEED_ADMIN_PASSWORD` di `.env`, lalu:
   `npm run seed` — mengisi katalog jenis surat dan membuat akun admin pertama.
3. `npm start` — membangun `frontend/index.html` lalu menjalankan server.
4. Buka **http://localhost:5000** (bukan lewat Live Server; server ini menyajikan halaman *dan* API).

Saat produksi, isi juga `NODE_ENV=production`, `PUBLIC_URL` (alamat resmi situs, dipakai pada QR di surat), dan `JWT_SECRET` yang kuat.

## Deploy ke Vercel

Pengaturan sudah ada di `vercel.json` (pintu masuk `api/index.js`). Impor repo di Vercel, lalu isi Environment Variables:
`SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `JWT_SECRET`, `NODE_ENV=production`, `TRUST_PROXY=1`, `PUBLIC_URL`,
`CRON_SECRET`, dan `NODEJS_HELPERS=0` (agar unggah berkas mentah diterima Express). Untuk email tambahkan variabel di `.env.example`.

Perbedaan dengan server biasa: pembersihan berkas yatim berjalan sekali sehari (Vercel Cron), dan pembatas percobaan
(rate limit) dihitung per instance sehingga tidak seketat di satu server.

## Perintah

| Perintah | Fungsi |
|---|---|
| `npm start` / `npm run dev` | Bangun `index.html` lalu jalankan server (port dari `.env`, bawaan 5000) |
| `npm run build` | Hanya membangun `frontend/index.html` dari `frontend/pages/` |
| `npm run seed` | Katalog jenis surat + akun admin pertama (aman diulang, tidak menghapus data) |
| `npm test` | Uji unit (tanpa database) |
| `npm run test:e2e` | Uji alur lengkap ke database asli; **menulis lalu menghapus** data uji `99990000…` |
| `npm run cleanup:uploads` | Daftar berkas yatim di storage (tambahkan `-- --apply` untuk menghapus) |

## Peta folder

```
.env, .env.example, package.json     konfigurasi (di root)
backend/
  server.js                          Express: API, autentikasi, upload, penyajian frontend
  scripts/seed.js                    isi katalog + admin pertama
  scripts/cleanup-uploads.js         pembersih berkas yatim (juga dipanggil server tiap 6 jam)
database/
  schema.sql                         seluruh tabel & fungsi Supabase (jalankan sekali)
frontend/                            satu-satunya folder yang dikirim ke browser
  index.html                         HASIL BUILD — jangan diedit langsung
  manifest.json, sw.js, assets/      PWA & gambar
  css/
  pages/                             SUMBER halaman (digabung oleh tools/build.js)
    layout/shell.html                kerangka halaman + urutan script
    umum/    katalog, informasi, panduan, cek-keaslian, detail-layanan, pengaturan
    warga/   dashboard, pengajuan-baru, surat-saya
    admin/   beranda (ringkasan admin), verifikasi, arsip
  js/
    core/    app, api, store, config, actions, select (menu pilihan), tanggal (kalender), lapisan (wadah pop-up), translations, pwa
    umum/    catalog, qrValidator, letterTemplate, lightbox (pratinjau berkas), notifikasi
    warga/   formWizard, tracking, dashboard
    admin/   admin, beranda
    vendor/  qrcode.min.js
tools/build.js                       menyusun frontend/index.html
tests/                               uji unit + e2e
_arsip/                              skrip lama yang tidak dipakai lagi (aman dihapus)
```

Catatan: `app.js` dan `tracking.js` masih memuat logika warga *dan* admin sekaligus (hanya dipindah, belum dipecah);
halaman `dashboard` dan `surat-saya` dipakai kedua peran dengan tampilan yang menyesuaikan.

## Mengubah tampilan

Edit file di `frontend/pages/…` atau `frontend/css`, lalu `npm run build` (atau `npm start` ulang).
Jangan mengedit `frontend/index.html` langsung — akan tertimpa saat build berikutnya.

## Keamanan singkat

- Database hanya diakses server dengan `SUPABASE_SECRET_KEY`; kunci itu tidak pernah dikirim ke browser.
- Password disimpan sebagai hash bcrypt; sesi memakai token bertanda tangan: 8 jam tanpa "Ingat saya";
  dengan "Ingat saya" diperpanjang tiap web dibuka dan habis bila tidak dibuka 30 hari (warga) / 7 hari (admin).
  "Keluar dari Semua Perangkat" dan ganti/reset password mencabut sesi lama di server.
- Berkas persyaratan di bucket privat `dokumen`, diakses lewat tautan sementara (2 menit).
- Hanya `frontend/` yang dapat diunduh dari server; `.env`, `backend/`, `database/`, `tests/` tidak tersaji.
