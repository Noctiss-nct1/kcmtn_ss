-- ========================================================================================
-- MIGRASI 006: surat hanya ditandatangani Camat
--
-- Yang diubah:
--   1. Kolom baru pengajuan.nip_penandatangan (NIP pejabat saat surat terbit).
--   2. Fungsi ubah_status_pengajuan menerima NIP tersebut.
--   3. Surat yang SUDAH terbit (tercatat atas nama akun admin) diganti ke nama dan NIP Camat.
--      Nomor surat, kode QR, dan tanggal terbit tidak berubah.
--
-- Aman dijalankan berulang kali.
-- Cara pakai: Supabase Dashboard -> SQL Editor -> New query -> tempel isi file ini -> Run.
-- ========================================================================================

BEGIN;

ALTER TABLE pengajuan ADD COLUMN IF NOT EXISTS nip_penandatangan VARCHAR(30);

-- versi lama (7 parameter) dibuang agar tidak ada dua fungsi bernama sama
DROP FUNCTION IF EXISTS ubah_status_pengajuan(TEXT, TEXT, TEXT, UUID, TEXT, TEXT, TEXT);

CREATE OR REPLACE FUNCTION ubah_status_pengajuan(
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

REVOKE ALL ON FUNCTION ubah_status_pengajuan(TEXT, TEXT, TEXT, UUID, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION ubah_status_pengajuan(TEXT, TEXT, TEXT, UUID, TEXT, TEXT, TEXT, TEXT) TO service_role;

-- surat lama: hanya yang belum punya NIP, supaya menjalankan ulang tidak menimpa surat yang terbit sesudahnya.
-- diubah_pada sengaja tidak disentuh (dipakai sebagai tanggal pada arsip).
UPDATE pengajuan
   SET ditandatangani_oleh = 'Sudarmadi, S.I.P.', nip_penandatangan = '19690403 199003 1 006'
 WHERE status = 'approved' AND nip_penandatangan IS NULL;

COMMIT;

-- minta API Supabase membaca ulang struktur database
NOTIFY pgrst, 'reload schema';
