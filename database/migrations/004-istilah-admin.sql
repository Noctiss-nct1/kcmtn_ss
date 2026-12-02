-- ========================================================================================
-- MIGRASI 004: istilah "petugas" pada teks bawaan database diganti "admin"
--
-- Yang diubah (hanya TEKS, bukan struktur):
--   1. Fungsi buat_pengajuan & ubah_status_pengajuan: kalimat riwayat bawaan
--      ("Menunggu verifikasi admin kecamatan", "...diverifikasi oleh admin kecamatan.", "...ditolak oleh admin kecamatan.")
--   2. Riwayat lama yang memakai kalimat bawaan persis yang sama ikut diperbarui, supaya tampilan konsisten.
--   3. Jabatan akun admin yang tepat bernilai "Petugas Kecamatan" menjadi "Admin Kecamatan".
--
-- Nama tabel/kolom/peran (petugas, peran 'petugas') TIDAK diubah, jadi akun dan data lama tetap aman.
-- Catatan yang ditulis sendiri oleh admin tidak disentuh. Aman dijalankan berulang kali.
--
-- Cara pakai: Supabase Dashboard -> SQL Editor -> New query -> tempel isi file ini -> Run.
-- ========================================================================================

CREATE OR REPLACE FUNCTION buat_pengajuan(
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

CREATE OR REPLACE FUNCTION ubah_status_pengajuan(
    p_id TEXT, p_status TEXT, p_catatan TEXT, p_petugas_id UUID,
    p_nomor_surat TEXT, p_ditandatangani_oleh TEXT, p_kode_qr TEXT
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
               ditandatangani_oleh = p_ditandatangani_oleh, petugas_id = p_petugas_id, diubah_pada = NOW()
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

-- hak akses fungsi tetap (CREATE OR REPLACE mempertahankannya); ditegaskan ulang agar pasti
REVOKE ALL ON FUNCTION buat_pengajuan(TEXT, UUID, TEXT, TEXT, JSONB, JSONB, JSONB) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION ubah_status_pengajuan(TEXT, TEXT, TEXT, UUID, TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION buat_pengajuan(TEXT, UUID, TEXT, TEXT, JSONB, JSONB, JSONB) TO service_role;
GRANT EXECUTE ON FUNCTION ubah_status_pengajuan(TEXT, TEXT, TEXT, UUID, TEXT, TEXT, TEXT) TO service_role;

-- riwayat lama dengan kalimat bawaan persis
UPDATE riwayat_pengajuan SET catatan = 'Menunggu verifikasi admin kecamatan' WHERE catatan = 'Menunggu verifikasi petugas kecamatan';
UPDATE riwayat_pengajuan SET catatan = 'Berkas sedang diproses dan diverifikasi oleh admin kecamatan.' WHERE catatan = 'Berkas sedang diproses dan diverifikasi oleh petugas kecamatan.';
UPDATE riwayat_pengajuan SET catatan = 'Permohonan ditolak oleh admin kecamatan.' WHERE catatan = 'Permohonan ditolak oleh petugas kecamatan.';
UPDATE pengajuan SET catatan_petugas = 'Permohonan ditolak oleh admin kecamatan.' WHERE catatan_petugas = 'Permohonan ditolak oleh petugas kecamatan.';
UPDATE pengajuan SET catatan_petugas = 'Berkas sedang diproses dan diverifikasi oleh admin kecamatan.' WHERE catatan_petugas = 'Berkas sedang diproses dan diverifikasi oleh petugas kecamatan.';

-- jabatan akun admin
UPDATE petugas SET jabatan = 'Admin Kecamatan' WHERE jabatan = 'Petugas Kecamatan';
