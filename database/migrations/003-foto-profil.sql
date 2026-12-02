-- ========================================================================================
-- MIGRASI 003: foto profil (tombol "Ganti Foto" di halaman Profil Saya)
--
-- AMAN dijalankan pada database yang sudah berisi data: hanya MENAMBAH satu kolom kosong (NULL)
-- di tabel akun. NULL = belum ada foto (web menampilkan inisial nama seperti sekarang).
-- Boleh dijalankan berulang kali.
--
-- Foto disimpan sebagai gambar kecil (maks. sekitar 256x256 px, puluhan KB) dalam bentuk data-URI,
-- sudah diperkecil di browser dan diperiksa lagi di server (jenis berkas & ukuran).
--
-- Cara pakai: Supabase Dashboard -> SQL Editor -> New query -> tempel isi file ini -> Run.
-- ========================================================================================

ALTER TABLE akun ADD COLUMN IF NOT EXISTS foto TEXT;

COMMENT ON COLUMN akun.foto IS 'Foto profil: data-URI gambar kecil (jpeg/png/webp). NULL = pakai inisial nama.';
