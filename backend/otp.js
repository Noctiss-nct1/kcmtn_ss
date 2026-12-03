/**
 * Kode OTP email (saat pendaftaran dan saat mengganti email di Pengaturan): 6 digit, berlaku 10 menit, sekali pakai, maksimal 5 kali coba per kode,
 * kirim ulang paling cepat 60 detik, paling banyak 5 kode per email per jam.
 * Batas-batas ini dihitung dari database (bukan memori), jadi tetap berlaku di hosting seperti Vercel.
 * Yang disimpan hanya HMAC dari email + kode: kode 6 digit terlalu pendek untuk hash biasa
 * (semua kemungkinannya bisa dicoba bila database bocor).
 */
const crypto = require('crypto');

const OTP_TTL_MIN = 10;
const OTP_RESEND_SEC = 60;
const OTP_MAX_PER_HOUR = 5;
const OTP_MAX_ATTEMPTS = 5;
const HOUR_MS = 60 * 60 * 1000;

const newOtp = () => String(crypto.randomInt(0, 1000000)).padStart(6, '0');
const hashOtp = (secret, email, kode) => crypto.createHmac('sha256', secret).update(`otp:${email}:${kode}`).digest('hex');
const looksLikeOtp = (kode) => typeof kode === 'string' && /^\d{6}$/.test(kode);

// Kode untuk email ini yang dibuat dalam satu jam terakhir, terbaru lebih dulu
async function recentOtps(db, email, now) {
    const { data, error } = await db.from('otp_email').select('*').eq('email', email).gt('dibuat_pada', new Date(now - HOUR_MS).toISOString());
    if (error) throw error;
    return (data || []).sort((a, b) => new Date(b.dibuat_pada) - new Date(a.dibuat_pada));
}

const isActive = (row, now) => !!row && !row.dipakai_pada && row.percobaan < OTP_MAX_ATTEMPTS && new Date(row.kedaluwarsa).getTime() > now;

/**
 * Buat kode baru bila sudah boleh.
 *   { status: 'baru', kode, hash, retryAfter }  kode harus dikirim lewat email
 *   { status: 'aktif', retryAfter }             belum boleh kirim lagi, tetapi kode terakhir masih berlaku
 *   { status: 'tunggu', retryAfter }            belum boleh kirim lagi dan tidak ada kode yang berlaku
 */
async function issueOtp(db, secret, email, now = Date.now()) {
    const rows = await recentOtps(db, email, now);
    const sisa = (row, ms) => (row ? Math.ceil((new Date(row.dibuat_pada).getTime() + ms - now) / 1000) : 0);
    const wait = Math.max(sisa(rows[0], OTP_RESEND_SEC * 1000), sisa(rows[OTP_MAX_PER_HOUR - 1], HOUR_MS));
    if (wait > 0) return { status: isActive(rows[0], now) ? 'aktif' : 'tunggu', retryAfter: wait };

    const nowIso = new Date(now).toISOString();
    // hanya kode terbaru yang berlaku
    const { error: e1 } = await db.from('otp_email').update({ dipakai_pada: nowIso }).eq('email', email).is('dipakai_pada', null);
    if (e1) throw e1;
    const kode = newOtp();
    const hash = hashOtp(secret, email, kode);
    const { error: e2 } = await db.from('otp_email').insert({
        email, kode_hash: hash, percobaan: 0, dibuat_pada: nowIso,
        kedaluwarsa: new Date(now + OTP_TTL_MIN * 60 * 1000).toISOString()
    });
    if (e2) throw e2;
    // bersih-bersih baris lama (tidak menunggu hasilnya)
    db.from('otp_email').delete().lt('kedaluwarsa', new Date(now - 24 * HOUR_MS).toISOString()).then(() => { }, () => { });
    return { status: 'baru', kode, hash, retryAfter: OTP_RESEND_SEC };
}

// Email gagal terkirim: kode dibuang supaya tidak memakan jatah dan jeda kirim ulang
async function discardOtp(db, email, hash) {
    const { error } = await db.from('otp_email').delete().eq('email', email).eq('kode_hash', hash);
    if (error) console.warn('[otp] gagal membuang kode:', error.message);
}

/**
 * Periksa lalu pakai kode.
 *   { ok: true }
 *   { ok: false, alasan: 'hangus' | 'terkunci' | 'bentrok' }
 *   { ok: false, alasan: 'salah', sisa }
 */
async function useOtp(db, secret, email, kode, now = Date.now()) {
    const row = (await recentOtps(db, email, now))[0];
    if (!row || row.dipakai_pada || new Date(row.kedaluwarsa).getTime() <= now) return { ok: false, alasan: 'hangus' };
    if (row.percobaan >= OTP_MAX_ATTEMPTS) return { ok: false, alasan: 'terkunci' };

    // percobaan dicatat SEBELUM kode dibandingkan, dan hanya bila hitungannya belum diubah permintaan lain,
    // sehingga menebak dengan banyak permintaan bersamaan tidak bisa melewati batas
    const { data: counted, error: e1 } = await db.from('otp_email')
        .update({ percobaan: row.percobaan + 1 })
        .eq('id', row.id).eq('percobaan', row.percobaan).is('dipakai_pada', null)
        .select('id');
    if (e1) throw e1;
    if (!counted || !counted.length) return { ok: false, alasan: 'bentrok' };

    const given = Buffer.from(hashOtp(secret, email, kode), 'hex');
    const stored = Buffer.from(String(row.kode_hash), 'hex');
    if (given.length !== stored.length || !crypto.timingSafeEqual(given, stored)) {
        const sisa = OTP_MAX_ATTEMPTS - (row.percobaan + 1);
        return sisa > 0 ? { ok: false, alasan: 'salah', sisa } : { ok: false, alasan: 'terkunci' };
    }

    const { data: used, error: e2 } = await db.from('otp_email')
        .update({ dipakai_pada: new Date(now).toISOString() })
        .eq('id', row.id).is('dipakai_pada', null)
        .select('id');
    if (e2) throw e2;
    return used && used.length ? { ok: true } : { ok: false, alasan: 'hangus' };
}

module.exports = { OTP_TTL_MIN, OTP_RESEND_SEC, OTP_MAX_PER_HOUR, OTP_MAX_ATTEMPTS, newOtp, hashOtp, looksLikeOtp, issueOtp, discardOtp, useOtp };
