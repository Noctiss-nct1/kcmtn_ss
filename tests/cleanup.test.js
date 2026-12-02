// Uji logika pembersih berkas yatim dengan Supabase tiruan (tidak menyentuh database/storage asli).
// Jalankan: node --test tests/
const test = require('node:test');
const assert = require('node:assert');
const { findOrphans, uploadedAtFromPath, cleanupOrphanUploads } = require('../backend/scripts/cleanup-uploads');

const DAY = 24 * 60 * 60 * 1000;
const NOW = 1_800_000_000_000;
const U = '11111111-1111-1111-1111-111111111111';
const path = (ageMs, tag = 'aaaaaaaaaaaaaaaa', ext = 'png') => `${U}/${NOW - ageMs}-${tag}.${ext}`;

test('uploadedAtFromPath membaca waktu dari nama berkas, menolak nama asing', () => {
    assert.strictEqual(uploadedAtFromPath(path(0)), NOW);
    assert.strictEqual(uploadedAtFromPath(`${U}/ktp.png`), null);
    assert.strictEqual(uploadedAtFromPath(`${U}/123-abc.png`), null);
});

test('findOrphans: hanya yang TAK dirujuk DAN lebih tua dari 24 jam', () => {
    const oldRef = path(3 * DAY, 'bbbbbbbbbbbbbbbb');          // lama, dirujuk  -> aman
    const oldOrphan = path(3 * DAY, 'cccccccccccccccc');         // lama, yatim    -> hapus
    const newOrphan = path(2 * 60 * 60 * 1000, 'dddddddddddddddd'); // baru (2 jam)   -> jangan (mungkin pemohon masih mengisi form)
    const foreign = `${U}/manual-upload.pdf`;                    // bukan buatan server -> jangan disentuh
    const res = findOrphans([oldRef, oldOrphan, newOrphan, foreign], new Set([oldRef]), NOW);
    assert.deepStrictEqual(res, [oldOrphan]);
});

function fakeSupabase({ files, apps, appsError = null }) {
    const removed = [];
    const byFolder = {};
    files.forEach(p => { const [d, f] = p.split('/'); (byFolder[d] = byFolder[d] || []).push(f); });
    return {
        removed,
        from: () => ({ select: () => ({ range: async () => (appsError ? { data: null, error: appsError } : { data: apps, error: null }) }) }),
        storage: {
            from: () => ({
                list: async (prefix, { offset }) => {
                    if (offset > 0) return { data: [], error: null };
                    if (prefix === '') return { data: Object.keys(byFolder).map(name => ({ name, id: null })), error: null };
                    return { data: (byFolder[prefix] || []).map(name => ({ name, id: 'x-' + name })), error: null };
                },
                remove: async (paths) => { removed.push(...paths); return { error: null }; }
            })
        }
    };
}

test('cleanup: dry-run tidak menghapus apa pun; apply hanya menghapus yatim', async () => {
    const kept = path(5 * DAY, 'eeeeeeeeeeeeeeee');
    const orphan = path(5 * DAY, 'ffffffffffffffff');
    const fresh = path(1000, '0123456789abcdef');
    const sb = fakeSupabase({ files: [kept, orphan, fresh], apps: [{ path_storage: kept }] });

    const dry = await cleanupOrphanUploads(sb, { now: NOW });
    assert.deepStrictEqual(dry.orphans, [orphan]);
    assert.strictEqual(sb.removed.length, 0, 'dry-run tidak boleh menghapus');

    const real = await cleanupOrphanUploads(sb, { now: NOW, apply: true });
    assert.strictEqual(real.deleted, 1);
    assert.deepStrictEqual(sb.removed, [orphan]);
});

test('cleanup: jika daftar pengajuan gagal dibaca -> DIBATALKAN, tidak ada yang dihapus', async () => {
    const sb = fakeSupabase({ files: [path(9 * DAY, 'aaaaaaaaaaaaaaaa')], apps: null, appsError: new Error('relation "lampiran_pengajuan" does not exist') });
    await assert.rejects(() => cleanupOrphanUploads(sb, { now: NOW, apply: true }), /lampiran_pengajuan/);
    assert.strictEqual(sb.removed.length, 0);
});
