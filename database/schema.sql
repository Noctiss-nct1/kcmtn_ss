-- ========================================================================================
-- SCHEMA DATABASE SUPABASE (POSTGRESQL) - E-SURAT KECAMATAN SANGA-SANGA
-- Satu-satunya file SQL projek ini; disesuaikan dengan server.js.
--
-- Cara pakai: Supabase Dashboard -> SQL Editor -> tempel seluruh isi file ini -> Run.
-- Setelah itu jalankan:  npm run seed   (katalog jenis surat + akun petugas pertama)
--
-- STRUKTUR (nama tabel berbahasa Indonesia):
--
--   akun ------- 1:1 -------- warga       data penduduk (NIK, nama, TTL, alamat, ...)
--     |
--     '--------- 1:1 -------- petugas     data pegawai kecamatan (NIP, nama, jabatan)
--
--   jenis_surat                           katalog layanan surat
--
--   pengajuan  -> warga (pemohon), jenis_surat
--     |-- lampiran_pengajuan  (1 baris per berkas persyaratan)
--     '-- riwayat_pengajuan   (1 baris per perubahan status / langkah)
--
--   akun menyimpan hanya data LOGIN (email, password_hash, peran). Data diri ada di warga/petugas.
--
-- PENGAMAN: jika salah satu tabel (lama maupun baru) sudah berisi data (>0 baris), seluruh
-- skrip DIBATALKAN dan tidak ada yang berubah (semua dalam satu transaksi). Artinya file ini
-- hanya untuk setup awal; JANGAN dijalankan ulang setelah ada data warga (akan dibatalkan).
-- Perubahan struktur di kemudian hari ditulis sebagai ALTER TABLE terpisah.
-- SUDAH PERNAH DIJALANKAN? Jangan jalankan lagi. Pesan "Migrasi DIBATALKAN" berarti pengaman bekerja dan data aman.
-- Untuk menambah fitur baru pada database yang sudah berisi, pakai file di database/migrations/ (001, 002, ...).
-- ========================================================================================

BEGIN;

DO $$
DECLARE
    t TEXT;
    n BIGINT;
BEGIN
    FOREACH t IN ARRAY ARRAY[
        'otp_email', 'reset_password', 'riwayat_pengajuan', 'lampiran_pengajuan', 'pengajuan', 'jenis_surat', 'petugas', 'warga', 'akun',
        'application_timeline', 'application_attachments', 'applications', 'letter_types', 'users'
    ]
    LOOP
        IF to_regclass('public.' || t) IS NOT NULL THEN
            EXECUTE format('SELECT count(*) FROM public.%I', t) INTO n;
            IF n > 0 THEN
                RAISE EXCEPTION 'DIBATALKAN, DATA AMAN: tabel % berisi % baris. File schema.sql hanya untuk setup awal (database kosong) dan akan menghapus semua tabel. Database ini SUDAH terpasang, jadi JANGAN jalankan file ini lagi. Untuk perubahan baru, jalankan file di folder database/migrations/.', t, n;
            END IF;
        END IF;
    END LOOP;
END $$;

-- Hapus struktur lama (skema versi sebelumnya) dan struktur baru bila skrip ini pernah dijalankan.
DROP FUNCTION IF EXISTS next_letter_seq();
DROP FUNCTION IF EXISTS nomor_urut_surat();
DROP FUNCTION IF EXISTS daftar_warga(TEXT, TEXT, TEXT, TEXT, TEXT);
DROP FUNCTION IF EXISTS buat_pengajuan(TEXT, UUID, TEXT, TEXT, JSONB, JSONB, JSONB);
DROP FUNCTION IF EXISTS ubah_status_pengajuan(TEXT, TEXT, TEXT, UUID, TEXT, TEXT, TEXT);
DROP FUNCTION IF EXISTS ubah_status_pengajuan(TEXT, TEXT, TEXT, UUID, TEXT, TEXT, TEXT, TEXT);
DROP SEQUENCE IF EXISTS letter_number_seq;
DROP SEQUENCE IF EXISTS urutan_nomor_surat;

DROP TABLE IF EXISTS otp_email CASCADE;
DROP TABLE IF EXISTS reset_password CASCADE;
DROP TABLE IF EXISTS riwayat_pengajuan CASCADE;
DROP TABLE IF EXISTS lampiran_pengajuan CASCADE;
DROP TABLE IF EXISTS pengajuan CASCADE;
DROP TABLE IF EXISTS jenis_surat CASCADE;
DROP TABLE IF EXISTS petugas CASCADE;
DROP TABLE IF EXISTS warga CASCADE;
DROP TABLE IF EXISTS akun CASCADE;
DROP TABLE IF EXISTS application_timeline CASCADE;
DROP TABLE IF EXISTS application_attachments CASCADE;
DROP TABLE IF EXISTS applications CASCADE;
DROP TABLE IF EXISTS letter_types CASCADE;
DROP TABLE IF EXISTS users CASCADE;
DROP TYPE IF EXISTS application_status;
DROP TYPE IF EXISTS user_role;

-- ----------------------------------------------------------------------------------------
-- 1. TABEL
-- ----------------------------------------------------------------------------------------

-- AKUN: data login. Satu akun = satu warga ATAU satu petugas.
CREATE TABLE akun (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    peran           TEXT NOT NULL CHECK (peran IN ('warga', 'petugas')),
    email           VARCHAR(100),
    password_hash   TEXT NOT NULL,                          -- hash bcrypt ($2a$/$2b$...), BUKAN password asli
    aktif           BOOLEAN NOT NULL DEFAULT true,          -- false = akun diblokir, tidak bisa login
    terakhir_login  TIMESTAMPTZ,
    foto            TEXT,                                   -- foto profil (data-URI kecil); NULL = pakai inisial nama
    sesi_sah_sejak  TIMESTAMPTZ,                            -- token login yang terbit sebelum waktu ini ditolak (diisi saat password diganti/direset)
    dibuat_pada     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    diubah_pada     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT akun_email_unik UNIQUE (email),
    CONSTRAINT akun_email_huruf_kecil CHECK (email IS NULL OR email = lower(email))
);

-- WARGA: data penduduk yang mendaftar. NIK unik, 16 digit angka.
CREATE TABLE warga (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    akun_id             UUID NOT NULL REFERENCES akun (id) ON DELETE CASCADE,
    nik                 VARCHAR(16) NOT NULL,
    nama                VARCHAR(100) NOT NULL,
    tempat_lahir        VARCHAR(50),
    tanggal_lahir       DATE,
    jenis_kelamin       VARCHAR(20) CHECK (jenis_kelamin IN ('Laki-laki', 'Perempuan')),
    agama               VARCHAR(20) CHECK (agama IN ('Islam', 'Kristen', 'Katolik', 'Hindu', 'Buddha', 'Konghucu')),
    pekerjaan           VARCHAR(50),
    alamat              TEXT,
    rt                  VARCHAR(5),
    rw                  VARCHAR(5),
    no_hp               VARCHAR(20),
    nik_terverifikasi   BOOLEAN NOT NULL DEFAULT false,     -- diisi petugas setelah mencocokkan dengan KTP asli
    dibuat_pada         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    diubah_pada         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT warga_akun_unik UNIQUE (akun_id),
    CONSTRAINT warga_nik_unik UNIQUE (nik),
    CONSTRAINT warga_nik_format CHECK (nik ~ '^[0-9]{16}$')
);

-- PETUGAS: data pegawai kecamatan. NIP disimpan tanpa spasi.
CREATE TABLE petugas (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    akun_id      UUID NOT NULL REFERENCES akun (id) ON DELETE CASCADE,
    nip          VARCHAR(30) NOT NULL,
    nama         VARCHAR(100) NOT NULL,                     -- nama pegawai (bukan penandatangan surat: itu Camat)
    jabatan      VARCHAR(100),
    no_hp        VARCHAR(20),
    alamat       TEXT,
    dibuat_pada  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    diubah_pada  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT petugas_akun_unik UNIQUE (akun_id),
    CONSTRAINT petugas_nip_unik UNIQUE (nip)
);

-- JENIS_SURAT: katalog layanan (diisi oleh `npm run seed` dari katalog di frontend/js/core/store.js).
CREATE TABLE jenis_surat (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    kode            VARCHAR(60) NOT NULL,                   -- mis. 'sku', 'domisili'
    judul           VARCHAR(150) NOT NULL,
    kategori        VARCHAR(60),
    deskripsi       TEXT,
    estimasi_waktu  VARCHAR(50),
    ikon            VARCHAR(50),
    warna           VARCHAR(20),
    aktif           BOOLEAN NOT NULL DEFAULT true,
    persyaratan     JSONB NOT NULL DEFAULT '[]'::jsonb,     -- daftar berkas yang harus diunggah
    isian_form      JSONB NOT NULL DEFAULT '[]'::jsonb,     -- kolom isian tambahan per jenis surat
    dibuat_pada     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    diubah_pada     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT jenis_surat_kode_unik UNIQUE (kode)
);

-- PENGAJUAN: permohonan surat. id = nomor resi (mis. SRT-202611-482913).
CREATE TABLE pengajuan (
    id                   TEXT PRIMARY KEY,
    warga_id             UUID NOT NULL REFERENCES warga (id) ON DELETE RESTRICT,   -- arsip resmi: tidak ikut terhapus
    jenis_surat_id       UUID REFERENCES jenis_surat (id) ON DELETE SET NULL,
    kode_jenis           VARCHAR(60),                       -- salinan kode jenis surat saat diajukan
    judul_surat          VARCHAR(150) NOT NULL,             -- salinan judul saat diajukan
    data_pemohon         JSONB NOT NULL DEFAULT '{}'::jsonb,  -- SALINAN data diri saat diajukan (surat tidak berubah bila profil diubah)
    data_form            JSONB NOT NULL DEFAULT '{}'::jsonb,  -- isian khusus jenis surat
    status               TEXT NOT NULL DEFAULT 'pending'
                         CHECK (status IN ('pending', 'processing', 'approved', 'rejected', 'revision')),
    catatan_petugas      TEXT,
    nomor_surat          VARCHAR(100),
    tanggal_terbit       TIMESTAMPTZ,
    kode_qr              VARCHAR(32),
    ditandatangani_oleh  VARCHAR(100),                      -- nama Camat saat surat terbit
    nip_penandatangan    VARCHAR(30),                       -- NIP Camat saat surat terbit
    petugas_id           UUID REFERENCES petugas (id) ON DELETE SET NULL,          -- petugas yang terakhir memproses
    dibuat_pada          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    diubah_pada          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT pengajuan_resi_format CHECK (id ~ '^SRT-[0-9]{6}-[0-9]{6}$'),
    CONSTRAINT pengajuan_terbit_lengkap CHECK (
        status <> 'approved' OR (nomor_surat IS NOT NULL AND kode_qr IS NOT NULL AND tanggal_terbit IS NOT NULL)
    )
);
CREATE UNIQUE INDEX pengajuan_nomor_surat_unik ON pengajuan (nomor_surat) WHERE nomor_surat IS NOT NULL;
CREATE UNIQUE INDEX pengajuan_kode_qr_unik ON pengajuan (kode_qr) WHERE kode_qr IS NOT NULL;
CREATE INDEX pengajuan_warga_idx ON pengajuan (warga_id, dibuat_pada DESC);
CREATE INDEX pengajuan_status_idx ON pengajuan (status, dibuat_pada DESC);

-- LAMPIRAN_PENGAJUAN: berkas persyaratan. Isi berkas ada di Supabase Storage (bucket privat "dokumen").
CREATE TABLE lampiran_pengajuan (
    id                BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    pengajuan_id      TEXT NOT NULL REFERENCES pengajuan (id) ON DELETE CASCADE,
    nama_persyaratan  VARCHAR(100) NOT NULL DEFAULT '',     -- mis. 'KTP Pemohon'
    nama_berkas       VARCHAR(150) NOT NULL DEFAULT '',
    ukuran            VARCHAR(20),
    tipe_mime         VARCHAR(60),
    path_storage      TEXT,                                 -- lokasi di bucket: <akun_id>/<waktu>-<acak>.<ext>
    diunggah_pada     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX lampiran_pengajuan_idx ON lampiran_pengajuan (pengajuan_id);
CREATE INDEX lampiran_path_idx ON lampiran_pengajuan (path_storage) WHERE path_storage IS NOT NULL;

-- RIWAYAT_PENGAJUAN: jejak setiap langkah/perubahan status (ditampilkan sebagai timeline ke warga).
CREATE TABLE riwayat_pengajuan (
    id              BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    pengajuan_id    TEXT NOT NULL REFERENCES pengajuan (id) ON DELETE CASCADE,
    langkah         VARCHAR(100) NOT NULL,
    status_langkah  TEXT NOT NULL CHECK (status_langkah IN ('completed', 'active', 'rejected')),
    catatan         TEXT,
    petugas_id      UUID REFERENCES petugas (id) ON DELETE SET NULL,
    waktu           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX riwayat_pengajuan_idx ON riwayat_pengajuan (pengajuan_id, id);

-- RESET PASSWORD: token sekali pakai (disimpan sebagai hash SHA-256), berlaku 30 menit.
CREATE TABLE reset_password (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    akun_id       UUID NOT NULL REFERENCES akun (id) ON DELETE CASCADE,
    token_hash    CHAR(64) NOT NULL,
    kedaluwarsa   TIMESTAMPTZ NOT NULL,
    dipakai_pada  TIMESTAMPTZ,
    dibuat_pada   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT reset_password_token_unik UNIQUE (token_hash)
);
CREATE INDEX reset_password_akun_idx ON reset_password (akun_id);

-- OTP EMAIL: kode 6 digit saat mendaftar atau mengganti email (disimpan sebagai HMAC), berlaku 10 menit.
CREATE TABLE otp_email (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email         VARCHAR(100) NOT NULL,
    kode_hash     CHAR(64) NOT NULL,
    percobaan     SMALLINT NOT NULL DEFAULT 0,
    kedaluwarsa   TIMESTAMPTZ NOT NULL,
    dipakai_pada  TIMESTAMPTZ,
    dibuat_pada   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX otp_email_idx ON otp_email (email, dibuat_pada DESC);

COMMENT ON TABLE akun IS 'Data login (email, password_hash, peran). Data diri ada di tabel warga / petugas.';
COMMENT ON TABLE warga IS 'Data penduduk yang mendaftar sebagai pemohon surat.';
COMMENT ON TABLE petugas IS 'Data pegawai kecamatan yang memverifikasi dan menerbitkan surat.';
COMMENT ON TABLE jenis_surat IS 'Katalog layanan surat beserta persyaratannya.';
COMMENT ON TABLE pengajuan IS 'Permohonan surat dari warga; id = nomor resi.';
COMMENT ON TABLE lampiran_pengajuan IS 'Berkas persyaratan per pengajuan (isi berkas di Storage).';
COMMENT ON TABLE riwayat_pengajuan IS 'Jejak perubahan status per pengajuan.';

-- ----------------------------------------------------------------------------------------
-- 2. FUNGSI (satu fungsi = satu transaksi, jadi data dua tabel tidak mungkin setengah tersimpan)
--    Hanya dapat dipanggil oleh server (service_role), tidak oleh browser.
-- ----------------------------------------------------------------------------------------

-- Urutan nomor surat (atomik: dua petugas yang menyetujui bersamaan tidak akan mendapat nomor sama)
CREATE SEQUENCE urutan_nomor_surat START 1;
CREATE FUNCTION nomor_urut_surat() RETURNS BIGINT LANGUAGE sql AS $$
    SELECT nextval('urutan_nomor_surat')
$$;

-- Pendaftaran warga: membuat akun + data warga sekaligus.
CREATE FUNCTION daftar_warga(
    p_nik TEXT, p_nama TEXT, p_email TEXT, p_no_hp TEXT, p_password_hash TEXT
) RETURNS JSONB LANGUAGE plpgsql AS $$
DECLARE
    v_akun  UUID;
    v_warga UUID;
BEGIN
    INSERT INTO akun (peran, email, password_hash)
    VALUES ('warga', p_email, p_password_hash)
    RETURNING id INTO v_akun;

    INSERT INTO warga (akun_id, nik, nama, no_hp)
    VALUES (v_akun, p_nik, p_nama, p_no_hp)
    RETURNING id INTO v_warga;

    RETURN jsonb_build_object('akun_id', v_akun, 'warga_id', v_warga);
END
$$;

-- Pengajuan baru: pengajuan + lampiran + dua baris riwayat awal.
-- p_lampiran = array JSON: [{"nama_persyaratan":"KTP","nama_berkas":"ktp.png","ukuran":"1.2 MB","tipe_mime":"image/png","path_storage":"..."}]
CREATE FUNCTION buat_pengajuan(
    p_id TEXT, p_warga_id UUID, p_kode TEXT, p_judul TEXT,
    p_data_pemohon JSONB, p_data_form JSONB, p_lampiran JSONB
) RETURNS TEXT LANGUAGE plpgsql AS $$
DECLARE
    v_jenis UUID;
    v_item  JSONB;
BEGIN
    SELECT id INTO v_jenis FROM jenis_surat WHERE kode = p_kode;

    INSERT INTO pengajuan (id, warga_id, jenis_surat_id, kode_jenis, judul_surat, data_pemohon, data_form)
    VALUES (p_id, p_warga_id, v_jenis, p_kode, p_judul, COALESCE(p_data_pemohon, '{}'::jsonb), COALESCE(p_data_form, '{}'::jsonb));

    FOR v_item IN SELECT value FROM jsonb_array_elements(COALESCE(p_lampiran, '[]'::jsonb))
    LOOP
        INSERT INTO lampiran_pengajuan (pengajuan_id, nama_persyaratan, nama_berkas, ukuran, tipe_mime, path_storage)
        VALUES (
            p_id,
            COALESCE(v_item ->> 'nama_persyaratan', ''),
            COALESCE(v_item ->> 'nama_berkas', ''),
            NULLIF(v_item ->> 'ukuran', ''),
            NULLIF(v_item ->> 'tipe_mime', ''),
            NULLIF(v_item ->> 'path_storage', '')
        );
    END LOOP;

    INSERT INTO riwayat_pengajuan (pengajuan_id, langkah, status_langkah, catatan)
    VALUES
        (p_id, 'Pengajuan Diterima', 'completed', 'Permohonan berhasil dikirim melalui portal online'),
        (p_id, 'Verifikasi Berkas', 'active', 'Menunggu verifikasi admin kecamatan');

    RETURN p_id;
END
$$;

-- Keputusan petugas: ubah status + catat riwayat (+ data penerbitan bila disetujui).
-- Pesan kesalahan khusus dibaca server: PENGAJUAN_TIDAK_ADA, SURAT_SUDAH_TERBIT, DATA_TERBIT_TIDAK_LENGKAP, STATUS_TIDAK_VALID
CREATE FUNCTION ubah_status_pengajuan(
    p_id TEXT, p_status TEXT, p_catatan TEXT, p_petugas_id UUID,
    p_nomor_surat TEXT, p_ditandatangani_oleh TEXT, p_kode_qr TEXT, p_nip_penandatangan TEXT DEFAULT NULL
) RETURNS VOID LANGUAGE plpgsql AS $$
DECLARE
    v_status_lama TEXT;
    v_catatan     TEXT := NULLIF(btrim(COALESCE(p_catatan, '')), '');
BEGIN
    SELECT status INTO v_status_lama FROM pengajuan WHERE id = p_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'PENGAJUAN_TIDAK_ADA';
    END IF;
    IF v_status_lama = 'approved' THEN
        RAISE EXCEPTION 'SURAT_SUDAH_TERBIT';
    END IF;

    IF p_status = 'approved' THEN
        IF p_nomor_surat IS NULL OR p_kode_qr IS NULL THEN
            RAISE EXCEPTION 'DATA_TERBIT_TIDAK_LENGKAP';
        END IF;
        UPDATE pengajuan
           SET status = 'approved', catatan_petugas = COALESCE(v_catatan, catatan_petugas),
               nomor_surat = p_nomor_surat, tanggal_terbit = NOW(), kode_qr = p_kode_qr,
               ditandatangani_oleh = p_ditandatangani_oleh, nip_penandatangan = p_nip_penandatangan,
               petugas_id = p_petugas_id, diubah_pada = NOW()
         WHERE id = p_id;
        INSERT INTO riwayat_pengajuan (pengajuan_id, langkah, status_langkah, catatan, petugas_id)
        VALUES (p_id, 'Penerbitan Surat & TTD Digital', 'completed',
                COALESCE(v_catatan, 'Disetujui & Diterbitkan No: ' || p_nomor_surat), p_petugas_id);

    ELSIF p_status = 'processing' THEN
        UPDATE pengajuan
           SET status = 'processing', catatan_petugas = COALESCE(v_catatan, catatan_petugas),
               petugas_id = p_petugas_id, diubah_pada = NOW()
         WHERE id = p_id;
        INSERT INTO riwayat_pengajuan (pengajuan_id, langkah, status_langkah, catatan, petugas_id)
        VALUES (p_id, 'Sedang Diproses', 'active',
                COALESCE(v_catatan, 'Berkas sedang diproses dan diverifikasi oleh admin kecamatan.'), p_petugas_id);

    ELSIF p_status = 'revision' THEN
        UPDATE pengajuan
           SET status = 'revision', catatan_petugas = COALESCE(v_catatan, catatan_petugas),
               petugas_id = p_petugas_id, diubah_pada = NOW()
         WHERE id = p_id;
        INSERT INTO riwayat_pengajuan (pengajuan_id, langkah, status_langkah, catatan, petugas_id)
        VALUES (p_id, 'Permintaan Perbaikan Berkas', 'rejected',
                COALESCE(v_catatan, 'Berkas perlu perbaikan/revisi oleh pemohon.'), p_petugas_id);

    ELSIF p_status = 'rejected' THEN
        UPDATE pengajuan
           SET status = 'rejected', catatan_petugas = COALESCE(v_catatan, catatan_petugas),
               petugas_id = p_petugas_id, diubah_pada = NOW()
         WHERE id = p_id;
        INSERT INTO riwayat_pengajuan (pengajuan_id, langkah, status_langkah, catatan, petugas_id)
        VALUES (p_id, 'Permohonan Ditolak', 'rejected',
                COALESCE(v_catatan, 'Permohonan ditolak oleh admin kecamatan.'), p_petugas_id);

    ELSE
        RAISE EXCEPTION 'STATUS_TIDAK_VALID';
    END IF;
END
$$;

REVOKE ALL ON FUNCTION nomor_urut_surat() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION daftar_warga(TEXT, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION buat_pengajuan(TEXT, UUID, TEXT, TEXT, JSONB, JSONB, JSONB) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION ubah_status_pengajuan(TEXT, TEXT, TEXT, UUID, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION nomor_urut_surat() TO service_role;
GRANT EXECUTE ON FUNCTION daftar_warga(TEXT, TEXT, TEXT, TEXT, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION buat_pengajuan(TEXT, UUID, TEXT, TEXT, JSONB, JSONB, JSONB) TO service_role;
GRANT EXECUTE ON FUNCTION ubah_status_pengajuan(TEXT, TEXT, TEXT, UUID, TEXT, TEXT, TEXT, TEXT) TO service_role;

-- ----------------------------------------------------------------------------------------
-- 3. KEAMANAN (RLS)
-- Semua akses data lewat server Express memakai SECRET key (melewati RLS).
-- RLS DINYALAKAN TANPA POLICY + hak akses anon/authenticated dicabut => siapa pun yang memegang
-- publishable/anon key (yang terlihat di browser) TIDAK BISA membaca atau menulis apa pun.
-- ----------------------------------------------------------------------------------------
ALTER TABLE akun               ENABLE ROW LEVEL SECURITY;
ALTER TABLE warga              ENABLE ROW LEVEL SECURITY;
ALTER TABLE petugas            ENABLE ROW LEVEL SECURITY;
ALTER TABLE jenis_surat        ENABLE ROW LEVEL SECURITY;
ALTER TABLE pengajuan          ENABLE ROW LEVEL SECURITY;
ALTER TABLE lampiran_pengajuan ENABLE ROW LEVEL SECURITY;
ALTER TABLE riwayat_pengajuan  ENABLE ROW LEVEL SECURITY;
ALTER TABLE reset_password     ENABLE ROW LEVEL SECURITY;
ALTER TABLE otp_email          ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE akun, warga, petugas, jenis_surat, pengajuan, lampiran_pengajuan, riwayat_pengajuan, reset_password, otp_email
    FROM anon, authenticated;

COMMIT;
