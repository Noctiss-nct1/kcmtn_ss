// Alur foto profil pada server.js ASLI dengan database TIRUAN di memori (tidak menyentuh Supabase).
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const { spawn } = require('child_process');

const ROOT = path.join(__dirname, '..');
const PORT = 56000 + Math.floor(Math.random() * 3000);
const DBPORT = PORT + 5000;
const B = `http://127.0.0.1:${PORT}`;
let proc, out = '';
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
async function api(method, p, { token, body } = {}) {
    const res = await fetch(B + '/api' + p, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) }, body: body ? JSON.stringify(body) : undefined });
    let json = null; try { json = await res.json(); } catch (_) { }
    return { s: res.status, j: json };
}
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(300, 7)]);
const FOTO = 'data:image/jpeg;base64,' + JPEG.toString('base64');

test.before(async () => {
    proc = spawn(process.execPath, ['--require', path.join(ROOT, 'tests', 'helpers', 'fake-supabase.js'), path.join(ROOT, 'backend', 'server.js')], {
        cwd: ROOT,
        env: { ...process.env, PORT: String(PORT), FAKE_DB_PORT: String(DBPORT), NODE_ENV: 'test', JWT_SECRET: 'a'.repeat(64), SUPABASE_URL: 'https://fake.supabase.co', SUPABASE_SECRET_KEY: 'fake-key', SESSION_CACHE_MS: '0', TURNSTILE_SITE_KEY: '', TURNSTILE_SECRET_KEY: '', BREVO_API_KEY: '', RESEND_API_KEY: '', MAIL_FROM: '', PUBLIC_URL: '' },
        stdio: ['ignore', 'pipe', 'pipe']
    });
    proc.stdout.on('data', d => { out += d; });
    proc.stderr.on('data', d => { out += d; });
    for (let i = 0; i < 60; i++) { await sleep(250); try { if ((await fetch(B + '/api/health')).ok) return; } catch (_) { } }
    throw new Error('server uji tidak mau start:\n' + out);
});
test.after(() => { if (proc) proc.kill(); });

test('foto profil: simpan, muncul di /me, ganti, hapus; ditolak tanpa login & untuk berkas tidak valid', async () => {
    const w = await api('POST', '/auth/login', { body: { identifier: '3171000000000001', password: 'PasswordLama1', role: 'citizen' } });
    assert.strictEqual(w.s, 200);
    assert.strictEqual(w.j.user.foto, '', 'awal: belum ada foto');
    const tok = w.j.token;

    assert.strictEqual((await api('PUT', '/users/me/foto', { body: { foto: FOTO } })).s, 401, 'tanpa login ditolak');
    assert.strictEqual((await api('DELETE', '/users/me/foto')).s, 401);

    const put = await api('PUT', '/users/me/foto', { token: tok, body: { foto: FOTO } });
    assert.strictEqual(put.s, 200, JSON.stringify(put.j));
    assert.strictEqual(put.j.user.foto, FOTO);
    assert.strictEqual((await api('GET', '/auth/me', { token: tok })).j.user.foto, FOTO, 'foto ikut /me (dibaca ulang saat buka web di perangkat lain)');

    for (const bad of ['data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=', 'data:image/jpeg;base64,' + Buffer.from('<script>alert(1)</script>').toString('base64'), 'https://x.test/a.jpg', '', 42, null]) {
        const r = await api('PUT', '/users/me/foto', { token: tok, body: { foto: bad } });
        assert.strictEqual(r.s, 400, 'harus ditolak: ' + String(bad).slice(0, 40));
    }
    assert.strictEqual((await api('PUT', '/users/me/foto', { token: tok, body: {} })).s, 400);
    assert.strictEqual((await api('GET', '/auth/me', { token: tok })).j.user.foto, FOTO, 'permintaan gagal tidak mengubah foto');

    // petugas juga bisa; foto warga tidak ikut berubah
    const p = await api('POST', '/auth/login', { body: { identifier: '198001012005011001', password: 'PasswordLama1', role: 'admin' } });
    assert.strictEqual(p.s, 200);
    assert.strictEqual((await api('PUT', '/users/me/foto', { token: p.j.token, body: { foto: FOTO } })).s, 200);
    assert.strictEqual((await api('GET', '/auth/me', { token: tok })).j.user.foto, FOTO);

    const del = await api('DELETE', '/users/me/foto', { token: tok });
    assert.strictEqual(del.s, 200);
    assert.strictEqual(del.j.user.foto, '');
    assert.strictEqual((await api('GET', '/auth/me', { token: tok })).j.user.foto, '');
    assert.strictEqual((await api('GET', '/auth/me', { token: p.j.token })).j.user.foto, FOTO, 'foto petugas tidak ikut terhapus');
});
