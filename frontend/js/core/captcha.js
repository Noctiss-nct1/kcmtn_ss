/**
 * E-SURAT KECAMATAN - CAPTCHA (Cloudflare Turnstile)
 *
 * Server memberi tahu lewat /api/public-config apakah captcha aktif. Bila tidak aktif, semua fungsi di sini
 * tidak melakukan apa-apa dan skrip Cloudflare tidak dimuat.
 *   Captcha.pasang(idKotak)        tampilkan kotak captcha di elemen itu
 *   Captcha.pakai(idKotak, kirim)  tunggu token, jalankan kirim(token), lalu minta token baru (token sekali pakai)
 */
const Captcha = (() => {
    const SKRIP = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    const TUNGGU_MS = 30000;
    const kotak = new Map(); // idKotak -> { id, token, menunggu: [] }
    let janjiKunci = null;

    function muatSkrip() {
        return new Promise((resolve, reject) => {
            if (window.turnstile) return resolve();
            const s = document.createElement('script');
            const gagal = () => { s.remove(); reject(new Error(t('captcha.errMuat'))); };
            s.src = SKRIP;
            s.async = true;
            s.onload = () => (window.turnstile ? resolve() : gagal());
            s.onerror = gagal;
            document.head.appendChild(s);
        });
    }

    // Kunci situs ('' = captcha tidak aktif). Kegagalan tidak disimpan, jadi dicoba lagi pada pemanggilan berikutnya.
    function kunci() {
        if (!janjiKunci) {
            janjiKunci = (async () => {
                const cfg = await window.api.request('/public-config');
                if (!cfg.turnstileSiteKey) return '';
                await muatSkrip();
                return cfg.turnstileSiteKey;
            })();
            janjiKunci.catch(() => { janjiKunci = null; });
        }
        return janjiKunci;
    }

    async function pasang(idKotak) {
        const sitekey = await kunci();
        const el = document.getElementById(idKotak);
        if (!sitekey || !el) return null;
        el.classList.remove('hidden');
        let k = kotak.get(idKotak);
        if (k) return k;
        k = { id: null, token: '', menunggu: [] };
        const kosongkan = () => { k.token = ''; };
        k.id = window.turnstile.render(el, {
            sitekey,
            size: 'flexible',
            theme: document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light',
            language: store.language || 'id',
            callback: (token) => { k.token = token; k.menunggu.splice(0).forEach(f => f(token)); },
            'expired-callback': kosongkan,
            'error-callback': kosongkan
        });
        kotak.set(idKotak, k);
        return k;
    }

    // Token yang sudah ada, atau tunggu sampai pemeriksaan selesai ('' bila captcha tidak aktif)
    async function ambil(idKotak) {
        const k = await pasang(idKotak);
        if (!k) return '';
        if (k.token) return k.token;
        return new Promise((resolve, reject) => {
            const selesai = (token) => { clearTimeout(timer); resolve(token); };
            const timer = setTimeout(() => {
                k.menunggu = k.menunggu.filter(f => f !== selesai);
                segarkan(idKotak);
                reject(new Error(t('captcha.errBelum')));
            }, TUNGGU_MS);
            k.menunggu.push(selesai);
        });
    }

    function segarkan(idKotak) {
        const k = kotak.get(idKotak);
        if (!k) return;
        k.token = '';
        window.turnstile.reset(k.id);
    }

    async function pakai(idKotak, kirim) {
        const token = await ambil(idKotak);
        try { return await kirim(token); }
        finally { if (token) segarkan(idKotak); }
    }

    return { pasang, pakai };
})();
window.Captcha = Captcha;
