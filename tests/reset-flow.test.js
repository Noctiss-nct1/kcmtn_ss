// Uji alur lupa/reset password + pencabutan sesi pada server.js ASLI, dengan database TIRUAN di memori
// (tests/helpers/fake-supabase.js). Tidak menyentuh Supabase maupun mengirim email sungguhan.
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const { spawn } = require('child_process');

const ROOT = path.join(__dirname, '..');
const PORT = 52000 + Math.floor(Math.random() * 3000);
const DBPORT = PORT + 5000;
const B = `http://127.0.0.1:${PORT}`;
const OLD_PASS = 'PasswordLama1';
const NIK_A = '3171000000000001';   // warga ber-email
const NIK_B = '3171000000000002';   // warga tanpa email

let proc, out = '';
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
async function api(method, p, { token, body } = {}) {
    const res = await fetch(B + '/api' + p, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) }, body: body ? JSON.stringify(body) : undefined });
    let json = null; try { json = await res.json(); } catch (_) { }
    return { s: res.status, j: json };
}
const fake = (p) => fetch(`http://127.0.0.1:${DBPORT}${p}`, { method: 'POST' });
const state = async () => (await fetch(`http://127.0.0.1:${DBPORT}/state`)).json();
const login = (nik, pass) => api('POST', '/auth/login', { body: { identifier: nik, password: pass, role: 'citizen' } });
// ambil token reset terbaru yang "dikirim" (dalam mode uji, isi email dicetak di konsol server)
const linksSent = () => [...out.matchAll(/#reset-password\?token=([A-Za-z0-9_-]{43})/g)].map(m => m[1]);

test.before(async () => {
    proc = spawn(process.execPath, ['--require', path.join(ROOT, 'tests', 'helpers', 'fake-supabase.js'), path.join(ROOT, 'backend', 'server.js')], {
        cwd: ROOT,
        env: {
            ...process.env, PORT: String(PORT), FAKE_DB_PORT: String(DBPORT), NODE_ENV: 'test',
            JWT_SECRET: 'a'.repeat(64), SUPABASE_URL: 'https://fake.supabase.co', SUPABASE_SECRET_KEY: 'fake-key', SESSION_CACHE_MS: '0',
            // pastikan TIDAK ada email sungguhan terkirim walau .env berisi kunci penyedia
            TURNSTILE_SITE_KEY: '', TURNSTILE_SECRET_KEY: '', BREVO_API_KEY: '', RESEND_API_KEY: '', MAIL_FROM: '', PUBLIC_URL: ''
        },
        stdio: ['ignore', 'pipe', 'pipe']
    });
    proc.stdout.on('data', d => { out += d; });
    proc.stderr.on('data', d => { out += d; });
    for (let i = 0; i < 60; i++) { await sleep(250); try { if ((await fetch(B + '/api/health')).ok) return; } catch (_) { } }
    throw new Error('server uji tidak mau start:\n' + out);
});
test.after(() => { if (proc) proc.kill(); });

test('lupa password: jawaban SAMA untuk akun ada / tidak ada / tanpa email; email hanya terkirim untuk akun ber-email', async () => {
    const before = linksSent().length;
    const a = await api('POST', '/auth/forgot', { body: { identifier: NIK_A } });
    const none = await api('POST', '/auth/forgot', { body: { identifier: '3171999999999999' } });
    const noMail = await api('POST', '/auth/forgot', { body: { identifier: NIK_B } });
    const byMail = await api('POST', '/auth/forgot', { body: { identifier: 'warga.a@contoh.test' } });
    assert.strictEqual(a.s, 200);
    assert.deepStrictEqual(none, a, 'akun tidak ada: jawaban harus identik');
    assert.deepStrictEqual(noMail, a, 'akun tanpa email: jawaban harus identik');
    assert.strictEqual(byMail.s, 200);
    await sleep(200);
    assert.strictEqual(linksSent().length - before, 2, 'hanya 2 email (NIK A & email A); akun tak ada & tanpa email tidak dikirimi');
    assert.strictEqual((await api('POST', '/auth/forgot', { body: {} })).s, 400);
    assert.strictEqual((await api('POST', '/auth/forgot', { body: { identifier: '198001012005011001' } })).s, 200, 'NIP petugas tidak boleh bisa direset lewat jalur warga');
    assert.strictEqual(linksSent().length - before, 2);
});

test('hanya tautan TERBARU yang berlaku; yang lama hangus', async () => {
    const links = linksSent();
    const [first, latest] = [links[links.length - 2], links[links.length - 1]];
    assert.notStrictEqual(first, latest);
    const r = await api('POST', '/auth/reset', { body: { token: first, newPassword: 'PasswordBaru1' } });
    assert.strictEqual(r.s, 400, 'tautan lama harus ditolak');
});

test('database hanya menyimpan HASH token, bukan token-nya', async () => {
    const st = await state();
    const latest = linksSent().pop();
    assert.ok(st.reset.length >= 2);
    assert.ok(st.reset.every(r => /^[0-9a-f]{64}$/.test(r.hash) && r.hash !== latest));
});

test('reset: validasi password & format token', async () => {
    const t = linksSent().pop();
    assert.strictEqual((await api('POST', '/auth/reset', { body: { token: t, newPassword: 'pendek' } })).s, 400);
    assert.strictEqual((await api('POST', '/auth/reset', { body: { token: 'bukan-token', newPassword: 'PasswordBaru1' } })).s, 400);
    assert.strictEqual((await api('POST', '/auth/reset', { body: { token: 'Z'.repeat(43), newPassword: 'PasswordBaru1' } })).s, 400, 'token tak dikenal');
    assert.strictEqual((await api('POST', '/auth/reset', { body: { newPassword: 'PasswordBaru1' } })).s, 400);
    // password lama tetap berlaku (tidak ada yang berubah akibat percobaan gagal)
    assert.strictEqual((await login(NIK_A, OLD_PASS)).s, 200);
});

test('reset sukses: password berganti, SESI LAMA DICABUT, tautan sekali pakai', async () => {
    const oldSession = (await login(NIK_A, OLD_PASS)).j.token;
    assert.strictEqual((await api('GET', '/auth/me', { token: oldSession })).s, 200, 'sebelum reset, sesi lama sah');
    await sleep(1100); // token baru nanti terbit setelah detik pencabutan

    const t = linksSent().pop();
    // dua permintaan bersamaan dengan token yang sama: hanya satu yang boleh berhasil
    const [r1, r2] = await Promise.all([
        api('POST', '/auth/reset', { body: { token: t, newPassword: 'PasswordBaru1' } }),
        api('POST', '/auth/reset', { body: { token: t, newPassword: 'PasswordLain99' } })
    ]);
    assert.deepStrictEqual([r1.s, r2.s].sort(), [200, 400], 'token sekali pakai, bahkan saat dikirim bersamaan');

    const winner = r1.s === 200 ? 'PasswordBaru1' : 'PasswordLain99';
    assert.strictEqual((await api('GET', '/auth/me', { token: oldSession })).s, 401, 'SESI LAMA harus dicabut');
    assert.strictEqual((await login(NIK_A, OLD_PASS)).s, 401, 'password lama tidak lagi berlaku');
    const fresh = await login(NIK_A, winner);
    assert.strictEqual(fresh.s, 200);
    assert.strictEqual((await api('GET', '/auth/me', { token: fresh.j.token })).s, 200, 'login baru langsung sah');
    assert.strictEqual((await api('POST', '/auth/reset', { body: { token: t, newPassword: 'PasswordKetiga3' } })).s, 400, 'tautan tidak bisa dipakai lagi');
    OLD.pass = winner;
});
const OLD = { pass: '' };

test('akun lain TIDAK ikut tercabut sesinya', async () => {
    const petugas = (await api('POST', '/auth/login', { body: { identifier: '198001012005011001', password: OLD_PASS, role: 'admin' } })).j.token;
    assert.strictEqual((await api('GET', '/auth/me', { token: petugas })).s, 200);
    const warga2 = (await login(NIK_B, OLD_PASS)).j.token;
    assert.strictEqual((await api('GET', '/auth/me', { token: warga2 })).s, 200);
});

test('tautan kedaluwarsa ditolak', async () => {
    await api('POST', '/auth/forgot', { body: { identifier: 'warga.a@contoh.test' } });
    await sleep(150);
    const t = linksSent().pop();
    await fake('/expire');
    const r = await api('POST', '/auth/reset', { body: { token: t, newPassword: 'PasswordKeempat4' } });
    assert.strictEqual(r.s, 400);
    assert.match(r.j.error, /kedaluwarsa/);
});

test('ganti password (sudah login): sesi perangkat lain dicabut, perangkat ini dapat token baru', async () => {
    const deviceA = (await login(NIK_B, OLD_PASS)).j.token;
    const deviceB = (await login(NIK_B, OLD_PASS)).j.token;
    await sleep(1100);
    const wrong = await api('PATCH', '/auth/password', { token: deviceA, body: { oldPassword: 'salah-salah', newPassword: 'PasswordBaru2' } });
    assert.strictEqual(wrong.s, 401);
    assert.strictEqual((await api('GET', '/auth/me', { token: deviceA })).s, 200, 'salah password lama tidak mencabut sesi');

    const ok = await api('PATCH', '/auth/password', { token: deviceA, body: { oldPassword: OLD_PASS, newPassword: 'PasswordBaru2' } });
    assert.strictEqual(ok.s, 200);
    assert.ok(ok.j.token, 'server mengirim token baru');
    assert.strictEqual((await api('GET', '/auth/me', { token: ok.j.token })).s, 200, 'token baru sah');
    assert.strictEqual((await api('GET', '/auth/me', { token: deviceA })).s, 401, 'token lama di perangkat ini tak berlaku');
    assert.strictEqual((await api('GET', '/auth/me', { token: deviceB })).s, 401, 'sesi di perangkat lain dicabut');
});

test('akun yang diblokir langsung ditolak walau token masih berlaku', async () => {
    const lagi = (await login(NIK_A, OLD.pass)).j.token;
    assert.strictEqual((await api('GET', '/auth/me', { token: lagi })).s, 200);
    await fake('/deactivate?nik=' + NIK_A);
    assert.strictEqual((await api('GET', '/auth/me', { token: lagi })).s, 401);
    assert.strictEqual((await login(NIK_A, OLD.pass)).s, 401);
});

test('pembatasan: pengiriman tautan maksimal 3x/jam per identitas', async () => {
    const codes = [];
    for (let i = 0; i < 4; i++) codes.push((await api('POST', '/auth/forgot', { body: { identifier: '3171555555555555' } })).s);
    assert.deepStrictEqual(codes, [200, 200, 200, 429]);
});
