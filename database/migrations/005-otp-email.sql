-- ========================================================================================
-- MIGRASI 005: kode OTP email saat pendaftaran dan ganti email
--
-- AMAN dijalankan pada database yang sudah berisi data: hanya MENAMBAH satu tabel baru,
-- tidak mengubah / menghapus tabel lain. Boleh dijalankan berulang kali.
--
-- Jalankan SEBELUM kode server yang baru dipasang; tanpa tabel ini pendaftaran yang memakai email dan ganti email gagal.
--
-- Cara pakai: Supabase Dashboard -> SQL Editor -> New query -> tempel seluruh isi file ini -> Run.
-- ========================================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS otp_email (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email         VARCHAR(100) NOT NULL,                    -- alamat yang sedang dibuktikan (belum tentu sudah dipakai akun)
    kode_hash     CHAR(64) NOT NULL,                        -- HMAC dari email + kode, bukan kodenya
    percobaan     SMALLINT NOT NULL DEFAULT 0,              -- berapa kali kode ini sudah dicoba
    kedaluwarsa   TIMESTAMPTZ NOT NULL,                     -- kode berlaku 10 menit
    dipakai_pada  TIMESTAMPTZ,                              -- terisi saat kode dipakai atau diganti kode baru
    dibuat_pada   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS otp_email_idx ON otp_email (email, dibuat_pada DESC);

COMMENT ON TABLE otp_email IS 'Kode OTP sekali pakai untuk memastikan email pengguna (disimpan dalam bentuk hash).';

-- Sama seperti tabel lain: hanya server (secret key) yang boleh membaca/menulis, bukan browser.
ALTER TABLE otp_email ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE otp_email FROM anon, authenticated;

COMMIT;
