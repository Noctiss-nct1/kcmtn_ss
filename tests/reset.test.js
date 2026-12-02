// Uji token reset password & isi email (tanpa database / jaringan).
const test = require('node:test');
const assert = require('node:assert');
const { newToken, hashToken, looksLikeToken, RESET_TTL_MIN } = require('../backend/reset-token');
const { buildResetEmail, sendMail, isConfigured } = require('../backend/mailer');

test('token: acak, 43 karakter URL-safe, dan unik', () => {
    const set = new Set();
    for (let i = 0; i < 200; i++) {
        const t = newToken();
        assert.ok(looksLikeToken(t), 'format harus sah: ' + t);
        set.add(t);
    }
    assert.strictEqual(set.size, 200);
});

test('token: yang disimpan adalah hash SHA-256 (64 hex), bukan token-nya', () => {
    const t = newToken();
    const h = hashToken(t);
    assert.match(h, /^[0-9a-f]{64}$/);
    assert.notStrictEqual(h, t);
    assert.strictEqual(hashToken(t), h, 'hash harus konsisten');
    assert.notStrictEqual(hashToken(newToken()), h);
});

test('looksLikeToken: menolak input aneh sebelum menyentuh database', () => {
    for (const bad of [undefined, null, '', 'abc', 'a'.repeat(42), 'a'.repeat(44), 'a'.repeat(42) + '!', "' OR 1=1 --", {}, [], 12345, 'a'.repeat(42) + ' ']) {
        assert.strictEqual(looksLikeToken(bad), false, 'harus ditolak: ' + JSON.stringify(bad));
    }
    assert.strictEqual(looksLikeToken('A'.repeat(43)), true);
});

test('masa berlaku tautan 30 menit', () => {
    assert.strictEqual(RESET_TTL_MIN, 30);
});

test('email reset: memuat tautan, masa berlaku, dan nama dinetralkan dari HTML', () => {
    const link = 'https://esurat.example.go.id/#reset-password?token=' + 'x'.repeat(43);
    const m = buildResetEmail({ nama: '<img src=x onerror=alert(1)>', link, menit: 30 });
    assert.ok(m.text.includes(link) && m.html.includes(link));
    assert.ok(m.text.includes('30 menit') && m.html.includes('30 menit'));
    assert.ok(!m.html.includes('<img'), 'nama tidak boleh menyisipkan tag HTML');
    assert.ok(m.html.includes('&lt;img'));
    assert.ok(m.subject.length > 0);
});

test('email reset: tautan dengan karakter khusus di-escape di atribut href', () => {
    const m = buildResetEmail({ nama: 'Budi', link: 'https://x.test/?a=1&b="2"', menit: 30 });
    assert.ok(!m.html.includes('href="https://x.test/?a=1&b="2""'));
    assert.ok(m.html.includes('&amp;') && m.html.includes('&quot;'));
});

test('mailer: tanpa penyedia -> mode DEV mencetak ke konsol (tidak melempar); produksi -> melempar', async () => {
    const saved = { ...process.env };
    for (const k of ['BREVO_API_KEY', 'RESEND_API_KEY', 'MAIL_FROM']) delete process.env[k];
    const origLog = console.log; let logged = '';
    try {
        assert.strictEqual(isConfigured(), false);
        process.env.NODE_ENV = 'development';
        console.log = (...a) => { logged += a.join(' '); };
        const r = await sendMail({ to: 'a@b.test', subject: 'S', text: 'isi' });
        console.log = origLog;
        assert.strictEqual(r.dev, true);
        assert.ok(logged.includes('a@b.test'));

        process.env.NODE_ENV = 'production';
        await assert.rejects(() => sendMail({ to: 'a@b.test', subject: 'S', text: 'isi' }), /belum dikonfigurasi/);
    } finally {
        console.log = origLog;
        for (const k of Object.keys(process.env)) if (!(k in saved)) delete process.env[k];
        Object.assign(process.env, saved);
    }
});

test('mailer: Brevo & Resend memanggil API dengan kunci/pengirim yang benar (fetch ditiru)', async () => {
    const saved = { ...process.env }; const origFetch = global.fetch; const calls = [];
    global.fetch = async (url, opt) => { calls.push({ url, opt, body: JSON.parse(opt.body) }); return { ok: true, text: async () => '' }; };
    try {
        for (const k of ['BREVO_API_KEY', 'RESEND_API_KEY']) delete process.env[k];
        process.env.MAIL_FROM = 'no-reply@kec.test'; process.env.MAIL_FROM_NAME = 'Kec Uji';

        process.env.BREVO_API_KEY = 'brevo-key';
        await sendMail({ to: 'w@x.test', subject: 'S', text: 'T', html: '<p>H</p>' });
        assert.strictEqual(calls[0].url, 'https://api.brevo.com/v3/smtp/email');
        assert.strictEqual(calls[0].opt.headers['api-key'], 'brevo-key');
        assert.deepStrictEqual(calls[0].body.to, [{ email: 'w@x.test' }]);
        assert.strictEqual(calls[0].body.sender.email, 'no-reply@kec.test');

        delete process.env.BREVO_API_KEY; process.env.RESEND_API_KEY = 'resend-key';
        await sendMail({ to: 'w@x.test', subject: 'S', text: 'T', html: '<p>H</p>' });
        assert.strictEqual(calls[1].url, 'https://api.resend.com/emails');
        assert.strictEqual(calls[1].opt.headers.Authorization, 'Bearer resend-key');
        assert.strictEqual(calls[1].body.from, 'Kec Uji <no-reply@kec.test>');

        global.fetch = async () => ({ ok: false, status: 401, text: async () => 'bad key' });
        await assert.rejects(() => sendMail({ to: 'w@x.test', subject: 'S', text: 'T', html: 'H' }), /menolak \(401\)/);
    } finally {
        global.fetch = origFetch;
        for (const k of Object.keys(process.env)) if (!(k in saved)) delete process.env[k];
        Object.assign(process.env, saved);
    }
});
