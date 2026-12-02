// Uji fungsi pelindung XSS di js/store.js (esc, safeUrl) dengan memuat file asli di sandbox tanpa browser.
// Jalankan: node --test
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const memory = {};
const sandbox = {
    localStorage: { getItem: k => (k in memory ? memory[k] : null), setItem: (k, v) => { memory[k] = String(v); }, removeItem: k => { delete memory[k]; } },
    atob: s => Buffer.from(s, 'base64').toString('binary'),
    escape, console, Date
};
vm.createContext(sandbox);
// const/class pada top-level script tidak menjadi properti global di vm -> ekspor lewat ekspresi tambahan
const code = fs.readFileSync(path.join(__dirname, '..', 'frontend', 'js', 'core', 'store.js'), 'utf8') + '\n;({ esc, safeUrl, store });';
const { esc, safeUrl, store } = vm.runInContext(code, sandbox);

test('esc: menetralkan karakter HTML berbahaya', () => {
    assert.strictEqual(esc('<img src=x onerror="alert(1)">'), '&lt;img src=x onerror=&quot;alert(1)&quot;&gt;');
    assert.strictEqual(esc("a'b&c"), 'a&#39;b&amp;c');
    assert.strictEqual(esc(null), '');
    assert.strictEqual(esc(undefined), '');
    assert.strictEqual(esc(0), '0');
});

test('safeUrl: hanya http(s) yang lolos, dan mengembalikan STRING url-nya', () => {
    assert.strictEqual(safeUrl('https://example.com/a.png?x=1'), 'https://example.com/a.png?x=1');
    assert.strictEqual(safeUrl('http://example.com/'), 'http://example.com/');
    assert.strictEqual(typeof safeUrl('https://example.com/'), 'string');
    for (const bad of ['javascript:alert(1)', 'JaVaScRiPt:alert(1)', 'data:text/html,<script>alert(1)</script>', 'blob:https://x/1', '//evil.example/x', '/relatif', '', null, undefined]) {
        assert.strictEqual(safeUrl(bad), '', 'harus ditolak: ' + bad);
    }
});

test('store: tanpa token -> belum login, peran warga; token kadaluarsa ditolak', () => {
    assert.strictEqual(store.getToken(), '');
    assert.strictEqual(store.tokenPayload(), null);
    const b = x => Buffer.from(JSON.stringify(x)).toString('base64url');
    const exp = Math.floor(Date.now() / 1000);
    store.setToken(`${b({ alg: 'HS256' })}.${b({ role: 'admin', exp: exp - 10 })}.sig`);
    assert.strictEqual(store.tokenPayload(), null, 'token kadaluarsa tidak boleh dianggap valid');
    store.setToken(`${b({ alg: 'HS256' })}.${b({ role: 'admin', exp: exp + 600 })}.sig`);
    assert.strictEqual(store.tokenPayload().role, 'admin');
    store.clearSessionData();
    assert.strictEqual(store.getToken(), '');
    assert.strictEqual(store.isLoggedIn, false);
});

test('store: "Ingat saya" -> token di localStorage; tanpa itu -> sessionStorage (hilang saat browser ditutup)', () => {
    const sess = {};
    sandbox.sessionStorage = { getItem: k => (k in sess ? sess[k] : null), setItem: (k, v) => { sess[k] = String(v); }, removeItem: k => { delete sess[k]; } };
    const b = x => Buffer.from(JSON.stringify(x)).toString('base64url');
    const tok = `${b({ alg: 'HS256' })}.${b({ role: 'citizen', exp: Math.floor(Date.now() / 1000) + 600 })}.sig`;

    store.setToken(tok, true);
    assert.ok(memory.esurat_token_v1, 'ingat saya: token harus di localStorage');
    assert.ok(!sess.esurat_token_v1, 'ingat saya: sessionStorage tidak dipakai');
    assert.strictEqual(store.getToken(), tok);

    store.setToken(tok, false);
    assert.ok(!memory.esurat_token_v1, 'tanpa ingat: localStorage harus bersih');
    assert.ok(sess.esurat_token_v1, 'tanpa ingat: token di sessionStorage');
    assert.strictEqual(store.tokenPayload().role, 'citizen');

    // browser ditutup = sessionStorage kosong -> tidak ada sesi
    delete sess.esurat_token_v1;
    assert.strictEqual(store.getToken(), '');
    assert.strictEqual(store.tokenPayload(), null);

    store.setToken(tok, false);
    store.clearSessionData();
    assert.ok(!sess.esurat_token_v1 && !memory.esurat_token_v1, 'logout membersihkan kedua penyimpanan');
});
