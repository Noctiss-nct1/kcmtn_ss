// Uji masa sesi "Ingat saya" dan perpanjangannya pada server.js ASLI, dengan database TIRUAN di memori.
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const { spawn } = require('child_process');

const ROOT = path.join(__dirname, '..');
const PORT = 42000 + Math.floor(Math.random() * 3000);
const DBPORT = PORT + 4000;
const B = `http://127.0.0.1:${PORT}`;
const PASS = 'PasswordLama1';
const NIK_A = '3171000000000001';
const NIK_B = '3171000000000002';
const NIP = '198001012005011001';
const JAM = 3600, HARI = 24 * JAM;

let proc, out = '';
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
async function api(method, p, { token, body } = {}) {
    const res = await fetch(B + '/api' + p, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) }, body: body ? JSON.stringify(body) : undefined });
    let json = null; try { json = await res.json(); } catch (_) { }
    return { s: res.status, j: json };
}
const login = async (identifier, role, remember) => (await api('POST', '/auth/login', { body: { identifier, password: PASS, role, remember } })).j.token;
const isi = (token) => JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString());
const umur = (token) => isi(token).exp - isi(token).iat;

test.before(async () => {
    proc = spawn(process.execPath, ['--require', path.join(ROOT, 'tests', 'helpers', 'fake-supabase.js'), path.join(ROOT, 'backend', 'server.js')], {
        cwd: ROOT,
        env: {
            ...process.env, PORT: String(PORT), FAKE_DB_PORT: String(DBPORT), NODE_ENV: 'test',
            JWT_SECRET: 'b'.repeat(64), SUPABASE_URL: 'https://fake.supabase.co', SUPABASE_SECRET_KEY: 'fake-key',
            // cache sengaja LAMA: perpanjangan sesi harus tetap menolak sesi yang baru dicabut
            SESSION_CACHE_MS: '600000', TURNSTILE_SITE_KEY: '', TURNSTILE_SECRET_KEY: '', BREVO_API_KEY: '', RESEND_API_KEY: '', MAIL_FROM: '', PUBLIC_URL: ''
        },
        stdio: ['ignore', 'pipe', 'pipe']
    });
    proc.stdout.on('data', d => { out += d; });
    proc.stderr.on('data', d => { out += d; });
    for (let i = 0; i < 60; i++) { await sleep(250); try { if ((await fetch(B + '/api/health')).ok) return; } catch (_) { } }
    throw new Error('server uji tidak mau start:\n' + out);
});
test.after(() => { if (proc) proc.kill(); });

test('masa sesi: tanpa "Ingat saya" 8 jam; dengan "Ingat saya" 30 hari (warga) dan 7 hari (admin)', async () => {
    assert.strictEqual(umur(await login(NIK_A, 'citizen', false)), 8 * JAM);
    assert.strictEqual(umur(await login(NIK_A, 'citizen', undefined)), 8 * JAM);
    assert.strictEqual(umur(await login(NIK_A, 'citizen', true)), 30 * HARI);
    assert.strictEqual(umur(await login(NIP, 'admin', true)), 7 * HARI);
    assert.strictEqual(umur(await login(NIP, 'admin', false)), 8 * JAM);
});

test('perpanjangan: hanya sesi "Ingat saya" yang mendapat token baru', async () => {
    const biasa = await login(NIK_A, 'citizen', false);
    const r1 = await api('POST', '/auth/refresh', { token: biasa });
    assert.strictEqual(r1.s, 200);
    assert.strictEqual(r1.j.token, undefined);

    const ingat = await login(NIK_A, 'citizen', true);
    await sleep(1100);
    const r2 = await api('POST', '/auth/refresh', { token: ingat });
    assert.strictEqual(r2.s, 200);
    assert.ok(isi(r2.j.token).exp > isi(ingat).exp, 'masa berlaku bergeser maju');
    assert.strictEqual(umur(r2.j.token), 30 * HARI);
    assert.strictEqual(isi(r2.j.token).sub, isi(ingat).sub);
    assert.strictEqual((await api('GET', '/auth/me', { token: r2.j.token })).s, 200);

    assert.strictEqual((await api('POST', '/auth/refresh')).s, 401, 'tanpa token ditolak');
});

test('ganti password: perangkat ini tetap "Ingat saya", perangkat lain tidak bisa memperpanjang', async () => {
    const hp = await login(NIK_B, 'citizen', true);
    const lain = await login(NIK_B, 'citizen', true);
    await sleep(1100);
    const ganti = await api('PATCH', '/auth/password', { token: hp, body: { oldPassword: PASS, newPassword: 'PasswordBaru2' } });
    assert.strictEqual(ganti.s, 200);
    assert.strictEqual(umur(ganti.j.token), 30 * HARI);
    assert.strictEqual((await api('POST', '/auth/refresh', { token: lain })).s, 401);
});

test('keluar dari semua perangkat: semua sesi akun itu dicabut, akun lain tidak ikut', async () => {
    const admin = await login(NIP, 'admin', true);
    const ini = await login(NIK_A, 'citizen', true);
    const lain = await login(NIK_A, 'citizen', false);
    assert.strictEqual((await api('GET', '/auth/me', { token: lain })).s, 200);
    assert.strictEqual((await api('POST', '/auth/logout-all')).s, 401, 'tanpa login ditolak');

    // sengaja tanpa jeda: token yang terbit pada detik yang sama pun harus tercabut
    assert.strictEqual((await api('POST', '/auth/logout-all', { token: ini })).s, 200);
    for (const token of [ini, lain]) {
        assert.strictEqual((await api('GET', '/auth/me', { token })).s, 401);
        assert.strictEqual((await api('POST', '/auth/refresh', { token })).s, 401);
    }
    assert.strictEqual((await api('GET', '/auth/me', { token: admin })).s, 200, 'akun lain tetap masuk');

    await sleep(1100);
    const baru = await login(NIK_A, 'citizen', true);
    assert.strictEqual((await api('GET', '/auth/me', { token: baru })).s, 200, 'login ulang langsung bisa');
});

// harus paling akhir: akun A diblokir
test('akun diblokir tidak bisa memperpanjang sesi, walau status lama masih tersimpan di cache', async () => {
    const ingat = await login(NIK_A, 'citizen', true);
    assert.strictEqual((await api('GET', '/auth/me', { token: ingat })).s, 200); // mengisi cache "aktif"
    await fetch(`http://127.0.0.1:${DBPORT}/deactivate?nik=${NIK_A}`, { method: 'POST' });
    const r = await api('POST', '/auth/refresh', { token: ingat });
    assert.strictEqual(r.s, 401);
    assert.strictEqual(r.j.token, undefined);
});
