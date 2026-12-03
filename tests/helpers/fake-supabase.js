/**
 * Database TIRUAN di memori untuk menguji server.js TANPA menyentuh Supabase asli.
 * Dipasang lewat:  node --require tests/helpers/fake-supabase.js backend/server.js
 *
 * - Menggantikan modul '@supabase/supabase-js' (hanya kueri yang dipakai alur login/lupa/reset password).
 * - Data awal: 3 akun (warga ber-email, warga tanpa email, petugas).
 * - Pintu kendali uji di FAKE_DB_PORT: POST /expire (semua tautan reset dikedaluwarsakan),
 *   POST /deactivate?nik=... (blokir akun), GET /state (isi tabel reset_password, otp_email & sesi_sah_sejak).
 *   POST /otp-age?detik=... (kode OTP dianggap dibuat lebih lama), POST /otp-expire (semua kode dikedaluwarsakan).
 */
const Module = require('module');
const http = require('http');
const path = require('path');
const bcrypt = require(path.join(__dirname, '..', '..', 'node_modules', 'bcryptjs'));

const uuid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const PASS = process.env.FAKE_SEED_PASSWORD || 'PasswordLama1';
const hash = bcrypt.hashSync(PASS, 4);
const db = {
    akun: [
        { id: uuid(1), peran: 'warga', email: 'warga.a@contoh.test', password_hash: hash, aktif: true, sesi_sah_sejak: null, terakhir_login: null, dibuat_pada: new Date().toISOString(), diubah_pada: new Date().toISOString() },
        { id: uuid(2), peran: 'warga', email: null, password_hash: hash, aktif: true, sesi_sah_sejak: null, terakhir_login: null, dibuat_pada: new Date().toISOString(), diubah_pada: new Date().toISOString() },
        { id: uuid(3), peran: 'petugas', email: 'petugas@contoh.test', password_hash: hash, aktif: true, sesi_sah_sejak: null, terakhir_login: null, dibuat_pada: new Date().toISOString(), diubah_pada: new Date().toISOString() }
    ],
    warga: [
        { id: uuid(11), akun_id: uuid(1), nik: '3171000000000001', nama: 'Warga A', no_hp: '0812' },
        { id: uuid(12), akun_id: uuid(2), nik: '3171000000000002', nama: 'Warga B Tanpa Email', no_hp: '0813' }
    ],
    petugas: [{ id: uuid(13), akun_id: uuid(3), nip: '198001012005011001', nama: 'Petugas', jabatan: 'Staf' }],
    reset_password: [],
    otp_email: []
};
let seq = 100;

class Query {
    constructor(table) { this.table = table; this.op = 'select'; this.payload = null; this.filters = []; this.embeds = []; this.returning = false; this.lim = null; }
    select(cols) {
        if (this.op === 'select') this.embeds = [...String(cols || '').matchAll(/(\w+)\(\*\)/g)].map(m => m[1]);
        else this.returning = true;
        return this;
    }
    update(obj) { this.op = 'update'; this.payload = obj; return this; }
    insert(obj) { this.op = 'insert'; this.payload = obj; return this; }
    delete() { this.op = 'delete'; return this; }
    eq(c, v) { this.filters.push(r => r[c] === v); return this; }
    neq(c, v) { this.filters.push(r => r[c] !== v); return this; }
    is(c, v) { this.filters.push(r => (r[c] === undefined ? null : r[c]) === v); return this; }
    gt(c, v) { this.filters.push(r => r[c] != null && r[c] > v); return this; }
    lt(c, v) { this.filters.push(r => r[c] != null && r[c] < v); return this; }
    limit(n) { this.lim = n; return this; }
    maybeSingle() { this.satu = true; return this; }
    single() { this.satu = true; return this; }
    then(resolve, reject) {
        try { return Promise.resolve(this.run()).then(resolve, reject); } catch (e) { return Promise.reject(e).then(resolve, reject); }
    }
    run() {
        const rows = db[this.table];
        if (!rows) return { data: null, error: { code: '42P01', message: `relation "${this.table}" does not exist` } };
        const match = rows.filter(r => this.filters.every(f => f(r)));
        if (this.op === 'insert') {
            const row = { id: uuid(++seq), dibuat_pada: new Date().toISOString(), dipakai_pada: null, ...this.payload };
            if (this.table === 'reset_password' && rows.some(r => r.token_hash === row.token_hash)) return { data: null, error: { code: '23505', message: 'duplicate' } };
            rows.push(row);
            return { data: this.returning ? [row] : null, error: null };
        }
        if (this.op === 'update') {
            match.forEach(r => Object.assign(r, this.payload));
            return { data: this.returning ? match.map(r => ({ ...r })) : null, error: null };
        }
        if (this.op === 'delete') {
            for (const r of match) rows.splice(rows.indexOf(r), 1);
            return { data: null, error: null };
        }
        let out = match.map(r => {
            const c = { ...r };
            for (const e of this.embeds) c[e] = (db[e] || []).filter(x => x.akun_id === r.id).map(x => ({ ...x }));
            return c;
        });
        if (this.lim != null) out = out.slice(0, this.lim);
        if (this.satu) return { data: out[0] || null, error: null };
        return { data: out, error: null };
    }
}

const client = {
    from: (t) => new Query(t),
    rpc: async (name, p) => {
        if (name !== 'daftar_warga') return { data: null, error: { code: '42883', message: 'function does not exist (fake)' } };
        const akunId = uuid(++seq), wargaId = uuid(++seq), now = new Date().toISOString();
        db.akun.push({ id: akunId, peran: 'warga', email: p.p_email, password_hash: p.p_password_hash, aktif: true, sesi_sah_sejak: null, terakhir_login: null, dibuat_pada: now, diubah_pada: now });
        db.warga.push({ id: wargaId, akun_id: akunId, nik: p.p_nik, nama: p.p_nama, no_hp: p.p_no_hp });
        return { data: { akun_id: akunId, warga_id: wargaId }, error: null };
    },
    storage: {
        getBucket: async () => ({ data: { name: 'dokumen' }, error: null }),
        createBucket: async () => ({ data: {}, error: null }),
        from: () => ({ list: async () => ({ data: [], error: null }), remove: async () => ({ data: [], error: null }), createSignedUrl: async () => ({ data: { signedUrl: 'https://example.test/x' }, error: null }) })
    }
};

const origLoad = Module._load;
Module._load = function (request, parent, isMain) {
    if (request === '@supabase/supabase-js') return { createClient: () => client };
    return origLoad.apply(this, arguments);
};

// pintu kendali untuk skenario uji
http.createServer((req, res) => {
    const url = new URL(req.url, 'http://x');
    res.setHeader('Content-Type', 'application/json');
    if (url.pathname === '/expire') db.reset_password.forEach(r => { r.kedaluwarsa = new Date(Date.now() - 1000).toISOString(); });
    else if (url.pathname === '/otp-age') { const ms = Number(url.searchParams.get('detik')) * 1000; db.otp_email.forEach(r => { r.dibuat_pada = new Date(new Date(r.dibuat_pada).getTime() - ms).toISOString(); }); }
    else if (url.pathname === '/otp-expire') db.otp_email.forEach(r => { r.kedaluwarsa = new Date(Date.now() - 1000).toISOString(); });
    else if (url.pathname === '/deactivate') { const w = db.warga.find(x => x.nik === url.searchParams.get('nik')); if (w) db.akun.find(a => a.id === w.akun_id).aktif = false; }
    else if (url.pathname === '/state') return res.end(JSON.stringify({ reset: db.reset_password.map(r => ({ hash: r.token_hash, dipakai: !!r.dipakai_pada, kedaluwarsa: r.kedaluwarsa })), otp: db.otp_email.map(r => ({ email: r.email, hash: r.kode_hash, dipakai: !!r.dipakai_pada, percobaan: r.percobaan })), akun: db.akun.map(a => ({ id: a.id, email: a.email, sesi_sah_sejak: a.sesi_sah_sejak })) }));
    res.end('{"ok":true}');
}).listen(Number(process.env.FAKE_DB_PORT), '127.0.0.1').unref();
