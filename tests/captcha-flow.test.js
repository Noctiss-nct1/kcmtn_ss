// Uji captcha pada server.js ASLI dengan database TIRUAN dan Turnstile TIRUAN. Tidak ada permintaan ke internet.
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const { spawn } = require('child_process');

const ROOT = path.join(__dirname, '..');
const PORT = 10000 + Math.floor(Math.random() * 2000);
const DBPORT = PORT + 5000;
const PASS = 'PasswordLama1';
const NIK_A = '3171000000000001';

let proc, off, out = '', seq = 0, ipSeq = 0;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const token = () => `ok-${++seq}`;
const newIp = () => `10.1.0.${++ipSeq}`;
const orang = (email = '') => ({ nik: `3174${String(++seq).padStart(12, '0')}`, nama: 'Pendaftar Uji', email, noHp: '081234567890', password: 'PasswordBaru1' });
async function post(p, body, ip = newIp(), port = PORT) {
    const res = await fetch(`http://127.0.0.1:${port}/api${p}`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': ip }, body: JSON.stringify(body) });
    let json = null; try { json = await res.json(); } catch (_) { }
    return { s: res.status, j: json };
}
const login = (identifier, password, ip, captchaToken) => post('/auth/login', { identifier, password, role: 'citizen', captchaToken }, ip);
const codes = () => [...out.matchAll(/Kode verifikasi: (\d{6})/g)].map(m => m[1]);

async function start(port, env) {
    const p = spawn(process.execPath, ['--require', path.join(ROOT, 'tests', 'helpers', 'fake-supabase.js'), '--require', path.join(ROOT, 'tests', 'helpers', 'fake-turnstile.js'), path.join(ROOT, 'backend', 'server.js')], {
        cwd: ROOT,
        env: {
            ...process.env, PORT: String(port), FAKE_DB_PORT: String(port + 5000), NODE_ENV: 'test', TRUST_PROXY: '1',
            JWT_SECRET: 'a'.repeat(64), SUPABASE_URL: 'https://fake.supabase.co', SUPABASE_SECRET_KEY: 'fake-key', SESSION_CACHE_MS: '0',
            BREVO_API_KEY: '', RESEND_API_KEY: '', MAIL_FROM: '', PUBLIC_URL: '', ...env
        },
        stdio: ['ignore', 'pipe', 'pipe']
    });
    p.stdout.on('data', d => { out += d; });
    p.stderr.on('data', d => { out += d; });
    for (let i = 0; i < 60; i++) { await sleep(250); try { if ((await fetch(`http://127.0.0.1:${port}/api/health`)).ok) return p; } catch (_) { } }
    p.kill();
    throw new Error('server uji tidak mau start:\n' + out);
}
test.before(async () => { proc = await start(PORT, { TURNSTILE_SITE_KEY: 'kunci-situs-uji', TURNSTILE_SECRET_KEY: 'rahasia-uji' }); });
test.after(() => { if (proc) proc.kill(); if (off) off.kill(); });

test('aktif: kunci situs & izin CSP dikirim; kunci rahasia tidak pernah', async () => {
    const res = await fetch(`http://127.0.0.1:${PORT}/api/public-config`);
    const text = await res.text();
    assert.strictEqual(JSON.parse(text).turnstileSiteKey, 'kunci-situs-uji');
    assert.ok(!text.includes('rahasia-uji'));
    const csp = res.headers.get('content-security-policy');
    assert.match(csp, /script-src [^;]*challenges\.cloudflare\.com/);
    assert.match(csp, /frame-src https:\/\/challenges\.cloudflare\.com/);
});

test('daftar tanpa captcha ditolak; token hanya bisa dipakai sekali', async () => {
    const p = orang();
    for (const captchaToken of [undefined, '', 'asal', 12345]) {
        const r = await post('/auth/register', { ...p, captchaToken });
        assert.strictEqual(r.s, 400);
        assert.strictEqual(r.j.captchaRequired, true);
    }
    const t = token();
    assert.strictEqual((await post('/auth/register', { ...p, captchaToken: t })).s, 201);
    assert.strictEqual((await post('/auth/register', { ...orang(), captchaToken: t })).s, 400);
});

test('tanpa captcha, bot tidak bisa mengecek NIK/email mana yang terdaftar', async () => {
    const terdaftar = await post('/auth/register', { ...orang(), nik: NIK_A });
    const baru = await post('/auth/register', orang());
    assert.deepStrictEqual(terdaftar, baru);
    // lewat langkah kode pun tidak: kode diperiksa lebih dulu
    const lewatKode = await post('/auth/register', { ...orang('intip@contoh.test'), nik: NIK_A, otp: '000000' });
    assert.ok(!/NIK/.test(lewatKode.j.error), lewatKode.j.error);
});

test('kode OTP: kirim dan kirim ulang butuh captcha, memasukkan kode tidak', async () => {
    const p = orang('captcha@contoh.test'), ip = newIp(), before = codes().length;
    assert.strictEqual((await post('/auth/register', p, ip)).s, 400);
    await sleep(100);
    assert.strictEqual(codes().length, before, 'tidak ada email tanpa captcha');
    assert.strictEqual((await post('/auth/register', { ...p, captchaToken: token() }, ip)).s, 202);
    await sleep(100);
    const ok = await post('/auth/register', { ...p, otp: codes().pop() }, ip);
    assert.strictEqual(ok.s, 201);
});

test('isian email kosong berisi spasi + otp tidak bisa dipakai untuk melewati captcha', async () => {
    const r = await post('/auth/register', { ...orang('   '), otp: '123456' });
    assert.strictEqual(r.s, 400);
    assert.strictEqual(r.j.captchaRequired, true);
});

test('lupa password butuh captcha; percobaan tanpa captcha tidak menghabiskan jatah akun korban', async () => {
    for (let i = 0; i < 5; i++) assert.strictEqual((await post('/auth/forgot', { identifier: NIK_A })).s, 400);
    assert.strictEqual((await post('/auth/forgot', { identifier: NIK_A, captchaToken: token() })).s, 200);
});

test('login: captcha baru diminta setelah 3 kali gagal untuk identitas itu, walau ganti IP', async () => {
    const nik = '3171000000000002';
    assert.strictEqual((await login(nik, PASS, newIp())).s, 200, 'login normal tanpa captcha');
    for (let i = 1; i <= 3; i++) {
        const r = await login(nik, 'salah-salah', newIp());
        assert.strictEqual(r.s, 401);
        assert.strictEqual(r.j.captchaRequired, i === 3);
    }
    const tanpa = await login(nik, PASS, newIp());
    assert.strictEqual(tanpa.s, 400, 'password benar pun harus lewat captcha dulu');
    assert.strictEqual(tanpa.j.captchaRequired, true);
    assert.strictEqual((await login(nik, PASS, newIp(), token())).s, 200);
    assert.strictEqual((await login(nik, PASS, newIp())).s, 200, 'setelah berhasil, hitungan identitas dibersihkan');
});

test('login: satu IP yang mencoba banyak identitas juga diminta captcha', async () => {
    const ip = newIp();
    for (let i = 0; i < 5; i++) assert.strictEqual((await login(`317500000000000${i}`, 'salah-salah', ip)).s, 401);
    assert.strictEqual((await login('3175000000000009', 'salah-salah', ip)).j.captchaRequired, true);
    assert.strictEqual((await login(NIK_A, PASS, newIp())).s, 200, 'IP lain tidak terdampak');
});

test('login: tebakan serentak tidak lolos tanpa captcha', async () => {
    const hasil = await Promise.all(Array.from({ length: 12 }, () => login('3175000000000077', 'salah-salah', newIp())));
    assert.strictEqual(hasil.filter(r => r.s === 401).length, 3);
});

test('Cloudflare tidak bisa dihubungi: ditolak dengan pesan jelas', async () => {
    const r = await post('/auth/register', { ...orang(), captchaToken: 'down' });
    assert.strictEqual(r.s, 503);
    assert.match(r.j.error, /Pemeriksaan keamanan/);
});

test('kunci kosong / hanya satu: captcha tidak aktif dan CSP tetap ketat', async () => {
    const port = PORT + 2500;
    off = await start(port, { TURNSTILE_SITE_KEY: 'kunci-situs-uji', TURNSTILE_SECRET_KEY: '' });
    const res = await fetch(`http://127.0.0.1:${port}/api/public-config`);
    assert.strictEqual((await res.json()).turnstileSiteKey, '');
    const csp = res.headers.get('content-security-policy');
    assert.ok(!csp.includes('challenges.cloudflare.com'));
    assert.match(csp, /frame-src 'none'/);
    assert.strictEqual((await post('/auth/register', orang(), newIp(), port)).s, 201);
});
