/**
 * E-SURAT KECAMATAN - PENUNJUK KEKUATAN PASSWORD
 *
 * Hanya penunjuk (tidak memblokir apa pun): bar 3 segmen + label di bawah kolom password baru.
 *   Kurang aman : kurang dari 8 karakter, hanya satu jenis karakter, atau password yang sangat umum
 *   Aman        : 8+ karakter berisi huruf dan angka/simbol
 *   Sangat aman : 12+ karakter berisi huruf besar, huruf kecil, angka, dan simbol
 * Aturan wajib daftar tetap minimal 8 karakter (dicek terpisah di form dan di server).
 */
const Kekuatan = (() => {
    const IDS = ['regPass', 'resetPass', 'settingsNewPassword'];
    const UMUM = ['password', 'password1', 'password123', 'passw0rd', 'qwerty123', 'qwertyuiop', 'iloveyou', '12345678', '123456789',
        '1234567890', '11111111', '00000000', 'abc12345', 'abcd1234', 'admin123', 'admin1234', 'kata sandi', 'katasandi', 'rahasia123', 'indonesia123'];

    // 0 = kosong, 1 = kurang aman, 2 = aman, 3 = sangat aman
    function nilai(pw) {
        const s = String(pw == null ? '' : pw);
        if (!s) return 0;
        const lower = /[a-z]/.test(s), upper = /[A-Z]/.test(s), digit = /\d/.test(s), sym = /[^A-Za-z0-9]/.test(s);
        const kelas = [lower, upper, digit, sym].filter(Boolean).length;
        if (s.length < 8) return 1;
        if (UMUM.includes(s.toLowerCase()) || /^(.)\1+$/.test(s)) return 1;
        if (!(lower || upper) || kelas < 2) return 1;              // hanya huruf / hanya angka / hanya simbol
        if (!(digit || sym)) return 1;                             // huruf saja (walau huruf besar-kecil)
        if (s.length >= 12 && lower && upper && digit && sym) return 3;
        return 2;
    }

    const KUNCI = { 1: 'pw.lemah', 2: 'pw.sedang', 3: 'pw.kuat' };
    const tr = (k) => (typeof t === 'function' ? t(k) : k);

    function meterOf(input, buat) {
        if (input._pwMeter || !buat) return input._pwMeter || null;
        const box = document.createElement('div');
        box.className = 'pw-meter hidden';
        box.setAttribute('aria-live', 'polite');
        const bars = document.createElement('div');
        bars.className = 'pw-bars';
        for (let i = 0; i < 3; i++) bars.appendChild(document.createElement('span'));
        const label = document.createElement('span');
        label.className = 'pw-label';
        box.append(bars, label);
        const anchor = input.closest('.input-with-icon') || input;
        anchor.insertAdjacentElement('afterend', box);
        input._pwMeter = box;
        return box;
    }

    function segarkan(input) {
        if (!input) return;
        const lv = nilai(input.value);
        const box = meterOf(input, lv > 0);
        if (!box) return;
        box.classList.toggle('hidden', lv === 0);
        if (lv === 0) return;
        box.dataset.level = String(lv);
        box.querySelector('.pw-label').textContent = tr(KUNCI[lv]);
    }

    function segarkanSemua() {
        IDS.forEach(id => segarkan(document.getElementById(id)));
    }

    if (typeof document !== 'undefined') {
        document.addEventListener('input', (e) => {
            if (e.target && IDS.includes(e.target.id)) segarkan(e.target);
        });
        // form.reset() mengosongkan kolom tanpa memicu "input"
        document.addEventListener('reset', () => setTimeout(segarkanSemua, 0), true);
    }

    return { nilai, segarkan, segarkanSemua };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = Kekuatan;
if (typeof window !== 'undefined') window.Kekuatan = Kekuatan;
