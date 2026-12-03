/**
 * Cloudflare Turnstile TIRUAN: mencegat fetch server ke /siteverify (tidak ada permintaan ke internet).
 * Dipasang lewat:  node --require tests/helpers/fake-turnstile.js ...
 * - token "ok-..."  lolos SEKALI (seperti token asli); dipakai lagi -> ditolak
 * - token "down"    Cloudflare tidak bisa dihubungi
 * - lainnya         ditolak
 */
const asli = global.fetch;
const dipakai = new Set();

global.fetch = async (url, opts) => {
    if (!String(url).startsWith('https://challenges.cloudflare.com/turnstile/')) return asli(url, opts);
    const { secret, response } = JSON.parse(opts.body);
    if (response === 'down') throw new Error('jaringan putus (tiruan)');
    const lolos = secret === 'rahasia-uji' && response.startsWith('ok-') && !dipakai.has(response);
    dipakai.add(response);
    return { ok: true, json: async () => ({ success: lolos, 'error-codes': lolos ? [] : ['invalid-input-response'] }) };
};
