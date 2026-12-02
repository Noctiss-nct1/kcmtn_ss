/**
 * E-SURAT - PEMBERSIH BERKAS YATIM (orphan uploads)
 *
 * Berkas diunggah saat pemohon mengisi formulir (langkah 2). Jika pengajuan tidak jadi dikirim,
 * berkas tertinggal di storage. Skrip ini menghapus berkas yang:
 *   1. TIDAK dirujuk oleh pengajuan mana pun (lampiran_pengajuan.path_storage), DAN
 *   2. sudah lebih tua dari 24 jam (waktu unggah dibaca dari nama berkas yang dibuat server).
 *
 * Pengaman: jika daftar pengajuan gagal dibaca (mis. skema belum dimigrasi), proses DIBATALKAN
 * dan tidak ada berkas yang dihapus.
 *
 * Pakai manual:   npm run cleanup:uploads            -> hanya menampilkan (dry-run)
 *                 npm run cleanup:uploads -- --apply -> benar-benar menghapus
 * Server menjalankannya otomatis (apply) 2 menit setelah start lalu tiap 6 jam.
 */

const MIN_AGE_MS = 24 * 60 * 60 * 1000;

// Nama berkas dibuat server: <userId>/<epochMillis 13 digit>-<16 hex>.<ext>
function uploadedAtFromPath(p) {
    const m = /\/(\d{13})-[0-9a-f]{16}\.[a-z]+$/.exec(p);
    return m ? Number(m[1]) : null;
}

// Fungsi murni (mudah diuji): berkas yang aman dihapus.
function findOrphans(paths, referenced, now, minAgeMs = MIN_AGE_MS) {
    return paths.filter(p => {
        const t = uploadedAtFromPath(p);
        return t !== null && now - t > minAgeMs && !referenced.has(p);
    });
}

async function listAllFiles(supabase, bucket) {
    const store = supabase.storage.from(bucket);
    const out = [];
    for (let offset = 0; ; offset += 100) {
        const { data: top, error } = await store.list('', { limit: 100, offset });
        if (error) throw error;
        for (const entry of top) {
            if (entry.id !== null) continue; // bukan folder
            for (let o2 = 0; ; o2 += 100) {
                const { data: files, error: e2 } = await store.list(entry.name, { limit: 100, offset: o2 });
                if (e2) throw e2;
                files.forEach(f => { if (f.id) out.push(`${entry.name}/${f.name}`); });
                if (files.length < 100) break;
            }
        }
        if (top.length < 100) break;
    }
    return out;
}

async function getReferencedPaths(supabase) {
    const set = new Set();
    for (let from = 0; ; from += 1000) {
        const { data, error } = await supabase.from('lampiran_pengajuan').select('path_storage').range(from, from + 999);
        if (error) throw error; // -> batalkan semuanya
        data.forEach(l => { if (l && l.path_storage) set.add(l.path_storage); });
        if (data.length < 1000) break;
    }
    return set;
}

async function cleanupOrphanUploads(supabase, { bucket = 'dokumen', apply = false, minAgeMs = MIN_AGE_MS, now = Date.now() } = {}) {
    const referenced = await getReferencedPaths(supabase); // dibaca DULU; gagal = tidak ada yang dihapus
    const files = await listAllFiles(supabase, bucket);
    const orphans = findOrphans(files, referenced, now, minAgeMs);

    let deleted = 0;
    if (apply) {
        for (let i = 0; i < orphans.length; i += 100) {
            const batch = orphans.slice(i, i + 100);
            const { error } = await supabase.storage.from(bucket).remove(batch);
            if (error) throw error;
            deleted += batch.length;
        }
    }
    return { total: files.length, referenced: referenced.size, orphans, deleted };
}

module.exports = { cleanupOrphanUploads, findOrphans, uploadedAtFromPath, MIN_AGE_MS };

// ---- CLI ----
if (require.main === module) {
    require('dotenv').config({ path: require('path').join(__dirname, '..', '..', '.env') });
    const { createClient } = require('@supabase/supabase-js');
    const apply = process.argv.includes('--apply');
    const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
    cleanupOrphanUploads(supabase, { bucket: process.env.STORAGE_BUCKET || 'dokumen', apply })
        .then(r => {
            console.log(`Berkas di storage: ${r.total} | dirujuk pengajuan: ${r.referenced} | yatim (>24 jam): ${r.orphans.length}`);
            r.orphans.forEach(p => console.log('  -', p));
            console.log(apply ? `Dihapus: ${r.deleted}` : 'Dry-run: tidak ada yang dihapus. Tambahkan --apply untuk menghapus.');
        })
        .catch(err => { console.error('DIBATALKAN (tidak ada berkas yang dihapus):', err.message); process.exitCode = 1; });
}
