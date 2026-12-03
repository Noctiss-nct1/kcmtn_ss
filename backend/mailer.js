/**
 * Pengiriman email (tanpa dependensi tambahan: memakai fetch bawaan Node).
 *
 * Pilih penyedia lewat .env (salah satu):
 *   BREVO_API_KEY=...    (brevo.com, gratis 300 email/hari, cukup memverifikasi 1 alamat pengirim)
 *   RESEND_API_KEY=...   (resend.com, pengirim harus dari domain yang sudah diverifikasi)
 *   MAIL_FROM=no-reply@domain-anda.go.id
 *   MAIL_FROM_NAME=Kecamatan Sanga-sanga      (opsional)
 *
 * Tanpa penyedia: saat pengembangan, isi email dicetak di konsol server (agar alur bisa dicoba);
 * saat NODE_ENV=production email TIDAK dikirim dan server mencatat peringatan.
 */
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function provider() {
    if (process.env.BREVO_API_KEY) return 'brevo';
    if (process.env.RESEND_API_KEY) return 'resend';
    return null;
}

function isConfigured() {
    return !!provider() && !!process.env.MAIL_FROM;
}

async function postJson(url, headers, body) {
    const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body), signal: AbortSignal.timeout(15000) });
    if (!res.ok) {
        const text = await res.text().catch(() => '');
        throw new Error(`penyedia email menolak (${res.status}): ${text.slice(0, 200)}`);
    }
}

async function sendMail({ to, subject, text, html }) {
    const from = process.env.MAIL_FROM;
    const fromName = process.env.MAIL_FROM_NAME || 'Kecamatan Sanga-sanga';
    const p = provider();

    if (!p || !from) {
        if (process.env.NODE_ENV === 'production') {
            throw new Error('Email belum dikonfigurasi (isi BREVO_API_KEY atau RESEND_API_KEY, dan MAIL_FROM di .env).');
        }
        console.log(`\n✉️  [DEV - email tidak dikirim, penyedia belum diatur]\n   Kepada : ${to}\n   Subjek : ${subject}\n   Isi    :\n${text.split('\n').map(l => '     ' + l).join('\n')}\n`);
        return { dev: true };
    }

    if (p === 'brevo') {
        await postJson('https://api.brevo.com/v3/smtp/email', { 'api-key': process.env.BREVO_API_KEY }, {
            sender: { name: fromName, email: from }, to: [{ email: to }], subject, htmlContent: html, textContent: text
        });
    } else {
        await postJson('https://api.resend.com/emails', { Authorization: `Bearer ${process.env.RESEND_API_KEY}` }, {
            from: `${fromName} <${from}>`, to: [to], subject, html, text
        });
    }
    return { dev: false };
}

// Isi email reset password (teks + HTML sederhana yang aman dibuka di semua aplikasi email)
function buildResetEmail({ nama, link, menit }) {
    const subject = 'Reset password E-Surat Kecamatan Sanga-sanga';
    const text = [
        `Halo ${nama || 'Warga'},`,
        '',
        'Kami menerima permintaan untuk mengatur ulang password akun E-Surat Anda.',
        `Buka tautan berikut untuk membuat password baru (berlaku ${menit} menit, hanya sekali pakai):`,
        '',
        link,
        '',
        'Jika Anda tidak merasa meminta ini, abaikan email ini. Password Anda tidak akan berubah.',
        '',
        'Kecamatan Sanga-sanga'
    ].join('\n');
    const html = `<div style="font-family:Arial,Helvetica,sans-serif;max-width:520px;margin:0 auto;color:#1f2937;line-height:1.55">
  <h2 style="margin:0 0 12px;color:#15803d">Reset password</h2>
  <p>Halo <strong>${esc(nama || 'Warga')}</strong>,</p>
  <p>Kami menerima permintaan untuk mengatur ulang password akun E-Surat Anda. Klik tombol di bawah untuk membuat password baru. Tautan berlaku <strong>${esc(menit)} menit</strong> dan hanya bisa dipakai sekali.</p>
  <p style="margin:24px 0"><a href="${esc(link)}" style="background:#16a34a;color:#ffffff;text-decoration:none;padding:12px 22px;border-radius:8px;font-weight:bold;display:inline-block">Buat Password Baru</a></p>
  <p style="font-size:13px;color:#6b7280">Jika tombol tidak berfungsi, salin tautan ini ke browser:<br><span style="word-break:break-all">${esc(link)}</span></p>
  <p style="font-size:13px;color:#6b7280">Jika Anda tidak merasa meminta ini, abaikan email ini. Password Anda tidak akan berubah.</p>
  <hr style="border:none;border-top:1px solid #e5e7eb;margin:20px 0">
  <p style="font-size:12px;color:#9ca3af">Kecamatan Sanga-sanga, Kutai Kartanegara</p>
</div>`;
    return { subject, text, html };
}

// Email kode verifikasi (daftar / ganti email). Sengaja TANPA nama pengguna: alamat tujuan belum terbukti
// miliknya, jadi isian bebas tidak boleh bisa dikirim ke email orang lain.
const OTP_TEKS = {
    daftar: {
        subject: 'Kode verifikasi pendaftaran E-Surat Kecamatan Sanga-sanga',
        ajakan: 'Masukkan kode berikut untuk menyelesaikan pendaftaran akun E-Surat:',
        abaikan: 'Jika Anda tidak merasa mendaftar, abaikan email ini.'
    },
    'ganti-email': {
        subject: 'Kode verifikasi email baru E-Surat Kecamatan Sanga-sanga',
        ajakan: 'Masukkan kode berikut untuk memakai alamat ini sebagai email akun E-Surat Anda:',
        abaikan: 'Jika Anda tidak merasa mengganti email, abaikan email ini.'
    }
};

function buildOtpEmail({ kode, menit, tujuan = 'daftar' }) {
    const { subject, ajakan, abaikan } = OTP_TEKS[tujuan];
    const text = [
        'Halo,',
        '',
        ajakan,
        '',
        `Kode verifikasi: ${kode}`,
        '',
        `Kode berlaku ${menit} menit dan hanya bisa dipakai sekali. Jangan berikan kode ini kepada siapa pun.`,
        abaikan,
        '',
        'Kecamatan Sanga-sanga'
    ].join('\n');
    const html = `<div style="font-family:Arial,Helvetica,sans-serif;max-width:520px;margin:0 auto;color:#1f2937;line-height:1.55">
  <h2 style="margin:0 0 12px;color:#15803d">Kode verifikasi</h2>
  <p>${esc(ajakan)}</p>
  <p style="margin:20px 0;font-size:32px;font-weight:bold;letter-spacing:8px">${esc(kode)}</p>
  <p>Kode berlaku <strong>${esc(menit)} menit</strong> dan hanya bisa dipakai sekali. Jangan berikan kode ini kepada siapa pun.</p>
  <p style="font-size:13px;color:#6b7280">${esc(abaikan)}</p>
  <hr style="border:none;border-top:1px solid #e5e7eb;margin:20px 0">
  <p style="font-size:12px;color:#9ca3af">Kecamatan Sanga-sanga, Kutai Kartanegara</p>
</div>`;
    return { subject, text, html };
}

module.exports = { sendMail, buildResetEmail, buildOtpEmail, isConfigured, provider };
