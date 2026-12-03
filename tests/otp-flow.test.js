// Uji kode OTP email (daftar & ganti email) pada server.js ASLI, dengan database TIRUAN di memori
// (tests/helpers/fake-supabase.js). Tidak menyentuh Supabase maupun mengirim email sungguhan.
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const { spawn } = require('child_process');
const { newOtp, hashOtp, looksLikeOtp } = require('../backend/otp');
const { buildOtpEmail } = require('../backend/mailer');

const ROOT = path.join(__dirname, '..');
const PORT = 20000 + Math.floor(Math.random() * 3000);
const DBPORT = PORT + 5000;
const B = `http://127.0.0.1:${PORT}`;
const PASS = 'PasswordBaru1';

let proc, out = '', ipSeq = 0, nikSeq = 0;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
// tiap skenario memakai IP sendiri supaya pembatas per IP tidak saling mengganggu
const newIp = () => `10.0.0.${++ipSeq}`;
const orang = (email) => ({ nik: `3172${String(++nikSeq).padStart(12, '0')}`, nama: 'Pendaftar Uji', email, noHp: '081234567890', password: PASS });
async function daftar(body, ip, base = B) {
    const res = await fetch(base + '/api/auth/register', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': ip }, body: JSON.stringify(body) });
    let json = null; try { json = await res.json(); } catch (_) { }
    return { s: res.status, j: json };
}
const fake = (p) => fetch(`http://127.0.0.1:${DBPORT}${p}`, { method: 'POST' });
const state = async () => (await fetch(`http://127.0.0.1:${DBPORT}/state`)).json();
// dalam mode uji, isi email dicetak di konsol server
const codes = () => [...out.matchAll(/Kode verifikasi: (\d{6})/g)].map(m => m[1]);
const lastCode = async () => { await sleep(100); return codes().pop(); };
const salah = (kode) => String((Number(kode) + 1) % 1000000).padStart(6, '0');
const adaAkun = async (email) => (await state()).akun.some(a => a.email === email);

async function start(port, dbport, env) {
    const p = spawn(process.execPath, ['--require', path.join(ROOT, 'tests', 'helpers', 'fake-supabase.js'), path.join(ROOT, 'backend', 'server.js')], {
        cwd: ROOT,
        env: {
            ...process.env, PORT: String(port), FAKE_DB_PORT: String(dbport), NODE_ENV: 'test', TRUST_PROXY: '1',
            JWT_SECRET: 'a'.repeat(64), SUPABASE_URL: 'https://fake.supabase.co', SUPABASE_SECRET_KEY: 'fake-key', SESSION_CACHE_MS: '0',
            // pastikan TIDAK ada email sungguhan terkirim walau .env berisi kunci penyedia
            TURNSTILE_SITE_KEY: '', TURNSTILE_SECRET_KEY: '', BREVO_API_KEY: '', RESEND_API_KEY: '', MAIL_FROM: '', PUBLIC_URL: '', ...env
        },
        stdio: ['ignore', 'pipe', 'pipe']
    });
    let log = '';
    p.stdout.on('data', d => { log += d; if (port === PORT) out += d; });
    p.stderr.on('data', d => { log += d; if (port === PORT) out += d; });
    for (let i = 0; i < 60; i++) { await sleep(250); try { if ((await fetch(`http://127.0.0.1:${port}/api/health`)).ok) return p; } catch (_) { } }
    p.kill();
    throw new Error('server uji tidak mau start:\n' + log);
}
test.before(async () => { proc = await start(PORT, DBPORT); });
test.after(() => { if (proc) proc.kill(); });

test('tanpa email: akun langsung dibuat, tidak ada kode yang dikirim', async () => {
    const before = codes().length;
    const r = await daftar(orang(''), newIp());
    assert.strictEqual(r.s, 201);
    assert.ok(r.j.token);
    await sleep(100);
    assert.strictEqual(codes().length, before);
});

test('dengan email: akun BARU dibuat setelah kode benar; kode sekali pakai', async () => {
    const ip = newIp(), p = orang('Baru@Contoh.Test');
    const minta = await daftar(p, ip);
    assert.strictEqual(minta.s, 202);
    assert.strictEqual(minta.j.otpRequired, true);
    assert.ok(!minta.j.token, 'belum boleh ada sesi');
    assert.strictEqual(await adaAkun('baru@contoh.test'), false, 'akun belum boleh dibuat');

    const kode = await lastCode();
    assert.ok(!JSON.stringify(minta.j).includes(kode), 'kode tidak boleh ikut di respons');
    const row = (await state()).otp.find(r => r.email === 'baru@contoh.test');
    assert.match(row.hash, /^[0-9a-f]{64}$/);

    const ok = await daftar({ ...p, otp: kode }, ip);
    assert.strictEqual(ok.s, 201);
    assert.ok(ok.j.token);
    assert.strictEqual(ok.j.user.email, 'baru@contoh.test');
    assert.ok((await state()).otp.filter(r => r.email === 'baru@contoh.test').every(r => r.dipakai));
});

test('kode salah ditolak; setelah 5 kali, kode yang benar pun tidak berlaku', async () => {
    const ip = newIp(), p = orang('salah@contoh.test');
    await daftar(p, ip);
    const kode = await lastCode();
    for (let i = 4; i >= 1; i--) {
        const r = await daftar({ ...p, otp: salah(kode) }, ip);
        assert.strictEqual(r.s, 400);
        assert.match(r.j.error, new RegExp(`Sisa ${i} kali`));
    }
    assert.match((await daftar({ ...p, otp: salah(kode) }, ip)).j.error, /terlalu sering salah/);
    assert.strictEqual((await daftar({ ...p, otp: kode }, ip)).s, 400);
    assert.strictEqual(await adaAkun(p.email), false);
});

test('menebak serentak tidak bisa melewati batas percobaan', async () => {
    const ip = newIp(), p = orang('serentak@contoh.test');
    await daftar(p, ip);
    const kode = await lastCode();
    await Promise.all(Array.from({ length: 12 }, () => daftar({ ...p, otp: salah(kode) }, ip)));
    const row = (await state()).otp.find(r => r.email === p.email);
    assert.ok(row.percobaan <= 5, 'percobaan tercatat ' + row.percobaan);
});

test('kode hanya berlaku untuk email yang dikirimi', async () => {
    const ip = newIp(), a = orang('pemilik@contoh.test');
    await daftar(a, ip);
    const kode = await lastCode();
    const r = await daftar({ ...orang('orang-lain@contoh.test'), otp: kode }, ip);
    assert.strictEqual(r.s, 400);
    assert.strictEqual(await adaAkun('orang-lain@contoh.test'), false);
});

test('format kode salah ditolak tanpa mengurangi jatah percobaan', async () => {
    const ip = newIp(), p = orang('format@contoh.test');
    await daftar(p, ip);
    for (const otp of ['123', 'abcdef', '1234567']) assert.strictEqual((await daftar({ ...p, otp }, ip)).s, 400);
    assert.strictEqual((await state()).otp.find(r => r.email === p.email).percobaan, 0);
});

test('kode kedaluwarsa ditolak', async () => {
    const ip = newIp(), p = orang('lewat@contoh.test');
    await daftar(p, ip);
    const kode = await lastCode();
    await fake('/otp-expire');
    const r = await daftar({ ...p, otp: kode }, ip);
    assert.strictEqual(r.s, 400);
    assert.match(r.j.error, /tidak berlaku/);
});

test('kirim ulang: jeda 60 detik, kode lama hangus, maksimal 5 kode per jam', async () => {
    const ip = newIp(), p = orang('ulang@contoh.test');
    await daftar(p, ip);
    const pertama = await lastCode();
    const jumlah = codes().length;

    const cepat = await daftar(p, ip);
    assert.strictEqual(cepat.s, 202, 'diarahkan memakai kode terakhir');
    await sleep(100);
    assert.strictEqual(codes().length, jumlah, 'tidak ada email baru selama jeda');

    await fake('/otp-age?detik=61');
    assert.strictEqual((await daftar(p, ip)).s, 202);
    const kedua = await lastCode();
    assert.strictEqual(codes().length, jumlah + 1);
    if (kedua !== pertama) assert.strictEqual((await daftar({ ...p, otp: pertama }, ip)).s, 400, 'kode lama hangus');

    for (let i = 3; i <= 5; i++) { await fake('/otp-age?detik=61'); await daftar(p, ip); }
    await sleep(100);
    assert.strictEqual(codes().length, jumlah + 4, 'total 5 kode');
    await fake('/otp-age?detik=61');
    const keenam = await daftar(p, newIp()); // ganti IP pun tidak menambah jatah email itu
    await sleep(100);
    assert.strictEqual(codes().length, jumlah + 4);
    assert.strictEqual(keenam.s, 202, 'kode ke-5 masih berlaku');
    await fake('/otp-expire');
    assert.strictEqual((await daftar(p, newIp())).s, 429);
});

test('isian yang pasti gagal tidak mengirim kode', async () => {
    const ip = newIp(), before = codes().length;
    assert.strictEqual((await daftar(orang('warga.a@contoh.test'), ip)).s, 400, 'email sudah terdaftar');
    assert.strictEqual((await daftar({ ...orang('x@contoh.test'), nik: '3171000000000001' }, ip)).s, 400, 'NIK sudah terdaftar');
    assert.strictEqual((await daftar({ ...orang('y@contoh.test'), password: 'pendek' }, ip)).s, 400);
    await sleep(100);
    assert.strictEqual(codes().length, before);
});

test('produksi tanpa penyedia email: daftar ber-email ditolak jelas, tanpa email tetap bisa', async () => {
    const port = PORT + 9000, p2 = await start(port, port + 5000, { NODE_ENV: 'production' });
    try {
        const base = `http://127.0.0.1:${port}`;
        const r = await daftar(orang('produksi@contoh.test'), newIp(), base);
        assert.strictEqual(r.s, 503);
        assert.match(r.j.error, /gagal dikirim/);
        const st = await (await fetch(`http://127.0.0.1:${port + 5000}/state`)).json();
        assert.strictEqual(st.otp.length, 0, 'kode yang gagal terkirim dibuang');
        const tok = await warga('', base);
        const ganti = await profil(tok, { email: 'produksi2@contoh.test' }, base);
        assert.strictEqual(ganti.s, 503);
        assert.match(ganti.j.error, /email lama/);
    } finally { p2.kill(); }
});

// ---- ganti email di Pengaturan ----
async function profil(token, body, base = B) {
    const res = await fetch(base + '/api/users/me', { method: 'PATCH', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, body: JSON.stringify(body) });
    let json = null; try { json = await res.json(); } catch (_) { }
    return { s: res.status, j: json };
}
const warga = async (email = '', base = B) => (await daftar(orang(email), newIp(), base)).j.token;
const saya = async (token) => (await (await fetch(B + '/api/auth/me', { headers: { Authorization: 'Bearer ' + token } })).json()).user;

test('ganti email: tidak ada yang tersimpan sebelum kode benar', async () => {
    const tok = await warga();
    const isian = { nama: 'Nama Sesudah', email: 'Ganti@Contoh.Test' };
    const minta = await profil(tok, isian);
    assert.strictEqual(minta.s, 202);
    assert.strictEqual(minta.j.otpRequired, true);
    const kode = await lastCode();
    assert.ok(!JSON.stringify(minta.j).includes(kode));
    assert.match(out, /Kode verifikasi email baru/);
    let u = await saya(tok);
    assert.strictEqual(u.email || '', '');
    assert.strictEqual(u.nama, 'Pendaftar Uji');

    assert.strictEqual((await profil(tok, { ...isian, otp: salah(kode) })).s, 400);
    assert.strictEqual((await saya(tok)).email || '', '');

    const ok = await profil(tok, { ...isian, otp: kode });
    assert.strictEqual(ok.s, 200);
    assert.strictEqual(ok.j.user.email, 'ganti@contoh.test');
    u = await saya(tok);
    assert.strictEqual(u.nama, 'Nama Sesudah');
});

test('ganti email: kode untuk satu alamat tidak berlaku untuk alamat lain', async () => {
    const tok = await warga();
    await profil(tok, { email: 'milik-sendiri@contoh.test' });
    const kode = await lastCode();
    const r = await profil(tok, { email: 'milik-orang@contoh.test', otp: kode });
    assert.strictEqual(r.s, 400);
    assert.strictEqual((await saya(tok)).email || '', '');
});

test('simpan profil tanpa mengganti email, atau mengosongkannya: tanpa kode', async () => {
    const tok = await warga();
    await profil(tok, { email: 'tetap@contoh.test' });
    assert.strictEqual((await profil(tok, { email: 'tetap@contoh.test', otp: await lastCode() })).s, 200);
    const before = codes().length;
    assert.strictEqual((await profil(tok, { nama: 'Nama Lain', email: 'TETAP@contoh.test' })).s, 200);
    assert.strictEqual((await profil(tok, { nama: 'Nama Lain Lagi' })).s, 200);
    const kosong = await profil(tok, { email: '' });
    assert.strictEqual(kosong.s, 200);
    assert.strictEqual(kosong.j.user.email || '', '');
    await sleep(100);
    assert.strictEqual(codes().length, before);
});

test('ganti email: alamat milik akun lain atau isian salah ditolak tanpa mengirim kode', async () => {
    const tok = await warga(), before = codes().length;
    assert.strictEqual((await profil(tok, { email: 'warga.a@contoh.test' })).s, 400);
    assert.strictEqual((await profil(tok, { email: 'bukan-email' })).s, 400);
    assert.strictEqual((await profil(tok, { email: 'valid@contoh.test', nama: 'x' })).s, 400);
    await sleep(100);
    assert.strictEqual(codes().length, before);
});

test('ganti email berlaku juga untuk akun petugas', async () => {
    const res = await fetch(B + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ identifier: '198001012005011001', password: 'PasswordLama1', role: 'admin' }) });
    const { token } = await res.json();
    assert.strictEqual((await profil(token, { email: 'petugas-baru@contoh.test' })).s, 202);
    assert.strictEqual((await saya(token)).email, 'petugas@contoh.test');
});

test('ganti email: satu akun paling banyak 10 permintaan kode per jam', async () => {
    const tok = await warga(), status = [];
    for (let i = 0; i < 11; i++) status.push((await profil(tok, { email: `sebar${i}@contoh.test` })).s);
    assert.deepStrictEqual(status, [...Array(10).fill(202), 429]);
    assert.strictEqual((await profil(tok, { nama: 'Masih Bisa Simpan' })).s, 200);
});

test('kode: 6 digit; hash bergantung pada email dan rahasia server', () => {
    for (let i = 0; i < 200; i++) assert.ok(looksLikeOtp(newOtp()));
    assert.ok(!looksLikeOtp('12345') && !looksLikeOtp(123456));
    const h = hashOtp('rahasia', 'a@x.test', '123456');
    assert.notStrictEqual(h, hashOtp('rahasia', 'b@x.test', '123456'));
    assert.notStrictEqual(h, hashOtp('lain', 'a@x.test', '123456'));
});

test('email kode: memuat kode dan masa berlaku, tanpa isian bebas pendaftar', () => {
    const m = buildOtpEmail({ nama: 'Klik http://jahat.test', kode: '012345', menit: 10 });
    assert.ok(m.text.includes('Kode verifikasi: 012345') && m.html.includes('012345') && m.text.includes('10 menit'));
    assert.ok(!m.text.includes('jahat') && !m.html.includes('jahat'));
});
