/**
 * UJI END-TO-END (menulis ke database ASLI lalu menghapus datanya sendiri).
 *
 * Syarat: database/schema.sql sudah dijalankan. Jalankan:  npm run test:e2e
 * Data uji memakai NIK berawalan 99990000 (bukan NIK nyata) dan NIP "E2E-ADMIN"; SELALU dibersihkan
 * di akhir (akun, warga, petugas, pengajuan, berkas storage) — walau ada pengujian yang gagal.
 */
const { spawn } = require('child_process');
const crypto = require('crypto');
const path = require('path');
const root = path.join(__dirname, '..');
require('dotenv').config({ path: path.join(root, '.env') });
const bcrypt = require('bcryptjs');
const { createClient } = require('@supabase/supabase-js');

const PORT = 5059;
const B = `http://localhost:${PORT}/api`;
const NIK = { a: '9999000000000002', b: '9999000000000003', x: '9999000000000009' };
const NIP = 'E2E-ADMIN';
const PASS = 'E2e-Test-Pass-1', PASS2 = 'E2e-New-Pass-2';
const sb = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SECRET_KEY, { auth: { persistSession: false } });
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]), crypto.randomBytes(48)]);

let fails = 0, server = null, out = '';
const check = (label, ok, extra = '') => { if (!ok) fails++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${!ok && extra ? '   -> ' + extra : ''}`); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function api(method, p, { token, body, raw, headers } = {}) {
    const h = { ...(raw ? {} : { 'Content-Type': 'application/json' }), ...headers };
    if (token) h.Authorization = 'Bearer ' + token;
    const r = await fetch(B + p, { method, headers: h, body: raw || (body ? JSON.stringify(body) : undefined) });
    let j = null; try { j = await r.json(); } catch (_) { }
    return { s: r.status, j };
}
// daftar / ganti email: minta kode, ambil dari keluaran server (mode dev tidak mengirim email), lalu kirim ulang dengan kode
async function denganOtp(method, p, opts) {
    const sebelum = out.length;
    const minta = await api(method, p, opts);
    if (minta.s !== 202) return minta;
    await sleep(300);
    const kode = (/Kode verifikasi: (\d{6})/.exec(out.slice(sebelum)) || [])[1];
    return api(method, p, { ...opts, body: { ...opts.body, otp: kode } });
}
const count = async (table, col, val) => (await sb.from(table).select('*', { count: 'exact', head: true }).eq(col, val)).count;

async function preflight() {
    const need = {
        akun: ['peran', 'password_hash', 'aktif', 'terakhir_login'],
        warga: ['akun_id', 'nik', 'nama'],
        petugas: ['akun_id', 'nip', 'nama'],
        jenis_surat: ['kode'],
        pengajuan: ['warga_id', 'data_pemohon', 'nomor_surat', 'kode_qr'],
        lampiran_pengajuan: ['pengajuan_id', 'path_storage'],
        riwayat_pengajuan: ['pengajuan_id', 'langkah'],
        otp_email: ['email', 'kode_hash', 'percobaan']
    };
    for (const [t, cols] of Object.entries(need)) {
        for (const c of cols) {
            const { error } = await sb.from(t).select(c).limit(1);
            if (error) {
                console.log(`\nDATABASE BELUM SIAP: kolom ${t}.${c} tidak ada (${error.message}).`);
                console.log('Jalankan database/schema.sql di Supabase SQL Editor terlebih dahulu, lalu ulangi.');
                return false;
            }
        }
    }
    return true;
}

async function cleanup() {
    console.log('\n-- membersihkan data uji --');
    await sb.from('otp_email').delete().like('email', 'e2e-%@example.test');
    const { data: wr } = await sb.from('warga').select('id, akun_id').in('nik', Object.values(NIK));
    const { data: pt } = await sb.from('petugas').select('id, akun_id').eq('nip', NIP);
    const wids = (wr || []).map(w => w.id);
    if (wids.length) await sb.from('pengajuan').delete().in('warga_id', wids); // lampiran & riwayat ikut terhapus (CASCADE)
    for (const w of wr || []) {
        const { data: files } = await sb.storage.from('dokumen').list(w.akun_id);
        if (files && files.length) await sb.storage.from('dokumen').remove(files.map(f => `${w.akun_id}/${f.name}`));
    }
    const akunIds = [...(wr || []), ...(pt || [])].map(x => x.akun_id);
    if (akunIds.length) await sb.from('akun').delete().in('id', akunIds); // warga/petugas ikut terhapus (CASCADE)
    const left = {
        akun: akunIds.length ? (await sb.from('akun').select('*', { count: 'exact', head: true }).in('id', akunIds)).count : 0,
        warga: (await sb.from('warga').select('*', { count: 'exact', head: true }).in('nik', Object.values(NIK))).count,
        petugas: await count('petugas', 'nip', NIP),
        pengajuan: wids.length ? (await sb.from('pengajuan').select('*', { count: 'exact', head: true }).in('warga_id', wids)).count : 0
    };
    console.log(`sisa data uji -> ${JSON.stringify(left)} (semua harus 0)`);
}

(async () => {
    if (!(await preflight())) { process.exitCode = 2; return; }
    await cleanup(); // sisa dari proses yang pernah terhenti
    server = spawn(process.execPath, ['backend/server.js'], { cwd: root, env: { ...process.env, PORT: String(PORT), JWT_SECRET: crypto.randomBytes(32).toString('hex'), NODE_ENV: 'development', TURNSTILE_SITE_KEY: '', TURNSTILE_SECRET_KEY: '', BREVO_API_KEY: '', RESEND_API_KEY: '', MAIL_FROM: '' }, stdio: ['ignore', 'pipe', 'pipe'] });
    server.stdout.on('data', d => { out += d; }); server.stderr.on('data', d => { out += d; });
    for (let i = 0; i < 30; i++) { await sleep(400); try { if ((await fetch(B + '/health')).ok) break; } catch (_) { } }

    try {
        // ---- akun petugas (dibuat langsung di DB; tidak ada endpoint publik untuk membuat petugas) ----
        const { data: akunAdm, error: e1 } = await sb.from('akun').insert({ peran: 'petugas', password_hash: await bcrypt.hash(PASS, 10) }).select('id').single();
        if (e1) throw new Error('buat akun petugas: ' + e1.message);
        const { error: e2 } = await sb.from('petugas').insert({ akun_id: akunAdm.id, nip: NIP, nama: 'Petugas Uji E2E', jabatan: 'Penguji' });
        if (e2) throw new Error('buat petugas: ' + e2.message);

        // ---- registrasi: akun + warga tercipta bersamaan ----
        const regA = await denganOtp('POST', '/auth/register', { body: { nik: NIK.a, nama: 'Warga Uji A', email: 'e2e-a@example.test', noHp: '081200000001', password: PASS } });
        check('Registrasi warga A (email + kode OTP) -> 201 + token', regA.s === 201 && regA.j.token, JSON.stringify(regA.j));
        check('Respons registrasi TIDAK memuat password/hash', regA.j && !/password|hash/i.test(JSON.stringify(regA.j)));
        const { data: wA } = await sb.from('warga').select('id, akun_id, nama').eq('nik', NIK.a).single();
        const { data: aA } = await sb.from('akun').select('peran, password_hash, aktif, email').eq('id', wA.akun_id).single();
        check('Data tersimpan di tabel akun (peran=warga, hash bcrypt) DAN tabel warga', aA.peran === 'warga' && aA.password_hash.startsWith('$2') && wA.nama === 'Warga Uji A');
        check('Email disimpan huruf kecil di akun', aA.email === 'e2e-a@example.test');
        check('Registrasi NIK kembar -> 400', (await api('POST', '/auth/register', { body: { nik: NIK.a, nama: 'Dobel', password: PASS } })).s === 400);
        check('Registrasi email kembar -> 400', (await api('POST', '/auth/register', { body: { nik: NIK.x, nama: 'Email Dobel', email: 'E2E-A@example.test', password: PASS } })).s === 400);
        check('Registrasi email kembar tidak meninggalkan akun/warga setengah jadi', (await count('warga', 'nik', NIK.x)) === 0);
        const regB = await api('POST', '/auth/register', { body: { nik: NIK.b, nama: 'Warga Uji B', password: PASS } });
        check('Registrasi warga B (tanpa email) -> 201', regB.s === 201);
        const hack = await api('POST', '/auth/register', { body: { nik: NIK.x, nama: 'Hacker', password: PASS, role: 'admin', peran: 'petugas' } });
        const { data: wX } = await sb.from('warga').select('akun_id').eq('nik', NIK.x).maybeSingle();
        const { data: aX } = wX ? await sb.from('akun').select('peran').eq('id', wX.akun_id).single() : { data: null };
        check('Registrasi tidak bisa memaksa peran petugas', hack.s === 201 && aX && aX.peran === 'warga');
        check('Login password salah -> 401', (await api('POST', '/auth/login', { body: { identifier: NIK.a, password: 'salah-salah' } })).s === 401);
        const loginA = await api('POST', '/auth/login', { body: { identifier: NIK.a, password: PASS, role: 'citizen' } });
        check('Login warga A lewat NIK -> 200', loginA.s === 200 && loginA.j.user.nik === NIK.a && loginA.j.user.role === 'citizen');
        check('Login warga A lewat email -> 200', (await api('POST', '/auth/login', { body: { identifier: 'E2E-A@example.test', password: PASS } })).s === 200);
        const { data: aA2 } = await sb.from('akun').select('terakhir_login').eq('id', wA.akun_id).single();
        check('terakhir_login tercatat setelah login', !!aA2.terakhir_login);
        const tokA = loginA.j.token, tokB = (await api('POST', '/auth/login', { body: { identifier: NIK.b, password: PASS } })).j.token;
        const loginAdm = await api('POST', '/auth/login', { body: { identifier: NIP, password: PASS, role: 'admin' } });
        check('Login petugas (NIP) -> 200, role=admin', loginAdm.s === 200 && loginAdm.j.user.role === 'admin' && loginAdm.j.user.nip === NIP);
        const tokAdm = loginAdm.j.token;
        check('Warga tidak bisa login lewat tab Petugas -> 401', (await api('POST', '/auth/login', { body: { identifier: NIK.a, password: PASS, role: 'admin' } })).s === 401);
        check('Petugas tidak bisa login lewat tab Warga -> 401', (await api('POST', '/auth/login', { body: { identifier: NIP, password: PASS, role: 'citizen' } })).s === 401);

        await sb.from('akun').update({ aktif: false }).eq('id', wA.akun_id);
        check('Akun dinonaktifkan -> tidak bisa login (401)', (await api('POST', '/auth/login', { body: { identifier: NIK.a, password: PASS } })).s === 401);
        check('Akun dinonaktifkan -> token lama ditolak (401)', (await api('GET', '/auth/me', { token: tokA })).s === 401);
        await sb.from('akun').update({ aktif: true }).eq('id', wA.akun_id);

        // ---- profil warga lengkap (data diri dipakai pada surat) ----
        const prof = await denganOtp('PATCH', '/users/me', { token: tokA, body: { nama: 'Warga Uji A Baru', tempatLahir: 'Samarinda', tanggalLahir: '1990-05-14', jenisKelamin: 'Laki-laki', agama: 'Islam', pekerjaan: 'Wiraswasta', alamat: 'Jl. Uji 1', rt: '001', rw: '002', nik: '0000000000000000', role: 'admin', email: 'e2e-a-baru@example.test' } });
        check('Update profil: data diri berubah, NIK & peran TIDAK bisa diubah', prof.s === 200 && prof.j.user.nama === 'Warga Uji A Baru' && prof.j.user.nik === NIK.a && prof.j.user.role === 'citizen' && prof.j.user.tempatLahir === 'Samarinda');
        const { data: wA2 } = await sb.from('warga').select('tempat_lahir, tanggal_lahir, nik').eq('nik', NIK.a).single();
        check('Perubahan profil tersimpan di tabel warga; email di tabel akun', wA2.tempat_lahir === 'Samarinda' && wA2.tanggal_lahir === '1990-05-14' && (await sb.from('akun').select('email').eq('id', wA.akun_id).single()).data.email === 'e2e-a-baru@example.test');
        check('Agama/jenis kelamin di luar daftar -> 400', (await api('PATCH', '/users/me', { token: tokA, body: { agama: 'Lainnya' } })).s === 400 && (await api('PATCH', '/users/me', { token: tokA, body: { jenisKelamin: 'X' } })).s === 400);
        check('Kolom dikosongkan -> NULL (bukan string kosong)', (await api('PATCH', '/users/me', { token: tokA, body: { jenisKelamin: '' } })).s === 200 && (await sb.from('warga').select('jenis_kelamin').eq('nik', NIK.a).single()).data.jenis_kelamin === null);
        await api('PATCH', '/users/me', { token: tokA, body: { jenisKelamin: 'Laki-laki' } });

        // ---- upload + pengajuan ----
        const up = await api('POST', '/uploads', { token: tokA, raw: PNG, headers: { 'Content-Type': 'application/octet-stream', 'X-File-Name': encodeURIComponent('ktp.png') } });
        check('Upload KTP -> 201', up.s === 201 && up.j.path, JSON.stringify(up.j));
        check('Berkas disimpan di folder = id akun', up.j && up.j.path.startsWith(wA.akun_id + '/'));
        const create = await api('POST', '/applications', { token: tokA, body: {
            letterTypeCode: 'sku', letterTitle: 'Surat Keterangan Usaha (uji E2E)',
            applicant: { nik: '1234567890123456', nama: 'PALSU', noHp: '081200000009', alamat: 'Jl. Khusus Pengajuan' },
            formData: { namaUsaha: 'Warung Uji' },
            uploadedDocs: [{ type: 'KTP', fileName: 'ktp.png', fileType: 'image/png', path: up.j && up.j.path }, { type: 'KK', fileName: 'kk.png', path: `${crypto.randomUUID()}/1-aaaaaaaaaaaaaaaa.png` }]
        } });
        check('Ajukan surat -> 201, resi SRT-YYYYMM-xxxxxx', create.s === 201 && /^SRT-\d{6}-\d{6}$/.test(create.j.application.id), JSON.stringify(create.j));
        const app1 = create.j.application;
        check('NIK/nama pemohon dari DATABASE warga, bukan input klien', app1.applicant.nik === NIK.a && app1.applicant.nama === 'Warga Uji A Baru');
        check('Data diri lengkap ikut tersalin ke pengajuan (tempat lahir, agama, ...)', app1.applicant.tempatLahir === 'Samarinda' && app1.applicant.agama === 'Islam' && app1.applicant.tanggalLahir === '1990-05-14');
        check('Hanya no. HP & alamat yang boleh diganti per pengajuan', app1.applicant.noHp === '081200000009' && app1.applicant.alamat === 'Jl. Khusus Pengajuan');
        check('Berkas milik orang lain tidak bisa disisipkan', app1.uploadedDocs.filter(d => d.path).length === 1);
        check('Tabel lampiran_pengajuan berisi 2 baris, riwayat_pengajuan 2 baris', (await count('lampiran_pengajuan', 'pengajuan_id', app1.id)) === 2 && (await count('riwayat_pengajuan', 'pengajuan_id', app1.id)) === 2);
        check('Timeline awal: Pengajuan Diterima lalu Verifikasi Berkas (berurutan)', app1.timeline.length === 2 && app1.timeline[0].step === 'Pengajuan Diterima' && app1.timeline[1].step === 'Verifikasi Berkas');
        check('Tanpa token tidak bisa mengajukan -> 401', (await api('POST', '/applications', { body: { letterTitle: 'x' } })).s === 401);
        check('Petugas tidak bisa mengajukan -> 403', (await api('POST', '/applications', { token: tokAdm, body: { letterTitle: 'x' } })).s === 403);

        // salinan data pemohon tidak berubah walau profil diubah kemudian
        await api('PATCH', '/users/me', { token: tokA, body: { alamat: 'Alamat Pindahan' } });
        check('Pengajuan lama TETAP memakai salinan data saat diajukan', (await api('GET', `/applications/${app1.id}`, { token: tokA })).j.applicant.alamat === 'Jl. Khusus Pengajuan');

        // ---- isolasi data ----
        check('Warga A melihat 1 pengajuan miliknya', (await api('GET', '/applications', { token: tokA })).j.length === 1);
        check('Warga B TIDAK melihat pengajuan A', (await api('GET', '/applications', { token: tokB })).j.length === 0);
        check('Petugas melihat pengajuan A', (await api('GET', '/applications', { token: tokAdm })).j.some(a => a.id === app1.id));
        const pub = await api('GET', `/applications/${app1.id}`);
        check('Cek resi publik: NIK disamarkan & tanpa lampiran/formData', pub.s === 200 && pub.j.applicant.nik === NIK.a.slice(0, 6) + '*'.repeat(10) && !pub.j.uploadedDocs && !pub.j.formData);
        check('Pemilik melihat detail lengkap', (await api('GET', `/applications/${app1.id}`, { token: tokA })).j.formData.namaUsaha === 'Warung Uji');
        check('Warga B melihat resi A hanya versi publik (terbatas)', !(await api('GET', `/applications/${app1.id}`, { token: tokB })).j.formData);
        check('Resi tidak ada -> 404', (await api('GET', '/applications/SRT-000000-000000')).s === 404);

        // ---- berkas ----
        const f = up.j && up.j.path;
        check('Petugas bisa membuka lampiran', f && (await api('GET', `/files?path=${encodeURIComponent(f)}`, { token: tokAdm })).s === 200);
        check('Warga B tidak bisa membuka lampiran A -> 403', f && (await api('GET', `/files?path=${encodeURIComponent(f)}`, { token: tokB })).s === 403);

        // ---- verifikasi petugas ----
        check('Warga tidak bisa mengubah status -> 403', (await api('PATCH', `/applications/${app1.id}/status`, { token: tokA, body: { status: 'approved' } })).s === 403);
        check('Petugas: status ngawur -> 400', (await api('PATCH', `/applications/${app1.id}/status`, { token: tokAdm, body: { status: 'hacked' } })).s === 400);
        const proc = await api('PATCH', `/applications/${app1.id}/status`, { token: tokAdm, body: { status: 'processing', rejectionNote: 'Sedang dicek' } });
        check('Petugas: proses -> 200, riwayat bertambah & catatan tersimpan', proc.s === 200 && proc.j.application.timeline.length === 3 && proc.j.application.timeline[2].note === 'Sedang dicek');
        const appr = await api('PATCH', `/applications/${app1.id}/status`, { token: tokAdm, body: { status: 'approved' } });
        const done = appr.j && appr.j.application;
        check('Petugas: setujui -> nomor surat, QR 16 hex, tanggal terbit, penandatangan = Camat', appr.s === 200 && /^B-\d+\/KC\.SS\/000\/\d{2}\/\d{4}$/.test(done.letterNumber) && /^[0-9a-f]{16}$/.test(done.qrCodeHash) && done.signedBy === require('../backend/camat').camat().nama && done.signerNip === require('../backend/camat').camat().nip &&/\d{4}/.test(done.letterDate), JSON.stringify(appr.j));
        check('Surat terbit tidak bisa diubah lagi -> 409', (await api('PATCH', `/applications/${app1.id}/status`, { token: tokAdm, body: { status: 'rejected' } })).s === 409);
        check('Riwayat mencatat penerbitan; total 4 baris di tabel riwayat_pengajuan', done.timeline.some(t => /Penerbitan/.test(t.step)) && (await count('riwayat_pengajuan', 'pengajuan_id', app1.id)) === 4);
        const { data: prow } = await sb.from('pengajuan').select('petugas_id, tanggal_terbit').eq('id', app1.id).single();
        check('Pengajuan mencatat petugas yang menerbitkan & tanggal terbit', !!prow.petugas_id && !!prow.tanggal_terbit);

        // ---- cek keaslian (publik) ----
        for (const [label, code] of [['No. Resi', app1.id], ['Nomor Surat', done.letterNumber], ['Kode QR', done.qrCodeHash]]) {
            const v = await api('GET', `/verify?code=${encodeURIComponent(code)}`);
            check(`Cek keaslian via ${label} -> sah, NIK tersamar`, v.s === 200 && v.j.isValid === true && v.j.applicantNik.includes('*') && !JSON.stringify(v.j).includes(NIK.a));
        }
        check('Cek keaslian kode ngawur -> tidak valid', (await api('GET', '/verify?code=TIDAKADA')).j.isValid === false);
        const c2 = await api('POST', '/applications', { token: tokB, body: { letterTitle: 'Belum disetujui', uploadedDocs: [] } });
        check('Warga B (profil kosong) tetap bisa mengajukan -> 201', c2.s === 201);
        check('Surat yang BELUM disetujui tidak dianggap asli', (await api('GET', `/verify?code=${encodeURIComponent(c2.j.application.id)}`)).j.isValid === false);
        const rej = await api('PATCH', `/applications/${c2.j.application.id}/status`, { token: tokAdm, body: { status: 'revision', rejectionNote: 'Foto KTP buram' } });
        check('Petugas minta revisi -> status revision + catatan', rej.s === 200 && rej.j.application.status === 'revision' && rej.j.application.rejectionNote === 'Foto KTP buram');
        check('Nomor surat bentrok -> 409', await (async () => { const c3 = await api('POST', '/applications', { token: tokB, body: { letterTitle: 'Bentrok', uploadedDocs: [] } }); return (await api('PATCH', `/applications/${c3.j.application.id}/status`, { token: tokAdm, body: { status: 'approved', letterNumber: done.letterNumber } })).s === 409; })());

        // ---- password ----
        check('Ganti password dengan password lama salah -> 401', (await api('PATCH', '/auth/password', { token: tokA, body: { oldPassword: 'salah', newPassword: PASS2 } })).s === 401);
        check('Ganti password -> 200', (await api('PATCH', '/auth/password', { token: tokA, body: { oldPassword: PASS, newPassword: PASS2 } })).s === 200);
        check('Login dengan password baru -> 200; lama -> 401', (await api('POST', '/auth/login', { body: { identifier: NIK.a, password: PASS2 } })).s === 200 && (await api('POST', '/auth/login', { body: { identifier: NIK.a, password: PASS } })).s === 401);

        // ---- pembersih berkas yatim tidak menyentuh berkas yang dirujuk ----
        const { cleanupOrphanUploads } = require('../backend/scripts/cleanup-uploads');
        const r = await cleanupOrphanUploads(sb, { apply: false, minAgeMs: 0 });
        check('Pembersih: berkas yang dirujuk lampiran_pengajuan TIDAK dianggap yatim', !r.orphans.includes(f));

        // ---- penghapusan berantai & arsip resmi ----
        const { error: delErr } = await sb.from('warga').delete().eq('nik', NIK.a);
        check('Warga yang punya pengajuan TIDAK bisa dihapus (arsip resmi terlindungi)', !!delErr);
    } catch (e) {
        fails++; console.log('ERROR TEST:', e.message);
    } finally {
        if (server) { spawn('taskkill', ['/pid', String(server.pid), '/T', '/F'], { stdio: 'ignore' }); server.kill(); }
        await cleanup();
        console.log(fails === 0 ? '\nSEMUA LULUS' : `\n${fails} GAGAL`);
        process.exitCode = fails ? 1 : 0;
    }
})();
