// Validasi foto profil yang dikirim browser sebagai data-URI (gambar sudah diperkecil di browser).
// Server TIDAK percaya pada label tipe: isi berkas diperiksa lewat "magic bytes" dan ukurannya dibatasi.

const MAX_FOTO_BYTES = 150 * 1024; // gambar 256x256 hasil kompres biasanya 10-40 KB

function sniff(buf) {
    if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
    if (buf.length > 8 && buf.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
    if (buf.length > 12 && buf.slice(0, 4).toString('latin1') === 'RIFF' && buf.slice(8, 12).toString('latin1') === 'WEBP') return 'image/webp';
    return null;
}

// -> { ok: true, dataUrl, mime, bytes } atau { ok: false, error }
function parseFoto(value) {
    if (typeof value !== 'string' || value.length === 0) return { ok: false, error: 'Foto tidak ditemukan.' };
    // batas kasar sebelum diproses: base64 berukuran ~4/3 dari isi
    if (value.length > Math.ceil(MAX_FOTO_BYTES * 4 / 3) + 100) return { ok: false, error: 'Ukuran foto terlalu besar.' };
    const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
    if (!m) return { ok: false, error: 'Format foto harus JPG, PNG, atau WebP.' };
    const buf = Buffer.from(m[2], 'base64');
    if (buf.length > MAX_FOTO_BYTES) return { ok: false, error: 'Ukuran foto terlalu besar.' };
    const real = sniff(buf);
    if (!real) return { ok: false, error: 'Berkas bukan gambar yang valid.' };
    // simpan dengan tipe yang sebenarnya, bukan yang diklaim pengirim
    return { ok: true, dataUrl: `data:${real};base64,${m[2]}`, mime: real, bytes: buf.length };
}

module.exports = { parseFoto, MAX_FOTO_BYTES };
