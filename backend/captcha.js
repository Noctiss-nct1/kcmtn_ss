/**
 * Captcha Cloudflare Turnstile (penahan bot).
 *
 * Aktif hanya bila KEDUANYA diisi di .env:
 *   TURNSTILE_SITE_KEY     kunci publik, dikirim ke browser
 *   TURNSTILE_SECRET_KEY   kunci rahasia, hanya dipakai server ini
 * Dipasang pada: daftar (termasuk kirim ulang kode), lupa password, dan login setelah beberapa kali gagal.
 * Token captcha hanya bisa dipakai sekali; bila Cloudflare tidak bisa dihubungi, permintaan DITOLAK.
 */
const SITEVERIFY = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

const env = (name) => String(process.env[name] || '').trim();
const isEnabled = () => !!(env('TURNSTILE_SITE_KEY') && env('TURNSTILE_SECRET_KEY'));
const siteKey = () => (isEnabled() ? env('TURNSTILE_SITE_KEY') : '');

// Hasil: 'lolos' | 'gagal' (token kosong/salah/basi) | 'gangguan' (tidak bisa diperiksa)
async function checkToken(token) {
    if (typeof token !== 'string' || !token || token.length > 2048) return 'gagal';
    try {
        const res = await fetch(SITEVERIFY, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ secret: env('TURNSTILE_SECRET_KEY'), response: token }),
            signal: AbortSignal.timeout(10000)
        });
        const data = await res.json();
        if (data.success === true) return 'lolos';
        const codes = data['error-codes'] || [];
        if (codes.some(c => /secret|internal-error/.test(c))) {
            console.error('[captcha] Turnstile menolak pemeriksaan (cek TURNSTILE_SECRET_KEY):', codes.join(', '));
            return 'gangguan';
        }
        return 'gagal';
    } catch (err) {
        console.error('[captcha] tidak bisa menghubungi Turnstile:', err.message);
        return 'gangguan';
    }
}

// true = boleh lanjut. false = permintaan sudah dijawab dengan pesan kesalahan.
async function passCaptcha(req, res) {
    if (!isEnabled()) return true;
    const hasil = await checkToken(req.body && req.body.captchaToken);
    if (hasil === 'lolos') return true;
    if (hasil === 'gangguan') res.status(503).json({ error: 'Pemeriksaan keamanan sedang tidak bisa dilakukan. Coba lagi beberapa saat.', captchaRequired: true });
    else res.status(400).json({ error: 'Pemeriksaan keamanan (captcha) belum berhasil. Coba lagi.', captchaRequired: true });
    return false;
}

module.exports = { isEnabled, siteKey, checkToken, passCaptcha };
