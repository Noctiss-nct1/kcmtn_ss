/**
 * E-SURAT ONLINE KECAMATAN - SUPABASE EXPRESS SERVER API
 *
 * Semua akses ke database lewat server ini (memakai SUPABASE_SECRET_KEY yang
 * TIDAK PERNAH dikirim ke browser). Autentikasi memakai token HMAC-SHA256 (JWT)
 * dan password disimpan sebagai hash bcrypt.
 *
 * Tabel (lihat database/schema.sql): akun, warga, petugas, jenis_surat, pengajuan,
 * lampiran_pengajuan, riwayat_pengajuan.
 */

const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
const fs = require('fs');
const crypto = require('crypto');
const express = require('express');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const { createClient } = require('@supabase/supabase-js');
const { waitUntil } = require('@vercel/functions');
const { cleanupOrphanUploads } = require('./scripts/cleanup-uploads');
const { sendMail, buildResetEmail, buildOtpEmail } = require('./mailer');
const { OTP_TTL_MIN, looksLikeOtp, issueOtp, discardOtp, useOtp } = require('./otp');
const captcha = require('./captcha');
const { camat } = require('./camat');

const app = express();
const PORT = process.env.PORT || 5000;
const IS_PROD = process.env.NODE_ENV === 'production';

// ============================================================
// Konfigurasi & validasi environment
// ============================================================
const isValidUrl = (url) => url && /^https?:\/\//i.test(url);
const supabaseUrl = isValidUrl(process.env.SUPABASE_URL) ? process.env.SUPABASE_URL : 'https://placeholder.supabase.co';
const supabaseKey = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || '';

if (!isValidUrl(process.env.SUPABASE_URL) || !supabaseKey) {
    console.warn('\n⚠️  [PERINGATAN] SUPABASE_URL / SUPABASE_SECRET_KEY belum diisi dengan benar di file .env\n');
}

// JWT secret: wajib kuat. Di production server menolak start jika lemah.
let JWT_SECRET = process.env.JWT_SECRET || '';
const jwtWeak = JWT_SECRET.length < 32 || /ganti|change|your|secret/i.test(JWT_SECRET);
if (jwtWeak) {
    if (IS_PROD) {
        console.error('❌ JWT_SECRET lemah/belum diatur. Isi dengan string acak >= 32 karakter, mis: node -e "console.log(require(\'crypto\').randomBytes(48).toString(\'hex\'))"');
        process.exit(1);
    }
    JWT_SECRET = crypto.randomBytes(48).toString('hex');
    console.warn('⚠️  JWT_SECRET lemah/kosong -> memakai secret acak sementara (semua sesi login hilang saat server restart).');
}

const supabase = createClient(supabaseUrl, supabaseKey || 'placeholder-key', {
    auth: { persistSession: false, autoRefreshToken: false }
});

// ============================================================
// Middleware dasar
// ============================================================
const allowedOrigins = (process.env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean);
app.disable('x-powered-by');
if (process.env.TRUST_PROXY) app.set('trust proxy', Number(process.env.TRUST_PROXY) || 1);

app.use(cors({
    // Tanpa ALLOWED_ORIGINS => hanya same-origin (tidak ada header CORS).
    origin: allowedOrigins.length ? allowedOrigins : false,
    allowedHeaders: ['Content-Type', 'Authorization'],
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS']
}));
// CSP ketat untuk script: TANPA 'unsafe-inline' & tanpa eval. Semua handler memakai data-onclick dst (js/core/actions.js),
// jadi HTML yang tersisip penyerang (onclick=, onerror=, <script>, javascript:) tidak akan dieksekusi browser.
// 'unsafe-inline' hanya tersisa di style-src (atribut style="..." dipakai di banyak template).
// Cloudflare Turnstile (captcha) hanya diizinkan bila diaktifkan.
const TURNSTILE_SRC = captcha.isEnabled() ? ' https://challenges.cloudflare.com' : '';
if (!captcha.isEnabled() && (process.env.TURNSTILE_SITE_KEY || process.env.TURNSTILE_SECRET_KEY)) {
    console.warn('⚠️  Captcha TIDAK aktif: TURNSTILE_SITE_KEY dan TURNSTILE_SECRET_KEY harus diisi keduanya.');
} else if (!captcha.isEnabled() && IS_PROD) {
    console.warn('⚠️  Captcha TIDAK aktif: daftar dan lupa password belum terlindung dari bot (lihat .env.example).');
}
const CSP = [
    "default-src 'self'",
    `script-src 'self' https://cdnjs.cloudflare.com${TURNSTILE_SRC}`,
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://cdnjs.cloudflare.com",
    "font-src 'self' data: https://fonts.gstatic.com https://cdnjs.cloudflare.com",
    "img-src 'self' data: blob: https:",
    "connect-src 'self'",
    "object-src 'none'",
    `frame-src ${TURNSTILE_SRC.trim() || "'none'"}`,
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'"
].join('; ');

app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Content-Security-Policy', CSP);
    next();
});
app.use(express.json({ limit: '1mb' }));

// ============================================================
// File statis: HANYA whitelist (jangan pernah expose .env, server.js, seed.js, dll)
// ============================================================
const FRONTEND_DIR = path.join(__dirname, '..', 'frontend');
if (!fs.existsSync(path.join(FRONTEND_DIR, 'index.html'))) {
    console.warn('⚠️  frontend/index.html belum ada. Jalankan: npm run build  (atau mulai server dengan: npm start)');
}
app.use('/css', express.static(path.join(FRONTEND_DIR, 'css')));
app.use('/js', express.static(path.join(FRONTEND_DIR, 'js')));
app.use('/assets', express.static(path.join(FRONTEND_DIR, 'assets')));
['index.html', 'manifest.json', 'sw.js'].forEach(file => {
    app.get('/' + file, (req, res) => {
        if (file === 'sw.js') res.setHeader('Cache-Control', 'no-cache');
        res.sendFile(path.join(FRONTEND_DIR, file));
    });
});
app.get('/', (req, res) => res.sendFile(path.join(FRONTEND_DIR, 'index.html')));

// ============================================================
// Helper: JWT HS256, rate limit, validasi, error
// ============================================================
const TOKEN_TTL_SEC = 8 * 60 * 60; // tanpa "Ingat saya": 8 jam
// Dengan "Ingat saya" (claim ing): diperpanjang setiap web dibuka (/api/auth/refresh), jadi baru habis
// bila web tidak dibuka selama masa ini. Admin lebih pendek karena bisa melihat data semua warga.
const INGAT_TTL_SEC = { citizen: 30 * 24 * 60 * 60, admin: 7 * 24 * 60 * 60 };

function signToken(payload, now = Math.floor(Date.now() / 1000)) {
    const ttl = payload.ing ? INGAT_TTL_SEC[payload.role] : TOKEN_TTL_SEC;
    const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
    const body = Buffer.from(JSON.stringify({ ...payload, iat: now, exp: now + ttl })).toString('base64url');
    const sig = crypto.createHmac('sha256', JWT_SECRET).update(`${header}.${body}`).digest('base64url');
    return `${header}.${body}.${sig}`;
}

function verifyToken(token) {
    try {
        const parts = String(token || '').split('.');
        if (parts.length !== 3) return null;
        const [header, body, sig] = parts;
        const expected = crypto.createHmac('sha256', JWT_SECRET).update(`${header}.${body}`).digest();
        const given = Buffer.from(sig, 'base64url');
        if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) return null;
        if (JSON.parse(Buffer.from(header, 'base64url').toString()).alg !== 'HS256') return null;
        const payload = JSON.parse(Buffer.from(body, 'base64url').toString());
        if (!payload.exp || payload.exp < Math.floor(Date.now() / 1000)) return null;
        return payload;
    } catch (_) {
        return null;
    }
}

// Status sesi per akun (aktif? sejak kapan token dianggap sah?) disimpan sebentar di memori supaya
// tidak ada kueri database di setiap request. Perubahan di proses ini berlaku seketika (lihat revokeSessions).
const SESSION_CACHE_MS = Number(process.env.SESSION_CACHE_MS || 30 * 1000); // bisa diperkecil saat pengujian
const sessionCache = new Map(); // akunId -> { aktif, sejak (detik, 0 = tanpa pencabutan), at }

async function sessionState(akunId) {
    const hit = sessionCache.get(akunId);
    if (hit && Date.now() - hit.at < SESSION_CACHE_MS) return hit;
    let state = { aktif: true, sejak: 0, at: Date.now() };
    try {
        const { data, error } = await supabase.from('akun').select('aktif, sesi_sah_sejak').eq('id', akunId).maybeSingle();
        if (!error && data) {
            state = { aktif: data.aktif !== false, sejak: data.sesi_sah_sejak ? Math.floor(new Date(data.sesi_sah_sejak).getTime() / 1000) : 0, at: Date.now() };
        } else if (!error && !data) {
            state = { aktif: false, sejak: 0, at: Date.now() }; // akun sudah tidak ada
        } else if (error && !/sesi_sah_sejak/.test(error.message || '')) {
            console.warn('[session] gagal membaca status akun:', error.message);
        }
        // kolom sesi_sah_sejak belum ada (migrasi 002 belum dijalankan): fitur pencabutan belum aktif, request tetap dilayani
    } catch (err) {
        console.warn('[session] gagal membaca status akun:', err.message);
    }
    if (sessionCache.size > 5000) sessionCache.clear();
    sessionCache.set(akunId, state);
    return state;
}

// Cabut semua token yang terbit sebelum sekarang (dipakai setelah password diganti/direset).
// Mengembalikan true jika berhasil dicatat di database.
async function revokeSessions(akunId, sejakIso) {
    const { error } = await supabase.from('akun').update({ sesi_sah_sejak: sejakIso }).eq('id', akunId);
    sessionCache.delete(akunId);
    if (error) {
        if (/sesi_sah_sejak/.test(error.message || '')) console.warn('[session] migrasi 002 belum dijalankan: sesi lama belum bisa dicabut.');
        else console.error('[session] gagal mencabut sesi:', error.message);
        return false;
    }
    return true;
}

async function authenticate(req, res, next) {
    const m = /^Bearer (.+)$/.exec(req.headers.authorization || '');
    req.user = m ? verifyToken(m[1]) : null;
    if (req.user) {
        try {
            const st = await sessionState(req.user.sub);
            // token lama (terbit sebelum password diganti) atau akun diblokir -> dianggap belum login
            if (!st.aktif || (st.sejak && (req.user.iat || 0) < st.sejak)) req.user = null;
        } catch (_) { /* tetap lanjut: endpoint yang butuh database akan gagal sendiri */ }
    }
    next();
}
function requireAuth(req, res, next) {
    if (!req.user) return res.status(401).json({ error: 'Silakan login terlebih dahulu.' });
    next();
}
function requireAdmin(req, res, next) {
    if (!req.user) return res.status(401).json({ error: 'Silakan login terlebih dahulu.' });
    if (req.user.role !== 'admin') return res.status(403).json({ error: 'Hanya admin kecamatan yang dapat melakukan aksi ini.' });
    next();
}
app.use(authenticate);

// Rate limiter sederhana in-memory (per proses)
const buckets = new Map();
function rateLimit(name, max, windowMs, keyFn) {
    return (req, res, next) => {
        const key = `${name}:${keyFn ? keyFn(req) : req.ip}`;
        const now = Date.now();
        let b = buckets.get(key);
        if (!b || b.resetAt < now) b = { count: 0, resetAt: now + windowMs };
        b.count++;
        buckets.set(key, b);
        if (b.count > max) {
            res.setHeader('Retry-After', Math.ceil((b.resetAt - now) / 1000));
            return res.status(429).json({ error: 'Terlalu banyak percobaan. Coba lagi beberapa saat lagi.' });
        }
        next();
    };
}
setInterval(() => {
    const now = Date.now();
    for (const [k, v] of buckets) if (v.resetAt < now) buckets.delete(k);
}, 60 * 1000).unref();

const str = (v, max = 200) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const nz = (v) => (v === '' || v === undefined ? null : v); // string kosong -> NULL di database

// Tabel/fungsi database belum dibuat (database/schema.sql belum dijalankan) -> beri tahu dengan jelas, bukan error samar.
const isSchemaMissing = (err) => !!err && (
    ['PGRST205', 'PGRST202', 'PGRST204', '42P01', '42883', '42703'].includes(err.code) ||
    /could not find the (table|function|'[a-z_]+' column)|relation .* does not exist|function .* does not exist|column .* does not exist/i.test(err.message || '')
);

function fail(res, err, context = '') {
    console.error(`[API ERROR]${context ? ' ' + context : ''}:`, err && err.message ? err.message : err);
    if (isSchemaMissing(err)) {
        return res.status(503).json({ error: 'Database belum siap. Jalankan database/schema.sql (atau file terbaru di database/migrations/) di Supabase SQL Editor, lalu coba lagi.' });
    }
    res.status(500).json({ error: 'Terjadi kesalahan pada server. Silakan coba lagi.' });
}

const maskNik = (nik) => (nik ? String(nik).slice(0, 6) + '*'.repeat(Math.max(String(nik).length - 6, 0)) : '');

// ---- waktu: kecamatan berada di WITA (Kalimantan Timur) ----
const TZ = 'Asia/Makassar';
const fmtDateTime = (d) => (d ? new Date(d).toLocaleString('id-ID', { timeZone: TZ }) : '');
const fmtDate = (d) => (d ? new Date(d).toLocaleDateString('id-ID', { timeZone: TZ, day: 'numeric', month: 'long', year: 'numeric' }) : '');
function monthYearWita() {
    const parts = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, year: 'numeric', month: '2-digit' }).formatToParts(new Date());
    return { mm: parts.find(p => p.type === 'month').value, yyyy: parts.find(p => p.type === 'year').value };
}

const AGAMA = ['Islam', 'Kristen', 'Katolik', 'Hindu', 'Buddha', 'Konghucu'];
const JENIS_KELAMIN = ['Laki-laki', 'Perempuan'];

// Hash pembanding agar waktu respons login sama untuk akun yang ada maupun tidak ada.
const DUMMY_HASH = bcrypt.hashSync('tidak-dipakai-sebagai-password', 10);

// ============================================================
// Akses data akun / warga / petugas
// ============================================================
const one = (v) => (Array.isArray(v) ? (v[0] || null) : (v || null));

// Akun + data warga ATAU petugas dalam satu kueri.
async function loadAkun(akunId) {
    const { data, error } = await supabase.from('akun').select('*, warga(*), petugas(*)').eq('id', akunId).maybeSingle();
    if (error) throw error;
    return data;
}

// Cari akun untuk login: warga lewat NIK/email, petugas lewat NIP/email. Query terpisah (tanpa string .or())
// agar input pengguna tidak bisa menyisipkan filter PostgREST.
async function findAkunForLogin(isPetugas, identifier) {
    const peran = isPetugas ? 'petugas' : 'warga';
    const table = isPetugas ? 'petugas' : 'warga';
    const col = isPetugas ? 'nip' : 'nik';
    // NIP resmi sering ditulis dengan spasi ("19780412 200212 1 003"); di database disimpan tanpa spasi.
    const lookup = isPetugas ? identifier.replace(/\s+/g, '') : identifier;

    let akunId = null;
    const { data: prof } = await supabase.from(table).select('akun_id').eq(col, lookup).maybeSingle();
    if (prof) akunId = prof.akun_id;
    if (!akunId) {
        const { data: byMail } = await supabase.from('akun').select('id').eq('peran', peran).eq('email', identifier.toLowerCase()).maybeSingle();
        if (byMail) akunId = byMail.id;
    }
    if (!akunId) return null;
    const akun = await loadAkun(akunId);
    return akun && akun.peran === peran && akun.aktif ? akun : null;
}

function tokenFor(akun, ingat = false, iat) {
    const w = one(akun.warga), p = one(akun.petugas);
    return signToken({ sub: akun.id, role: akun.peran === 'petugas' ? 'admin' : 'citizen', wid: w ? w.id : undefined, pid: p ? p.id : undefined, ing: ingat ? true : undefined }, iat);
}

// ============================================================
// API Routes
// ============================================================

// 0. Konfigurasi publik untuk frontend: alamat situs resmi yang dipakai pada QR di surat.
//    Isi PUBLIC_URL di .env (mis. https://esurat.sangasanga.go.id) agar QR selalu mengarah ke domain asli,
//    bukan localhost / alamat tempat surat kebetulan dicetak.
const PUBLIC_URL = /^https?:\/\//i.test(process.env.PUBLIC_URL || '') ? process.env.PUBLIC_URL.replace(/\/+$/, '') : '';
app.get('/api/public-config', (req, res) => res.json({ publicUrl: PUBLIC_URL, turnstileSiteKey: captcha.siteKey() }));

// 1. Health Check
app.get('/api/health', async (req, res) => {
    let database = 'Error';
    try {
        const { error } = await supabase.from('akun').select('id').limit(1);
        database = error ? 'Error' : 'Connected (Supabase)';
    } catch (_) { /* ignore */ }
    res.json({ status: 'OK', database, timestamp: new Date().toISOString() });
});

// 2. Auth: Register Warga (membuat akun + data warga dalam satu transaksi lewat fungsi daftar_warga)
//    Email opsional. Bila diisi, harus dibuktikan dengan kode OTP:
//    permintaan tanpa `otp` -> kode dikirim ke email (202, akun BELUM dibuat); permintaan dengan `otp` -> akun dibuat.
const registerLimit = rateLimit('register', 10, 60 * 60 * 1000);
const registerOtpLimit = rateLimit('register-otp', 30, 60 * 60 * 1000); // jatah sendiri: salah ketik kode tidak menghabiskan jatah daftar
const isOtpStep = (body) => !!(body && str(body.email, 100) && str(body.otp, 10)); // memasukkan kode, bukan meminta akun/kode baru
const limitRegister = (req, res, next) => (isOtpStep(req.body) ? registerOtpLimit : registerLimit)(req, res, next);

const OTP_ERRORS = {
    hangus: () => 'Kode verifikasi sudah tidak berlaku. Silakan kirim ulang kode.',
    terkunci: () => 'Kode sudah terlalu sering salah dimasukkan. Silakan kirim ulang kode.',
    bentrok: () => 'Kode sedang diperiksa. Coba sekali lagi.',
    salah: (r) => `Kode verifikasi salah. Sisa ${r.sisa} kali percobaan.`
};

// Kirim kode ke email yang akan dipakai (saat daftar atau ganti email). Menjawab 202: belum ada yang disimpan.
async function sendOtp(res, email, tujuan) {
    const r = await issueOtp(supabase, JWT_SECRET, email);
    if (r.status === 'tunggu') {
        res.setHeader('Retry-After', r.retryAfter);
        const lama = r.retryAfter > 90 ? `${Math.ceil(r.retryAfter / 60)} menit` : `${r.retryAfter} detik`;
        return res.status(429).json({ error: `Kode baru belum bisa dikirim. Coba lagi dalam ${lama}.` });
    }
    if (r.status === 'aktif') {
        return res.status(202).json({ otpRequired: true, retryAfter: r.retryAfter, message: 'Gunakan kode terakhir yang sudah dikirim ke email Anda.' });
    }
    try {
        // ditunggu (bukan waitUntil): pengguna harus tahu bila kodenya tidak terkirim
        await sendMail({ to: email, ...buildOtpEmail({ kode: r.kode, menit: OTP_TTL_MIN, tujuan }) });
    } catch (err) {
        console.error(`[otp ${tujuan}] gagal mengirim kode:`, err.message);
        await discardOtp(supabase, email, r.hash);
        const saran = tujuan === 'daftar' ? 'kosongkan kolom email untuk mendaftar tanpa email' : 'kembalikan email lama untuk menyimpan data lainnya';
        return res.status(503).json({ error: `Kode verifikasi gagal dikirim. Coba lagi nanti, atau ${saran}.` });
    }
    res.status(202).json({ otpRequired: true, retryAfter: r.retryAfter, message: 'Kode verifikasi sudah dikirim. Periksa kotak masuk dan folder spam.' });
}

app.post('/api/auth/register', limitRegister, async (req, res) => {
    try {
        const nik = str(req.body.nik, 16);
        const nama = str(req.body.nama, 100);
        const email = str(req.body.email, 100).toLowerCase();
        const noHp = str(req.body.noHp, 20);
        const password = typeof req.body.password === 'string' ? req.body.password : '';

        if (!/^\d{16}$/.test(nik)) return res.status(400).json({ error: 'NIK harus 16 digit angka.' });
        if (nama.length < 3) return res.status(400).json({ error: 'Nama lengkap minimal 3 karakter.' });
        if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error: 'Format email tidak valid.' });
        if (noHp && !/^[0-9+\-\s]{8,20}$/.test(noHp)) return res.status(400).json({ error: 'Format nomor HP tidak valid.' });
        if (password.length < 8 || password.length > 72) return res.status(400).json({ error: 'Password harus 8-72 karakter.' });

        // Pemeriksaan dilakukan SEBELUM melihat database, supaya bot tidak bisa mengecek NIK/email mana yang terdaftar:
        // langkah memasukkan kode dibuktikan dengan kodenya, selain itu harus lolos captcha.
        if (isOtpStep(req.body)) {
            const otp = str(req.body.otp, 10);
            if (!looksLikeOtp(otp)) return res.status(400).json({ error: 'Kode verifikasi harus 6 digit angka.' });
            const cek = await useOtp(supabase, JWT_SECRET, email, otp);
            if (!cek.ok) return res.status(400).json({ error: OTP_ERRORS[cek.alasan](cek) });
        } else if (!(await captcha.passCaptcha(req, res))) return;

        const { data: dupNik } = await supabase.from('warga').select('id').eq('nik', nik).maybeSingle();
        if (dupNik) return res.status(400).json({ error: 'NIK sudah terdaftar di sistem.' });
        if (email) {
            const { data: dupMail } = await supabase.from('akun').select('id').eq('email', email).maybeSingle();
            if (dupMail) return res.status(400).json({ error: 'Email sudah terdaftar di sistem.' });

            // kode baru dikirim setelah semua isian sah, supaya tidak terbuang untuk pendaftaran yang pasti gagal
            if (!isOtpStep(req.body)) return await sendOtp(res, email, 'daftar');
        }

        const { data: ids, error } = await supabase.rpc('daftar_warga', {
            p_nik: nik,
            p_nama: nama,
            p_email: email || null,
            p_no_hp: noHp || null,
            p_password_hash: await bcrypt.hash(password, 10)
        });
        if (error) {
            if (error.code === '23505') { // dua orang mendaftar bersamaan
                const where = `${error.message || ''} ${error.details || ''}`;
                return res.status(400).json({ error: /email/i.test(where) ? 'Email sudah terdaftar di sistem.' : 'NIK sudah terdaftar di sistem.' });
            }
            throw error;
        }

        const akun = await loadAkun(ids.akun_id);
        res.status(201).json({ message: 'Pendaftaran berhasil', token: tokenFor(akun, true), user: mapUserOut(akun) });
    } catch (err) {
        fail(res, err, 'register');
    }
});

// 3. Auth: Login (warga: NIK/email, petugas: NIP/email)
//    Captcha baru diminta setelah beberapa kali gagal, per identitas (menahan tebakan dari banyak IP)
//    maupun per IP (menahan satu IP yang mencoba banyak identitas).
const LOGIN_FAIL_WINDOW = 15 * 60 * 1000;
const CAPTCHA_AFTER_ID = 3;
const CAPTCHA_AFTER_IP = 5;
function loginTries(key) {
    const now = Date.now();
    let b = buckets.get(key);
    if (!b || b.resetAt < now) { b = { count: 0, resetAt: now + LOGIN_FAIL_WINDOW }; buckets.set(key, b); }
    return b;
}

app.post('/api/auth/login',
    rateLimit('login', 10, 15 * 60 * 1000, req => `${req.ip}:${str(req.body && req.body.identifier, 40).toLowerCase()}`),
    async (req, res) => {
        try {
            const identifier = str(req.body.identifier, 60);
            const password = typeof req.body.password === 'string' ? req.body.password : '';
            const GENERIC = 'NIK/NIP atau password salah.';

            if (!identifier || !password) return res.status(400).json({ error: 'Identitas dan password wajib diisi.' });

            const idKey = `login-id:${req.body.role === 'admin' ? 'admin' : 'warga'}:${identifier.replace(/\s+/g, '').toLowerCase()}`;
            const perId = loginTries(idKey), perIp = loginTries(`login-ip:${req.ip}`);
            const butuhCaptcha = () => captcha.isEnabled() && (perId.count >= CAPTCHA_AFTER_ID || perIp.count >= CAPTCHA_AFTER_IP);
            const diminta = butuhCaptcha();
            // dihitung sebagai gagal SEJAK AWAL (dikembalikan bila berhasil), agar tebakan serentak tidak lolos tanpa captcha
            perId.count++; perIp.count++;
            if (diminta && !(await captcha.passCaptcha(req, res))) return;

            const akun = await findAkunForLogin(req.body.role === 'admin', identifier);
            const ok = await bcrypt.compare(password, akun ? akun.password_hash : DUMMY_HASH);
            if (!akun || !ok) return res.status(401).json({ error: GENERIC, captchaRequired: butuhCaptcha() });
            buckets.delete(idKey);
            perIp.count--;

            await supabase.from('akun').update({ terakhir_login: new Date().toISOString() }).eq('id', akun.id);
            res.json({ message: 'Login berhasil', token: tokenFor(akun, req.body.remember === true), user: mapUserOut(akun) });
        } catch (err) {
            fail(res, err, 'login');
        }
    });

// 3b. Auth: data akun yang sedang login
app.get('/api/auth/me', requireAuth, async (req, res) => {
    try {
        const akun = await loadAkun(req.user.sub);
        if (!akun || !akun.aktif) return res.status(401).json({ error: 'Sesi tidak valid.' });
        res.json({ user: mapUserOut(akun) });
    } catch (err) {
        fail(res, err, 'me');
    }
});

// 3b1. Perpanjang sesi "Ingat saya"
app.post('/api/auth/refresh', requireAuth, async (req, res) => {
    try {
        if (!req.user.ing) return res.json({}); // sesi biasa tidak diperpanjang
        // Status akun dibaca LANGSUNG (bukan dari cache) dan gagal baca = tidak diperpanjang,
        // supaya sesi yang sudah dicabut tidak pernah mendapat token baru.
        const mulai = Math.floor(Date.now() / 1000);
        const { data, error } = await supabase.from('akun').select('aktif, sesi_sah_sejak').eq('id', req.user.sub).maybeSingle();
        if (error) throw error;
        const sejak = data && data.sesi_sah_sejak ? Math.floor(new Date(data.sesi_sah_sejak).getTime() / 1000) : 0;
        if (!data || data.aktif === false || (sejak && (req.user.iat || 0) < sejak)) return res.status(401).json({ error: 'Sesi tidak valid.' });
        const akun = await loadAkun(req.user.sub);
        if (!akun || !akun.aktif) return res.status(401).json({ error: 'Sesi tidak valid.' });
        res.json({ token: tokenFor(akun, true, mulai) });
    } catch (err) {
        fail(res, err, 'refresh');
    }
});

// 3b1b. Keluar dari semua perangkat (termasuk yang sedang dipakai)
app.post('/api/auth/logout-all', requireAuth, async (req, res) => {
    try {
        // Awal detik BERIKUTNYA: token yang terbit pada detik yang sama dengan permintaan ini ikut dicabut.
        const sejak = new Date((Math.floor(Date.now() / 1000) + 1) * 1000).toISOString();
        if (!(await revokeSessions(req.user.sub, sejak))) {
            return res.status(500).json({ error: 'Sesi di perangkat lain belum bisa diakhiri. Coba lagi.' });
        }
        res.json({ message: 'Semua sesi telah diakhiri.' });
    } catch (err) {
        fail(res, err, 'logout-all');
    }
});

// 3b2. Profil: warga/petugas hanya boleh mengubah data dirinya sendiri (NIK/NIP/peran TIDAK bisa diubah)
//      Mengganti email ke alamat baru harus dibuktikan dengan kode OTP, sama seperti saat daftar.
const emailOtpSendLimit = rateLimit('email-otp', 10, 60 * 60 * 1000, req => req.user.sub); // satu akun tidak bisa menyebar kode ke banyak alamat
const emailOtpCheckLimit = rateLimit('email-otp-cek', 30, 60 * 60 * 1000, req => req.user.sub);
// jalankan pembatas dari dalam handler; false = permintaan sudah dijawab 429
function allowed(limiter, req, res) {
    let ok = false;
    limiter(req, res, () => { ok = true; });
    return ok;
}

app.patch('/api/users/me', requireAuth, async (req, res) => {
    try {
        const b = req.body || {};
        const akun = await loadAkun(req.user.sub);
        if (!akun || !akun.aktif) return res.status(401).json({ error: 'Sesi tidak valid.' });
        const isPetugas = akun.peran === 'petugas';

        const prof = {};      // perubahan di tabel warga / petugas
        const akunUpd = {};   // perubahan di tabel akun (email)

        if (b.nama !== undefined) {
            const nama = str(b.nama, 100);
            if (nama.length < 3) return res.status(400).json({ error: 'Nama lengkap minimal 3 karakter.' });
            prof.nama = nama;
        }
        if (b.email !== undefined) {
            const email = str(b.email, 100).toLowerCase();
            if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error: 'Format email tidak valid.' });
            if (email) {
                const { data: dup } = await supabase.from('akun').select('id').eq('email', email).neq('id', akun.id).maybeSingle();
                if (dup) return res.status(400).json({ error: 'Email sudah dipakai akun lain.' });
            }
            akunUpd.email = email || null;
        }
        if (b.noHp !== undefined) {
            const noHp = str(b.noHp, 20);
            if (noHp && !/^[0-9+\-\s]{8,20}$/.test(noHp)) return res.status(400).json({ error: 'Format nomor HP tidak valid.' });
            prof.no_hp = nz(noHp);
        }
        if (b.alamat !== undefined) prof.alamat = nz(str(b.alamat, 300));

        if (isPetugas) {
            if (b.pekerjaan !== undefined) prof.jabatan = nz(str(b.pekerjaan, 100)); // di UI kolom "pekerjaan" = jabatan petugas
        } else {
            if (b.rt !== undefined) prof.rt = nz(str(b.rt, 5));
            if (b.rw !== undefined) prof.rw = nz(str(b.rw, 5));
            if (b.pekerjaan !== undefined) prof.pekerjaan = nz(str(b.pekerjaan, 50));
            if (b.tempatLahir !== undefined) prof.tempat_lahir = nz(str(b.tempatLahir, 50));
            if (b.agama !== undefined) {
                const agama = str(b.agama, 20);
                if (agama && !AGAMA.includes(agama)) return res.status(400).json({ error: 'Agama tidak valid.' });
                prof.agama = nz(agama);
            }
            if (b.jenisKelamin !== undefined) {
                const jk = str(b.jenisKelamin, 20);
                if (jk && !JENIS_KELAMIN.includes(jk)) return res.status(400).json({ error: 'Jenis kelamin tidak valid.' });
                prof.jenis_kelamin = nz(jk);
            }
            if (b.tanggalLahir !== undefined) {
                const tgl = str(b.tanggalLahir, 10);
                if (tgl && (!/^\d{4}-\d{2}-\d{2}$/.test(tgl) || Number.isNaN(Date.parse(tgl)))) return res.status(400).json({ error: 'Tanggal lahir tidak valid.' });
                prof.tanggal_lahir = nz(tgl);
            }
        }

        if (Object.keys(prof).length === 0 && Object.keys(akunUpd).length === 0) return res.status(400).json({ error: 'Tidak ada data yang diubah.' });

        // email lama yang tetap sama atau email yang dikosongkan tidak perlu kode
        const emailBaru = akunUpd.email && akunUpd.email !== akun.email ? akunUpd.email : '';
        if (emailBaru) {
            const otp = str(b.otp, 10);
            if (!allowed(otp ? emailOtpCheckLimit : emailOtpSendLimit, req, res)) return;
            if (!otp) return await sendOtp(res, emailBaru, 'ganti-email');
            if (!looksLikeOtp(otp)) return res.status(400).json({ error: 'Kode verifikasi harus 6 digit angka.' });
            const cek = await useOtp(supabase, JWT_SECRET, emailBaru, otp);
            if (!cek.ok) return res.status(400).json({ error: OTP_ERRORS[cek.alasan](cek) });
        }

        const now = new Date().toISOString();
        // email disimpan lebih dulu: bila ternyata baru saja dipakai akun lain, tidak ada data yang berubah setengah
        if (Object.keys(akunUpd).length) {
            const { error } = await supabase.from('akun').update({ ...akunUpd, diubah_pada: now }).eq('id', akun.id);
            if (error && error.code === '23505') return res.status(400).json({ error: 'Email sudah dipakai akun lain.' });
            if (error) throw error;
        }
        if (Object.keys(prof).length) {
            const { error } = await supabase.from(isPetugas ? 'petugas' : 'warga').update({ ...prof, diubah_pada: now }).eq('akun_id', akun.id);
            if (error) throw error;
        }
        res.json({ message: 'Profil berhasil diperbarui', user: mapUserOut(await loadAkun(akun.id)) });
    } catch (err) {
        fail(res, err, 'update-profile');
    }
});

// 3b3. Foto profil (warga & petugas, hanya miliknya sendiri). Gambar sudah diperkecil di browser; di sini diperiksa ulang.
const { parseFoto } = require('./foto');
const fotoLimit = rateLimit('foto', 20, 60 * 60 * 1000, req => req.user && req.user.sub);

app.put('/api/users/me/foto', requireAuth, fotoLimit, async (req, res) => {
    try {
        const r = parseFoto(req.body && req.body.foto);
        if (!r.ok) return res.status(400).json({ error: r.error });
        const { error } = await supabase.from('akun').update({ foto: r.dataUrl, diubah_pada: new Date().toISOString() }).eq('id', req.user.sub);
        if (error) throw error;
        const akun = await loadAkun(req.user.sub);
        if (!akun || !akun.aktif) return res.status(401).json({ error: 'Sesi tidak valid.' });
        res.json({ message: 'Foto profil disimpan', user: mapUserOut(akun) });
    } catch (err) {
        fail(res, err, 'foto-put');
    }
});

app.delete('/api/users/me/foto', requireAuth, fotoLimit, async (req, res) => {
    try {
        const { error } = await supabase.from('akun').update({ foto: null, diubah_pada: new Date().toISOString() }).eq('id', req.user.sub);
        if (error) throw error;
        const akun = await loadAkun(req.user.sub);
        if (!akun || !akun.aktif) return res.status(401).json({ error: 'Sesi tidak valid.' });
        res.json({ message: 'Foto profil dihapus', user: mapUserOut(akun) });
    } catch (err) {
        fail(res, err, 'foto-delete');
    }
});

// 3c. Auth: ganti password
app.patch('/api/auth/password', requireAuth, rateLimit('chgpass', 10, 15 * 60 * 1000, req => req.user && req.user.sub), async (req, res) => {
    try {
        const oldPassword = typeof req.body.oldPassword === 'string' ? req.body.oldPassword : '';
        const newPassword = typeof req.body.newPassword === 'string' ? req.body.newPassword : '';
        if (newPassword.length < 8 || newPassword.length > 72) return res.status(400).json({ error: 'Password baru harus 8-72 karakter.' });

        const akun = await loadAkun(req.user.sub);
        if (!akun || !(await bcrypt.compare(oldPassword, akun.password_hash))) return res.status(401).json({ error: 'Password lama salah.' });

        const nowIso = new Date().toISOString();
        const { error } = await supabase.from('akun').update({ password_hash: await bcrypt.hash(newPassword, 10), diubah_pada: nowIso }).eq('id', akun.id);
        if (error) throw error;
        // sesi di perangkat lain ikut diakhiri; perangkat ini mendapat token baru agar tetap masuk
        const revoked = await revokeSessions(akun.id, nowIso);
        res.json({ message: 'Password berhasil diperbarui', token: revoked ? tokenFor(akun, req.user.ing === true) : undefined });
    } catch (err) {
        fail(res, err, 'change-password');
    }
});

// 3c. Lupa password (warga): kirim tautan reset ke email terdaftar.
//     Jawaban SELALU sama, apa pun hasilnya, supaya orang luar tidak bisa menebak NIK/email mana yang terdaftar.
const { RESET_TTL_MIN, newToken, hashToken, looksLikeToken } = require('./reset-token');
const FORGOT_REPLY = { message: 'Jika akun terdaftar dan memiliki email, tautan reset password sudah dikirim. Periksa kotak masuk dan folder spam.' };

app.post('/api/auth/forgot',
    rateLimit('forgot-ip', 10, 60 * 60 * 1000),
    async (req, res, next) => { if (await captcha.passCaptcha(req, res)) next(); },
    rateLimit('forgot-id', 3, 60 * 60 * 1000, req => str(req.body && req.body.identifier, 100).toLowerCase()),
    async (req, res) => {
        try {
            const identifier = str(req.body && req.body.identifier, 100);
            if (!identifier) return res.status(400).json({ error: 'NIK atau email wajib diisi.' });

            const akun = await findAkunForLogin(false, identifier);
            if (!akun || !akun.email) return res.json(FORGOT_REPLY);

            // Alamat tautan tidak boleh diambil dari header Host (bisa dipalsukan untuk membelokkan tautan reset)
            const base = PUBLIC_URL || (process.env.NODE_ENV !== 'production' ? `http://localhost:${PORT}` : '');
            if (!base) {
                console.error('[forgot] PUBLIC_URL belum diisi di .env, tautan reset tidak dikirim.');
                return res.json(FORGOT_REPLY);
            }

            const now = new Date();
            // tautan lama yang belum dipakai dihanguskan: hanya tautan terbaru yang berlaku
            const { error: e1 } = await supabase.from('reset_password').update({ dipakai_pada: now.toISOString() }).eq('akun_id', akun.id).is('dipakai_pada', null);
            if (e1) throw e1;
            const token = newToken();
            const { error: e2 } = await supabase.from('reset_password').insert({
                akun_id: akun.id,
                token_hash: hashToken(token),
                kedaluwarsa: new Date(now.getTime() + RESET_TTL_MIN * 60 * 1000).toISOString()
            });
            if (e2) throw e2;
            // bersih-bersih baris lama (tidak menunggu hasilnya)
            supabase.from('reset_password').delete().lt('kedaluwarsa', new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString()).then(() => { }, () => { });

            const mail = buildResetEmail({ nama: (one(akun.warga) || {}).nama, link: `${base}/#reset-password?token=${token}`, menit: RESET_TTL_MIN });
            res.json(FORGOT_REPLY); // dijawab dulu; pengiriman email tidak memperlambat/menandai hasilnya
            // waitUntil: di Vercel, fungsi tetap hidup sampai email selesai dikirim (di server biasa tidak berpengaruh)
            waitUntil(sendMail({ to: akun.email, ...mail }).catch(err => console.error('[forgot] gagal mengirim email:', err.message)));
        } catch (err) {
            fail(res, err, 'forgot');
        }
    });

// 3d. Pakai tautan reset: ganti password. Token sekali pakai, berlaku 30 menit.
app.post('/api/auth/reset', rateLimit('reset', 10, 15 * 60 * 1000), async (req, res) => {
    try {
        const token = req.body && req.body.token;
        const newPassword = typeof (req.body && req.body.newPassword) === 'string' ? req.body.newPassword : '';
        const BAD_LINK = 'Tautan reset tidak valid atau sudah kedaluwarsa. Silakan minta tautan baru.';
        if (newPassword.length < 8 || newPassword.length > 72) return res.status(400).json({ error: 'Password baru harus 8-72 karakter.' });
        if (!looksLikeToken(token)) return res.status(400).json({ error: BAD_LINK });

        // satu perintah atomik: token hanya bisa "dipakai" sekali walau dikirim bersamaan
        const nowIso = new Date().toISOString();
        const { data: used, error: e1 } = await supabase.from('reset_password')
            .update({ dipakai_pada: nowIso })
            .eq('token_hash', hashToken(token)).is('dipakai_pada', null).gt('kedaluwarsa', nowIso)
            .select('akun_id');
        if (e1) throw e1;
        if (!used || !used.length) return res.status(400).json({ error: BAD_LINK });

        const akunId = used[0].akun_id;
        const { data: changed, error: e2 } = await supabase.from('akun')
            .update({ password_hash: await bcrypt.hash(newPassword, 10), diubah_pada: nowIso })
            .eq('id', akunId).eq('peran', 'warga').eq('aktif', true).select('id');
        if (e2) throw e2;
        if (!changed || !changed.length) return res.status(400).json({ error: BAD_LINK });

        // tautan lain yang masih menggantung untuk akun ini ikut dihanguskan
        await supabase.from('reset_password').update({ dipakai_pada: nowIso }).eq('akun_id', akunId).is('dipakai_pada', null);
        // semua sesi login lama (siapa pun yang sedang masuk dengan password lama) diakhiri
        await revokeSessions(akunId, nowIso);
        res.json({ message: 'Password berhasil diubah. Silakan masuk dengan password baru.' });
    } catch (err) {
        fail(res, err, 'reset');
    }
});

// ------------------------------------------------------------
// Upload berkas persyaratan (Supabase Storage, bucket PRIVAT)
// Klien mengirim isi berkas mentah (bukan base64) dengan header X-File-Name.
// Tipe berkas ditentukan dari ISI berkas (magic bytes), bukan dari header/ekstensi yang bisa dipalsukan.
// Folder di storage = id akun pemilik: <akun_id>/<waktu>-<acak>.<ext>
// ------------------------------------------------------------
const DOC_BUCKET = process.env.STORAGE_BUCKET || 'dokumen';
const MAX_FILE_BYTES = 2 * 1024 * 1024; // 2 MB
const DOC_MIMES = ['image/jpeg', 'image/png', 'application/pdf'];
const STORAGE_PATH_RE = /^[0-9a-f-]{36}\/[A-Za-z0-9._-]{1,100}$/;

function sniffFileType(buf) {
    if (buf.length < 8) return null;
    if (buf[0] === 0xFF && buf[1] === 0xD8 && buf[2] === 0xFF) return { mime: 'image/jpeg', ext: 'jpg' };
    if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]))) return { mime: 'image/png', ext: 'png' };
    if (buf.subarray(0, 5).toString('latin1') === '%PDF-') return { mime: 'application/pdf', ext: 'pdf' };
    return null;
}

async function ensureDocBucket() {
    try {
        const { data } = await supabase.storage.getBucket(DOC_BUCKET);
        if (data) return console.log(`🗂️  Storage bucket "${DOC_BUCKET}" siap (privat).`);
        const { error } = await supabase.storage.createBucket(DOC_BUCKET, { public: false, fileSizeLimit: MAX_FILE_BYTES, allowedMimeTypes: DOC_MIMES });
        if (error) throw error;
        console.log(`🗂️  Storage bucket "${DOC_BUCKET}" dibuat (privat).`);
    } catch (err) {
        console.warn(`⚠️  Tidak bisa menyiapkan bucket "${DOC_BUCKET}": ${err.message}. Upload berkas tidak akan berfungsi sebelum bucket dibuat.`);
    }
}

// Pembersihan berkas yatim terjadwal untuk hosting tanpa proses yang menyala terus (Vercel Cron, lihat vercel.json).
// Hanya bisa dipanggil dengan CRON_SECRET; tanpa variabel itu endpoint ini selalu menolak.
app.get('/api/cron/cleanup', async (req, res) => {
    const secret = process.env.CRON_SECRET || '';
    const given = Buffer.from(req.headers.authorization || '');
    const expected = Buffer.from(`Bearer ${secret}`);
    if (secret.length < 16 || given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) {
        return res.status(401).json({ error: 'Tidak diizinkan.' });
    }
    try {
        const r = await cleanupOrphanUploads(supabase, { bucket: DOC_BUCKET, apply: true });
        res.json({ deleted: r.deleted });
    } catch (err) {
        fail(res, err, 'cron-cleanup');
    }
});

app.post('/api/uploads', requireAuth,
    rateLimit('upload', 60, 60 * 60 * 1000, req => req.user && req.user.sub),
    express.raw({ type: () => true, limit: MAX_FILE_BYTES }),
    async (req, res) => {
        try {
            if (req.user.role !== 'citizen') return res.status(403).json({ error: 'Unggah berkas hanya untuk akun warga.' });
            const buf = req.body;
            if (!Buffer.isBuffer(buf) || buf.length === 0) return res.status(400).json({ error: 'Berkas kosong.' });

            const type = sniffFileType(buf);
            if (!type) return res.status(400).json({ error: 'Format berkas harus JPG, PNG, atau PDF.' });

            let fileName = 'berkas.' + type.ext;
            try { fileName = str(decodeURIComponent(req.headers['x-file-name'] || ''), 150) || fileName; } catch (_) { /* nama tidak valid -> pakai default */ }

            // Nama di storage dibuat server (acak) -> tidak bisa menimpa/menebak berkas lain
            const storagePath = `${req.user.sub}/${Date.now()}-${crypto.randomBytes(8).toString('hex')}.${type.ext}`;
            const { error } = await supabase.storage.from(DOC_BUCKET).upload(storagePath, buf, { contentType: type.mime, upsert: false });
            if (error) throw error;

            res.status(201).json({
                path: storagePath,
                fileName,
                fileType: type.mime,
                fileSize: buf.length < 1024 * 1024 ? `${(buf.length / 1024).toFixed(1)} KB` : `${(buf.length / 1024 / 1024).toFixed(2)} MB`
            });
        } catch (err) {
            fail(res, err, 'upload');
        }
    });

// Tautan sementara (2 menit) untuk melihat berkas. Pemilik: hanya berkasnya sendiri. Petugas: semua.
app.get('/api/files', requireAuth, rateLimit('files', 120, 10 * 60 * 1000, req => req.user && req.user.sub), async (req, res) => {
    try {
        const p = str(req.query.path, 200);
        if (!STORAGE_PATH_RE.test(p)) return res.status(400).json({ error: 'Path berkas tidak valid.' });
        if (req.user.role !== 'admin' && !p.startsWith(req.user.sub + '/')) return res.status(403).json({ error: 'Anda tidak berhak melihat berkas ini.' });

        const { data, error } = await supabase.storage.from(DOC_BUCKET).createSignedUrl(p, 120);
        if (error || !data) return res.status(404).json({ error: 'Berkas tidak ditemukan.' });
        res.json({ url: data.signedUrl });
    } catch (err) {
        fail(res, err, 'file-url');
    }
});

// 4. Katalog jenis surat (publik)
app.get('/api/letter-types', async (req, res) => {
    try {
        const { data: types, error } = await supabase.from('jenis_surat').select('*').eq('aktif', true).order('dibuat_pada', { ascending: true });
        if (error) throw error;
        res.json(types.map(mapLetterTypeOut));
    } catch (err) {
        fail(res, err, 'letter-types');
    }
});

// ------------------------------------------------------------
// Pengajuan. Selalu dibaca beserta lampiran & riwayatnya (satu kueri).
// ------------------------------------------------------------
const PENGAJUAN_SELECT = '*, lampiran_pengajuan(*), riwayat_pengajuan(*)';

async function loadPengajuan(id) {
    const { data, error } = await supabase.from('pengajuan').select(PENGAJUAN_SELECT).eq('id', id).maybeSingle();
    if (error) throw error;
    return data;
}

// 5. Daftar pengajuan. Warga -> hanya milik sendiri (warga_id dari token). Petugas -> semua.
app.get('/api/applications', requireAuth, async (req, res) => {
    try {
        let query = supabase.from('pengajuan').select(PENGAJUAN_SELECT).order('dibuat_pada', { ascending: false });
        if (req.user.role === 'admin') {
            if (req.query.status) query = query.eq('status', String(req.query.status));
        } else {
            if (!req.user.wid) return res.status(401).json({ error: 'Sesi tidak valid. Silakan login ulang.' });
            query = query.eq('warga_id', req.user.wid);
        }
        const { data, error } = await query;
        if (error) throw error;
        res.json((data || []).map(withUploadedDocs));
    } catch (err) {
        fail(res, err, 'list-applications');
    }
});

// 6. Detail / pelacakan via nomor resi.
//    Publik (cek resi) hanya melihat data terbatas; pemilik & petugas melihat lengkap.
app.get('/api/applications/:id', async (req, res) => {
    try {
        const row = await loadPengajuan(req.params.id);
        if (!row) return res.status(404).json({ error: 'Resi permohonan tidak ditemukan.' });

        const u = req.user;
        const isOwner = u && u.wid && row.warga_id === u.wid;
        if (u && (u.role === 'admin' || isOwner)) return res.json(withUploadedDocs(row));

        const out = mapPengajuanOut(row);
        res.json({
            id: out.id,
            letterTitle: out.letterTitle,
            status: out.status,
            timeline: out.timeline,
            createdAt: out.createdAt,
            updatedAt: out.updatedAt,
            applicant: { nama: out.applicant.nama, nik: maskNik(out.applicant.nik) }
        });
    } catch (err) {
        fail(res, err, 'application-detail');
    }
});

// 7. Ajukan baru (hanya warga yang login). Pengajuan + lampiran + riwayat awal disimpan dalam satu transaksi.
app.post('/api/applications', requireAuth, rateLimit('create-app', 30, 60 * 60 * 1000, req => req.user && req.user.sub), async (req, res) => {
    try {
        if (req.user.role !== 'citizen') return res.status(403).json({ error: 'Pengajuan hanya dapat dilakukan oleh akun warga.' });

        const letterTitle = str(req.body.letterTitle, 150);
        if (!letterTitle) return res.status(400).json({ error: 'Jenis surat wajib diisi.' });

        // Identitas pemohon diambil dari data warga di database, bukan dari input klien.
        const akun = await loadAkun(req.user.sub);
        const w = akun && one(akun.warga);
        if (!akun || !akun.aktif || !w) return res.status(401).json({ error: 'Sesi tidak valid.' });

        // Hanya no. HP dan alamat yang boleh diganti khusus untuk pengajuan ini.
        const extra = req.body.applicant && typeof req.body.applicant === 'object' ? req.body.applicant : {};
        const dataPemohon = {
            nama: w.nama,
            nik: w.nik,
            email: akun.email || '',
            noHp: str(extra.noHp, 20) || w.no_hp || '',
            tempatLahir: w.tempat_lahir || '',
            tanggalLahir: w.tanggal_lahir || '',
            jenisKelamin: w.jenis_kelamin || '',
            agama: w.agama || '',
            pekerjaan: w.pekerjaan || '',
            alamat: str(extra.alamat, 300) || w.alamat || '',
            rt: w.rt || '',
            rw: w.rw || ''
        };

        const formData = req.body.formData && typeof req.body.formData === 'object' && !Array.isArray(req.body.formData) ? req.body.formData : {};
        const dataForm = {};
        Object.keys(formData).slice(0, 50).forEach(k => { dataForm[str(k, 60)] = str(String(formData[k] ?? ''), 1000); });

        const uploadedDocs = Array.isArray(req.body.uploadedDocs) ? req.body.uploadedDocs.slice(0, 15) : [];
        const lampiran = uploadedDocs.map(d => {
            // Berkas hanya sah jika berada di folder milik pemohon sendiri (hasil POST /api/uploads).
            const p = str(d.path, 200);
            const ownPath = STORAGE_PATH_RE.test(p) && p.startsWith(req.user.sub + '/') ? p : '';
            return {
                nama_persyaratan: str(d.type, 100),
                nama_berkas: str(d.fileName, 150),
                ukuran: str(String(d.fileSize || ''), 20),
                tipe_mime: DOC_MIMES.includes(d.fileType) ? d.fileType : '',
                path_storage: ownPath
            };
        });

        const yearMonth = new Date().toISOString().slice(0, 7).replace('-', '');
        const kode = str(req.body.letterTypeCode || req.body.letterTypeId, 60) || 'umum';

        let newId = null, lastErr = null;
        for (let attempt = 0; attempt < 4 && !newId; attempt++) {
            const id = `SRT-${yearMonth}-${crypto.randomInt(100000, 1000000)}`;
            const { error } = await supabase.rpc('buat_pengajuan', {
                p_id: id, p_warga_id: w.id, p_kode: kode, p_judul: letterTitle,
                p_data_pemohon: dataPemohon, p_data_form: dataForm, p_lampiran: lampiran
            });
            if (error && error.code === '23505') { lastErr = error; continue; } // bentrok nomor resi -> coba lagi
            if (error) throw error;
            newId = id;
        }
        if (!newId) throw lastErr || new Error('Gagal membuat nomor resi');

        res.status(201).json({ message: 'Permohonan berhasil diajukan', application: withUploadedDocs(await loadPengajuan(newId)) });
    } catch (err) {
        fail(res, err, 'create-application');
    }
});

// 8. Petugas: ubah status (Proses / Setujui / Tolak / Revisi). Status + riwayat diubah dalam satu transaksi.
const ADMIN_STATUSES = ['processing', 'approved', 'rejected', 'revision'];
app.patch('/api/applications/:id/status', requireAdmin, async (req, res) => {
    try {
        const status = str(req.body.status, 20);
        if (!ADMIN_STATUSES.includes(status)) return res.status(400).json({ error: 'Status tidak valid.' });
        const catatan = str(req.body.rejectionNote, 500);
        const requestedNumber = str(req.body.letterNumber, 100);

        const { data: current, error: fetchErr } = await supabase.from('pengajuan').select('id, status').eq('id', req.params.id).maybeSingle();
        if (fetchErr) throw fetchErr;
        if (!current) return res.status(404).json({ error: 'Permohonan tidak ditemukan' });
        if (current.status === 'approved') return res.status(409).json({ error: 'Surat sudah terbit dan tidak dapat diubah lagi.' });

        const akun = await loadAkun(req.user.sub);
        const petugas = akun && one(akun.petugas);
        if (!akun || !akun.aktif || !petugas) return res.status(401).json({ error: 'Sesi tidak valid.' });

        let nomorSurat = null, kodeQr = null, ttd = null;
        if (status === 'approved') {
            ttd = camat(); // selalu Camat, bukan akun admin yang menekan "Setujui"
            nomorSurat = requestedNumber;
            if (!nomorSurat) {
                // Urutan dari sequence database (atomik, anti-bentrok). Jika fungsi belum ada -> fallback hitung baris.
                let seq = null;
                const rpc = await supabase.rpc('nomor_urut_surat');
                if (!rpc.error && Number.isInteger(rpc.data)) seq = rpc.data;
                if (seq === null) {
                    const { count } = await supabase.from('pengajuan').select('*', { count: 'exact', head: true }).not('nomor_surat', 'is', null);
                    seq = (count || 0) + 1;
                }
                const { mm, yyyy } = monthYearWita();
                nomorSurat = `B-${seq}/KC.SS/000/${mm}/${yyyy}`;
            }
            kodeQr = crypto.randomBytes(8).toString('hex');
        }

        const { error } = await supabase.rpc('ubah_status_pengajuan', {
            p_id: req.params.id,
            p_status: status,
            p_catatan: catatan || null,
            p_petugas_id: petugas.id,
            p_nomor_surat: nomorSurat,
            p_ditandatangani_oleh: ttd ? ttd.nama : null,
            p_kode_qr: kodeQr,
            ...(ttd ? { p_nip_penandatangan: ttd.nip || null } : {}) // perlu migrasi 006
        });
        if (error) {
            const msg = `${error.message || ''}`;
            if (msg.includes('SURAT_SUDAH_TERBIT')) return res.status(409).json({ error: 'Surat sudah terbit dan tidak dapat diubah lagi.' });
            if (msg.includes('PENGAJUAN_TIDAK_ADA')) return res.status(404).json({ error: 'Permohonan tidak ditemukan' });
            if (error.code === '23505') return res.status(409).json({ error: `Nomor surat ${nomorSurat} sudah dipakai.` });
            throw error;
        }

        res.json({ message: 'Status berhasil diperbarui', application: withUploadedDocs(await loadPengajuan(req.params.id)) });
    } catch (err) {
        fail(res, err, 'update-status');
    }
});

// 9. Publik: cek keaslian surat via No. Resi / Nomor Surat / kode QR
async function verifyHandler(req, res) {
    try {
        const code = str(req.query.code || req.params.hashOrId, 100);
        if (!code) return res.status(400).json({ isValid: false, message: 'Kode verifikasi wajib diisi.' });

        let row = null;
        for (const col of ['id', 'kode_qr', 'nomor_surat']) {
            const { data } = await supabase.from('pengajuan').select('*').eq(col, code).eq('status', 'approved').maybeSingle();
            if (data) { row = data; break; }
        }
        if (!row) return res.json({ isValid: false, message: 'Dokumen tidak ditemukan atau belum disetujui.' });

        const pemohon = row.data_pemohon || {};
        res.json({
            isValid: true,
            trackingId: row.id,
            letterNumber: row.nomor_surat,
            letterTitle: row.judul_surat,
            applicantName: pemohon.nama,
            applicantNik: maskNik(pemohon.nik),
            letterDate: fmtDate(row.tanggal_terbit),
            signedBy: row.ditandatangani_oleh
        });
    } catch (err) {
        fail(res, err, 'verify');
    }
}
app.get('/api/verify', rateLimit('verify', 60, 10 * 60 * 1000), verifyHandler);
app.get('/api/verify/:hashOrId', rateLimit('verify', 60, 10 * 60 * 1000), verifyHandler);

// API yang tidak dikenal -> JSON 404 (bukan HTML)
app.use('/api', (req, res) => res.status(404).json({ error: 'Endpoint tidak ditemukan.' }));

// Error handler terakhir: JSON rusak / terlalu besar -> respons bersih, tanpa stack trace
app.use((err, req, res, next) => {
    if (err && err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Format data tidak valid.' });
    if (err && err.type === 'entity.too.large') return res.status(413).json({ error: 'Data terlalu besar.' });
    console.error('[UNHANDLED]', err && err.message ? err.message : err);
    res.status(500).json({ error: 'Terjadi kesalahan pada server.' });
});

// ============================================================
// Pemetaan baris database -> bentuk JSON yang dipakai frontend
// (kontrak API ke browser tetap sama seperti sebelum tabel dipisah)
// ============================================================

function mapUserOut(akun) {
    if (!akun) return akun;
    const w = one(akun.warga), p = one(akun.petugas);
    const isPetugas = akun.peran === 'petugas';
    const prof = (isPetugas ? p : w) || {};
    return {
        id: akun.id,
        role: isPetugas ? 'admin' : 'citizen',
        nik: w ? w.nik : '',
        nip: p ? p.nip : '',
        nama: prof.nama,
        email: akun.email,
        noHp: prof.no_hp,
        tempatLahir: w ? w.tempat_lahir : null,
        tanggalLahir: w ? w.tanggal_lahir : null,
        jenisKelamin: w ? w.jenis_kelamin : null,
        agama: w ? w.agama : null,
        pekerjaan: isPetugas ? (p ? p.jabatan : null) : (w ? w.pekerjaan : null), // UI memakai "pekerjaan" juga untuk jabatan petugas
        jabatan: p ? p.jabatan : null,
        alamat: prof.alamat,
        rt: w ? w.rt : null,
        rw: w ? w.rw : null,
        isVerifiedNik: w ? w.nik_terverifikasi : false,
        foto: akun.foto || '',
        createdAt: akun.dibuat_pada,
        updatedAt: akun.diubah_pada
        // password_hash sengaja TIDAK pernah dikembalikan
    };
}

function mapLetterTypeOut(j) {
    if (!j) return j;
    return {
        id: j.id,
        code: j.kode,
        title: j.judul,
        category: j.kategori,
        description: j.deskripsi,
        estTime: j.estimasi_waktu,
        icon: j.ikon,
        badgeColor: j.warna,
        requirements: j.persyaratan || [],
        fields: j.isian_form || [],
        createdAt: j.dibuat_pada,
        updatedAt: j.diubah_pada
    };
}

const byId = (a, b) => Number(a.id) - Number(b.id);

function mapPengajuanOut(p) {
    if (!p) return p;
    return {
        id: p.id,
        letterTypeCode: p.kode_jenis,
        letterTitle: p.judul_surat,
        applicant: p.data_pemohon || {},
        formData: p.data_form || {},
        attachments: (p.lampiran_pengajuan || []).slice().sort(byId).map(l => ({
            reqName: l.nama_persyaratan || '',
            fileName: l.nama_berkas || '',
            fileSize: l.ukuran || '',
            fileType: l.tipe_mime || '',
            storagePath: l.path_storage || '',
            uploadedAt: fmtDateTime(l.diunggah_pada)
        })),
        status: p.status,
        rejectionNote: p.catatan_petugas,
        letterNumber: p.nomor_surat,
        letterDate: fmtDate(p.tanggal_terbit),
        signedBy: p.ditandatangani_oleh,
        signerNip: p.nip_penandatangan,
        qrCodeHash: p.kode_qr,
        timeline: (p.riwayat_pengajuan || []).slice().sort(byId).map(r => ({
            step: r.langkah,
            time: fmtDateTime(r.waktu),
            at: r.waktu, // waktu ISO (untuk urutan notifikasi)
            status: r.status_langkah,
            note: r.catatan || ''
        })),
        createdAt: p.dibuat_pada,
        updatedAt: p.diubah_pada
    };
}

// mapPengajuanOut + uploadedDocs (format yang dipakai frontend)
function withUploadedDocs(p) {
    const obj = mapPengajuanOut(p);
    obj.uploadedDocs = (obj.attachments || []).map(d => ({
        type: d.reqName || '',
        fileName: d.fileName || '',
        fileSize: d.fileSize || '',
        path: d.storagePath || '',
        url: ''
    }));
    return obj;
}

// Start Server (hanya jika dijalankan langsung; di Vercel aplikasi diimpor oleh api/index.js)
module.exports = app;
if (require.main === module) app.listen(PORT, () => {
    console.log(`✅ E-Surat Express Backend running on http://localhost:${PORT}`);
    console.log(`📦 Database: Supabase (PostgreSQL)`);
    console.log(`🔗 Supabase URL: ${process.env.SUPABASE_URL || '(not set)'}`);
    if (isValidUrl(process.env.SUPABASE_URL) && supabaseKey) {
        // Periksa struktur database saat start, supaya masalahnya langsung terlihat di terminal.
        supabase.from('akun').select('id').limit(1).then(({ error }) => {
            if (error) {
                console.error(`\n❌ Struktur database belum sesuai: ${error.message}`);
                console.error('   -> Jalankan database/schema.sql di Supabase SQL Editor, lalu "npm run seed", lalu mulai ulang server.\n');
            } else {
                console.log('🗄️  Struktur database OK (tabel akun, warga, petugas, pengajuan, ...).');
            }
        });
        ensureDocBucket();

        // Bersihkan berkas yatim (diunggah tapi pengajuan tidak jadi dikirim): 2 menit setelah start, lalu tiap 6 jam.
        const runCleanup = () => cleanupOrphanUploads(supabase, { bucket: DOC_BUCKET, apply: true })
            .then(r => { if (r.deleted) console.log(`🧹 ${r.deleted} berkas yatim dihapus dari storage.`); })
            .catch(err => console.warn(`🧹 Pembersihan berkas dilewati: ${err.message}`));
        setTimeout(runCleanup, 2 * 60 * 1000).unref();
        setInterval(runCleanup, 6 * 60 * 60 * 1000).unref();
    }
});
