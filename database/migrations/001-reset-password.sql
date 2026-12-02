-- ========================================================================================
-- MIGRASI 001: reset password lewat link email
--
-- AMAN dijalankan pada database yang sudah berisi data: hanya MENAMBAH satu tabel baru,
-- tidak mengubah / menghapus tabel lain. Boleh dijalankan berulang kali.
--
-- Cara pakai: Supabase Dashboard -> SQL Editor -> New query -> tempel seluruh isi file ini -> Run.
-- ========================================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS reset_password (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    akun_id       UUID NOT NULL REFERENCES akun (id) ON DELETE CASCADE,
    -- Yang disimpan adalah SHA-256 dari token, bukan token-nya. Jika database bocor, link tidak bisa dipakai.
    token_hash    CHAR(64) NOT NULL,
    kedaluwarsa   TIMESTAMPTZ NOT NULL,                     -- link berlaku 30 menit
    dipakai_pada  TIMESTAMPTZ,                              -- terisi saat link dipakai (sekali pakai)
    dibuat_pada   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT reset_password_token_unik UNIQUE (token_hash)
);
CREATE INDEX IF NOT EXISTS reset_password_akun_idx ON reset_password (akun_id);

COMMENT ON TABLE reset_password IS 'Token sekali pakai untuk reset password lewat email (disimpan dalam bentuk hash).';

-- Sama seperti tabel lain: hanya server (secret key) yang boleh membaca/menulis, bukan browser.
ALTER TABLE reset_password ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE reset_password FROM anon, authenticated;

COMMIT;
