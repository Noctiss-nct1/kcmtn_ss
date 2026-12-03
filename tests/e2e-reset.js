/**
 * UJI END-TO-END reset password + pencabutan sesi pada database ASLI (menulis lalu membersihkan dirinya sendiri).
 *
 * Syarat: database/schema.sql + migrasi 001, 002 & 005 sudah dijalankan. Jalankan:  npm run test:e2e-reset
 * - Data uji: NIK berawalan 99990000 dan email @example.test (bukan data nyata), SELALU dihapus di akhir.
 * - Server uji dijalankan sendiri dengan penyedia email DIKOSONGKAN: tidak ada email sungguhan yang terkirim
 *   (isi email dicetak ke keluaran server, dari situ tautan reset diambil).
 */
const { spawn } = require('child_process');
const crypto = require('crypto');
const path = require('path');
const root = path.join(__dirname, '..');
require('dotenv').config({ path: path.join(root, '.env') });
const bcrypt = require('bcryptjs');
const { createClient } = require('@supabase/supabase-js');

const PORT = 5058;
const B = `http://localhost:${PORT}/api`;
const NIK = { a: '9999000000000011', b: '9999000000000012' };
const MAIL_A = 'e2e-reset-a@example.test';
const PASS0 = 'E2e-Reset-Awal-1', PASS1 = 'E2e-Reset-Baru-2', PASS2 = 'E2e-Ganti-Pass-3';
const sb = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SECRET_KEY, { auth: { persistSession: false } });

let fails = 0, server = null, out = '';
const check = (label, ok, extra = '') => { if (!ok) fails++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${!ok && extra ? '   -> ' + extra : ''}`); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function api(method, p, { token, body } = {}) {
    const r = await fetch(B + p, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) }, body: body ? JSON.stringify(body) : undefined });
    let j = null; try { j = await r.json(); } catch (_) { }
    return { s: r.status, j };
}
const links = () => [...out.matchAll(/#reset-password\?token=([A-Za-z0-9_-]{43})/g)].map(m => m[1]);
const sha = t => crypto.createHash('sha256').update(t).digest('hex');
// daftar dengan email: minta kode, ambil dari keluaran server (mode dev tidak mengirim email), lalu daftar
async function daftarEmail(body) {
    const sebelum = out.length;
    const minta = await api('POST', '/auth/register', { body });
    if (minta.s !== 202) return minta;
    await sleep(300);
    const kode = (/Kode verifikasi: (\d{6})/.exec(out.slice(sebelum)) || [])[1];
    return api('POST', '/auth/register', { body: { ...body, otp: kode } });
}
const login = (nik, pass) => api('POST', '/auth/login', { body: { identifier: nik, password: pass, role: 'citizen' } });

async function preflight() {
    for (const [t, c] of [['reset_password', 'token_hash'], ['akun', 'sesi_sah_sejak'], ['otp_email', 'kode_hash']]) {
        const { error } = await sb.from(t).select(c).limit(1);
        if (error) { console.log(`\nDATABASE BELUM SIAP: ${t}.${c} tidak ada (${error.message}).\nJalankan database/migrations/001, 002, dan 005 di Supabase SQL Editor, lalu ulangi.`); return false; }
    }
    return true;
}

async function cleanup() {
    console.log('\n-- membersihkan data uji --');
    await sb.from('otp_email').delete().eq('email', MAIL_A);
    const { data: wr } = await sb.from('warga').select('akun_id').in('nik', Object.values(NIK));
    const ids = (wr || []).map(w => w.akun_id);
    if (ids.length) await sb.from('akun').delete().in('id', ids); // warga & reset_password ikut terhapus (CASCADE)
    const akun = ids.length ? (await sb.from('akun').select('*', { count: 'exact', head: true }).in('id', ids)).count : 0;
    const warga = (await sb.from('warga').select('*', { count: 'exact', head: true }).in('nik', Object.values(NIK))).count;
    const reset = ids.length ? (await sb.from('reset_password').select('*', { count: 'exact', head: true }).in('akun_id', ids)).count : 0;
    const mail = (await sb.from('akun').select('*', { count: 'exact', head: true }).eq('email', MAIL_A)).count;
    console.log(`sisa data uji -> ${JSON.stringify({ akun, warga, reset_password: reset, email: mail })} (semua harus 0)`);
    if (akun || warga || reset || mail) fails++;
}

(async () => {
    if (!(await preflight())) { process.exitCode = 2; return; }
    await cleanup(); // sisa dari proses yang pernah terhenti
    server = spawn(process.execPath, ['backend/server.js'], {
        cwd: root, stdio: ['ignore', 'pipe', 'pipe'],
        env: { ...process.env, PORT: String(PORT), JWT_SECRET: crypto.randomBytes(32).toString('hex'), NODE_ENV: 'development', SESSION_CACHE_MS: '0', TURNSTILE_SITE_KEY: '', TURNSTILE_SECRET_KEY: '', BREVO_API_KEY: '', RESEND_API_KEY: '', MAIL_FROM: '' }
    });
    server.stdout.on('data', d => { out += d; }); server.stderr.on('data', d => { out += d; });
    for (let i = 0; i < 40; i++) { await sleep(400); try { if ((await fetch(B + '/health')).ok) break; } catch (_) { } }

    try {
        const regA = await daftarEmail({ nik: NIK.a, nama: 'Warga Uji Reset A', email: MAIL_A, noHp: '081200000011', password: PASS0 });
        const regB = await api('POST', '/auth/register', { body: { nik: NIK.b, nama: 'Warga Uji Reset B', noHp: '081200000012', password: PASS0 } });
        check('daftar 2 akun uji (A ber-email, B tanpa email)', regA.s === 201 && regB.s === 201, JSON.stringify([regA.j, regB.j]));
        const akunA = regA.j.user.id;
        const sessionLama = regA.j.token;
        check('sesi awal sah', (await api('GET', '/auth/me', { token: sessionLama })).s === 200);

        // ---- lupa password ----
        const f1 = await api('POST', '/auth/forgot', { body: { identifier: NIK.a } });
        const fNone = await api('POST', '/auth/forgot', { body: { identifier: '9999000000000099' } });
        const fB = await api('POST', '/auth/forgot', { body: { identifier: NIK.b } });
        await sleep(300);
        check('jawaban forgot identik untuk akun ada / tak ada / tanpa email', f1.s === 200 && JSON.stringify(fNone) === JSON.stringify(f1) && JSON.stringify(fB) === JSON.stringify(f1));
        check('hanya 1 email "terkirim" (untuk A)', links().length === 1, 'jumlah=' + links().length);
        const t1 = links()[0];
        const { data: rows1 } = await sb.from('reset_password').select('*').eq('akun_id', akunA);
        check('database: 1 baris, yang tersimpan HASH (64 hex), bukan token', rows1.length === 1 && rows1[0].token_hash === sha(t1) && rows1[0].token_hash !== t1 && !rows1[0].dipakai_pada);
        const ttl = (new Date(rows1[0].kedaluwarsa) - Date.now()) / 60000;
        check('masa berlaku tercatat ~30 menit (timestamptz sungguhan)', ttl > 28 && ttl <= 30.1, ttl.toFixed(2) + ' menit');
        const { data: rowsB } = await sb.from('reset_password').select('id').eq('akun_id', regB.j.user.id);
        check('akun tanpa email tidak dibuatkan token', rowsB.length === 0);

        // ---- tautan kedua menghanguskan yang pertama ----
        await api('POST', '/auth/forgot', { body: { identifier: MAIL_A } });
        await sleep(300);
        const t2 = links()[1];
        check('permintaan kedua (lewat email) menghasilkan tautan baru', !!t2 && t2 !== t1);
        const old = await api('POST', '/auth/reset', { body: { token: t1, newPassword: PASS1 } });
        check('tautan pertama ditolak (hangus)', old.s === 400, JSON.stringify(old));

        // ---- validasi ----
        check('password pendek ditolak', (await api('POST', '/auth/reset', { body: { token: t2, newPassword: 'pendek' } })).s === 400);
        check('token tak dikenal ditolak', (await api('POST', '/auth/reset', { body: { token: 'Q'.repeat(43), newPassword: PASS1 } })).s === 400);
        check('password lama masih berlaku setelah percobaan gagal', (await login(NIK.a, PASS0)).s === 200);

        // ---- reset sukses (2 permintaan serentak, token sama) ----
        await sleep(1100); // token baru nanti terbit setelah detik pencabutan
        const [r1, r2] = await Promise.all([
            api('POST', '/auth/reset', { body: { token: t2, newPassword: PASS1 } }),
            api('POST', '/auth/reset', { body: { token: t2, newPassword: 'E2e-Serentak-9' } })
        ]);
        check('dua permintaan serentak: tepat satu yang berhasil', [r1.s, r2.s].sort().join() === '200,400', `${r1.s},${r2.s}`);
        const finalPass = r1.s === 200 ? PASS1 : 'E2e-Serentak-9';
        const { data: akunRow } = await sb.from('akun').select('password_hash, sesi_sah_sejak').eq('id', akunA).single();
        check('database: password_hash baru cocok, sesi_sah_sejak terisi', await bcrypt.compare(finalPass, akunRow.password_hash) && !!akunRow.sesi_sah_sejak, JSON.stringify(akunRow.sesi_sah_sejak));
        const { data: rows2 } = await sb.from('reset_password').select('dipakai_pada').eq('akun_id', akunA);
        check('database: semua token akun ini sudah ditandai terpakai', rows2.every(r => !!r.dipakai_pada));

        check('SESI LAMA dicabut (401)', (await api('GET', '/auth/me', { token: sessionLama })).s === 401);
        check('password awal tidak lagi berlaku', (await login(NIK.a, PASS0)).s === 401);
        const baru = await login(NIK.a, finalPass);
        check('login dengan password baru berhasil & sesinya sah', baru.s === 200 && (await api('GET', '/auth/me', { token: baru.j.token })).s === 200);
        check('tautan tidak bisa dipakai ulang', (await api('POST', '/auth/reset', { body: { token: t2, newPassword: 'E2e-Ulang-7' } })).s === 400);
        const sessB = await api('GET', '/auth/me', { token: regB.j.token });
        check('akun lain (B) tidak ikut tercabut', sessB.s === 200);

        // ---- kedaluwarsa (dimajukan lewat DB) ----
        await api('POST', '/auth/forgot', { body: { identifier: NIK.a } });
        await sleep(300);
        const t3 = links()[2];
        await sb.from('reset_password').update({ kedaluwarsa: new Date(Date.now() - 60000).toISOString() }).eq('akun_id', akunA);
        const exp = await api('POST', '/auth/reset', { body: { token: t3, newPassword: 'E2e-Telat-5' } });
        check('tautan kedaluwarsa ditolak', exp.s === 400 && /kedaluwarsa/.test(exp.j.error), JSON.stringify(exp));
        check('password tidak berubah oleh tautan kedaluwarsa', (await login(NIK.a, finalPass)).s === 200);

        // ---- ganti password dari Pengaturan ----
        await sleep(1100);
        const devA = (await login(NIK.a, finalPass)).j.token, devB = (await login(NIK.a, finalPass)).j.token;
        await sleep(1100);
        const wrong = await api('PATCH', '/auth/password', { token: devA, body: { oldPassword: 'salah-banget', newPassword: PASS2 } });
        check('password lama salah -> 401 & sesi tidak dicabut', wrong.s === 401 && (await api('GET', '/auth/me', { token: devA })).s === 200);
        const chg = await api('PATCH', '/auth/password', { token: devA, body: { oldPassword: finalPass, newPassword: PASS2 } });
        check('ganti password sukses & server memberi token baru', chg.s === 200 && !!chg.j.token, JSON.stringify(chg.j));
        check('token baru sah; token lama & perangkat lain dicabut', (await api('GET', '/auth/me', { token: chg.j.token })).s === 200 && (await api('GET', '/auth/me', { token: devA })).s === 401 && (await api('GET', '/auth/me', { token: devB })).s === 401);

        // ---- akun diblokir ----
        const sebelum = (await login(NIK.a, PASS2)).j.token;
        await sb.from('akun').update({ aktif: false }).eq('id', akunA);
        check('akun diblokir: token yang masih berlaku langsung ditolak', (await api('GET', '/auth/me', { token: sebelum })).s === 401);
        check('akun diblokir tidak bisa login', (await login(NIK.a, PASS2)).s === 401);
    } catch (e) {
        fails++; console.log('FAIL  galat tak terduga:', e.message);
    } finally {
        if (server) server.kill();
        await cleanup();
        console.log(fails ? `\n${fails} PENGUJIAN GAGAL` : '\nSEMUA LULUS');
        process.exitCode = fails ? 1 : 0;
    }
})();
