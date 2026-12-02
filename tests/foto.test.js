// Validasi foto profil (server) + penilai kekuatan password (frontend), keduanya fungsi murni.
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const { parseFoto, MAX_FOTO_BYTES } = require('../backend/foto');
const Kekuatan = require(path.join(__dirname, '..', 'frontend', 'js', 'core', 'kekuatan.js'));

const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(200, 1)]);
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(200, 2)]);
const WEBP = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBP'), Buffer.alloc(100, 3)]);
const url = (mime, buf) => `data:${mime};base64,${buf.toString('base64')}`;

test('foto: JPEG/PNG/WebP asli diterima, tipe disimpan sesuai isi sebenarnya', () => {
    assert.strictEqual(parseFoto(url('image/jpeg', JPEG)).ok, true);
    assert.strictEqual(parseFoto(url('image/png', PNG)).ok, true);
    assert.strictEqual(parseFoto(url('image/webp', WEBP)).ok, true);
    const r = parseFoto(url('image/jpeg', PNG)); // label bohong: isinya PNG
    assert.strictEqual(r.ok, true);
    assert.ok(r.dataUrl.startsWith('data:image/png;base64,'), 'tipe harus mengikuti isi, bukan label');
});

test('foto: SVG, HTML, label palsu, bukan data-URI, dan ukuran berlebih ditolak', () => {
    assert.strictEqual(parseFoto(url('image/svg+xml', Buffer.from('<svg onload=alert(1)/>'))).ok, false);
    assert.strictEqual(parseFoto(url('image/jpeg', Buffer.from('<html><script>alert(1)</script>'))).ok, false, 'isi bukan gambar walau berlabel jpeg');
    assert.strictEqual(parseFoto('https://contoh.test/a.jpg').ok, false);
    assert.strictEqual(parseFoto('data:image/jpeg;base64,@@@').ok, false);
    assert.strictEqual(parseFoto('data:image/jpeg;base64,' + Buffer.from([0xff, 0xd8, 0xff]).toString('base64') + '"><script>').ok, false);
    assert.strictEqual(parseFoto('').ok, false);
    assert.strictEqual(parseFoto(null).ok, false);
    assert.strictEqual(parseFoto(123).ok, false);
    const big = Buffer.concat([JPEG, Buffer.alloc(MAX_FOTO_BYTES, 4)]);
    assert.strictEqual(parseFoto(url('image/jpeg', big)).ok, false);
});

test('kekuatan password: Kurang aman / Aman / Sangat aman', () => {
    const lv = Kekuatan.nilai;
    assert.strictEqual(lv(''), 0);
    for (const p of ['abc', 'abcdefgh', 'ABCDEFGH', '12345678', 'aaaaaaaa', 'password123', 'Password123'.toLowerCase(), 'abcd1234', '!!!!!!!!'])
        assert.strictEqual(lv(p), 1, `harus Kurang aman: ${p}`);
    for (const p of ['Kopi2026x', 'kopi-2026', 'Rumah1234', 'KopiManis2026', 'Kopi!2026'])
        assert.strictEqual(lv(p), 2, `harus Aman: ${p}`);
    for (const p of ['KopiManis#2026', 'Sanga-sanga@Kutai2026'])
        assert.strictEqual(lv(p), 3, `harus Sangat aman: ${p}`);
});
