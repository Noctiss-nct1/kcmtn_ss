// Katalog jenis surat di js/store.js disalin ke tabel jenis_surat oleh seed.js.
// Uji ini memastikan isinya muat di batas kolom pada database/schema.sql (kolom kepanjangan = seed gagal).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const sandbox = {
    localStorage: { getItem: () => null, setItem() { }, removeItem() { } },
    atob: s => Buffer.from(s, 'base64').toString('binary'),
    escape, console, Date
};
vm.createContext(sandbox);
const catalog = vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'frontend', 'js', 'core', 'store.js'), 'utf8') + '\n;DEFAULT_LETTER_TYPES;', sandbox);

test('katalog tidak kosong dan kode (id) unik', () => {
    assert.ok(Array.isArray(catalog) && catalog.length > 0);
    const ids = catalog.map(t => t.id);
    assert.strictEqual(new Set(ids).size, ids.length, 'ada kode jenis surat kembar');
});

test('setiap jenis surat muat di batas kolom tabel jenis_surat', () => {
    for (const t of catalog) {
        assert.ok(t.id && t.id.length <= 60, `kode "${t.id}" > 60 karakter`);
        assert.ok(t.title && t.title.length <= 150, `judul "${t.title}" > 150 karakter`);
        assert.ok(!t.category || t.category.length <= 60, `kategori "${t.category}" > 60`);
        assert.ok(!t.estTime || t.estTime.length <= 50, `estimasi "${t.estTime}" > 50`);
        assert.ok(!t.icon || t.icon.length <= 50, `ikon "${t.icon}" > 50`);
        assert.ok(!t.badgeColor || t.badgeColor.length <= 20, `warna "${t.badgeColor}" > 20`);
    }
});

test('persyaratan & isian form berupa array (kolom JSONB)', () => {
    for (const t of catalog) {
        assert.ok(Array.isArray(t.requirements) && t.requirements.length > 0, `${t.id}: persyaratan kosong`);
        assert.ok(Array.isArray(t.fields), `${t.id}: fields bukan array`);
        t.fields.forEach(f => assert.ok(f.name && f.label, `${t.id}: isian tanpa name/label`));
    }
});

test('skema: panjang kolom yang dibatasi test ini memang sama dengan schema.sql', () => {
    const sql = fs.readFileSync(path.join(__dirname, '..', 'database', 'schema.sql'), 'utf8');
    const block = sql.slice(sql.indexOf('CREATE TABLE jenis_surat'), sql.indexOf('CREATE TABLE pengajuan'));
    for (const re of [/kode\s+VARCHAR\(60\)/, /judul\s+VARCHAR\(150\)/, /kategori\s+VARCHAR\(60\)/, /estimasi_waktu\s+VARCHAR\(50\)/, /ikon\s+VARCHAR\(50\)/, /warna\s+VARCHAR\(20\)/]) {
        assert.ok(re.test(block), 'kolom berubah di schema.sql, perbarui uji ini: ' + re);
    }
});
