-- ========================================================================================
-- MIGRASI 002: pencabutan sesi login lama (dipakai saat password diganti / direset)
--
-- AMAN dijalankan pada database yang sudah berisi data: hanya MENAMBAH satu kolom kosong (NULL)
-- di tabel akun. NULL = tidak ada pencabutan, jadi tidak ada yang ter-logout saat migrasi dijalankan.
-- Boleh dijalankan berulang kali.
--
-- Cara pakai: Supabase Dashboard -> SQL Editor -> New query -> tempel isi file ini -> Run.
-- ========================================================================================

ALTER TABLE akun ADD COLUMN IF NOT EXISTS sesi_sah_sejak TIMESTAMPTZ;

COMMENT ON COLUMN akun.sesi_sah_sejak IS 'Token login yang diterbitkan SEBELUM waktu ini tidak berlaku lagi (diisi saat password diganti/direset).';
