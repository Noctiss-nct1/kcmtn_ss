/**
 * E-SURAT KECAMATAN - VALIDASI FORM BUATAN SENDIRI
 *
 * Menggantikan gelembung validasi bawaan browser ("Please fill out this field" dst.) dengan pesan merah
 * di bawah kolom yang salah, berbahasa Indonesia/Inggris sesuai pilihan bahasa.
 *
 *  - Otomatis: setiap form yang memakai atribut required/pattern/minlength/type=email tidak lagi memunculkan
 *    gelembung bawaan; pesan tampil di bawah kolom dan kolom pertama yang salah diberi fokus.
 *  - Manual (form novalidate / langkah wizard):  Validasi.cek(elemen)  -> true bila semua isian benar.
 *  - Pesan khusus:  Validasi.tampil(kolom, 'teks')   dan   Validasi.hapus(kolom) / Validasi.hapusSemua(elemen)
 */
const Validasi = (() => {
    const FIELD = 'input, select, textarea';
    const SKIP_TYPES = ['hidden', 'button', 'submit', 'reset', 'image'];
    let uid = 0;
    let focusPending = false;

    const tr = (key, n) => {
        const s = typeof t === 'function' ? t(key) : key;
        return String(s).replace('{n}', n);
    };

    function isTextual(f) {
        return f.tagName === 'TEXTAREA' || (f.tagName === 'INPUT' && !['checkbox', 'radio', 'file', 'range', 'color'].includes(f.type));
    }

    // Teks pesan sesuai jenis kesalahan
    function pesan(f) {
        const v = f.validity;
        const blank = f.required && isTextual(f) && String(f.value).trim() === '';
        if (v.valueMissing || blank) {
            if (f.type === 'checkbox') return tr('val.checkbox');
            if (f.tagName === 'SELECT') return tr('val.select');
            if (f.type === 'file') return tr('val.file');
            return tr('val.required');
        }
        if (v.typeMismatch) return f.type === 'url' ? tr('val.url') : tr('val.email');
        if (v.patternMismatch) return f.title || tr('val.pattern');
        if (v.tooShort || (f.minLength > 0 && f.value.length > 0 && f.value.length < f.minLength)) return tr('val.min', f.minLength);
        if (v.tooLong) return tr('val.max', f.maxLength);
        if (v.rangeUnderflow) return tr('val.rangeMin', f.min);
        if (v.rangeOverflow) return tr('val.rangeMax', f.max);
        if (v.badInput || v.stepMismatch) return tr('val.invalid');
        return tr('val.invalid');
    }

    // Di mana pesan diletakkan: setelah pembungkus kolom (select kustom, kolom dengan ikon, label checkbox)
    function anchorOf(f) {
        const sel = f.closest('.cselect');
        if (sel) return sel;
        const icon = f.closest('.input-with-icon');
        if (icon) return icon;
        if (f.type === 'checkbox' || f.type === 'radio') return f.closest('label') || f;
        return f;
    }

    function triggerOf(f) {
        const sel = f.closest('.cselect');
        return sel ? sel.querySelector('.cselect-trigger') : null;
    }

    function hapus(f) {
        if (!f) return;
        if (f._fldErr) { f._fldErr.remove(); f._fldErr = null; }
        f.classList.remove('is-invalid');
        f.removeAttribute('aria-invalid');
        f.removeAttribute('aria-describedby');
        const trg = triggerOf(f);
        if (trg) trg.classList.remove('is-invalid');
    }

    function tampil(f, msg) {
        if (!f) return;
        hapus(f);
        const box = document.createElement('div');
        box.className = 'fld-err';
        box.id = 'fldErr' + (++uid);
        box.setAttribute('role', 'alert');
        const icon = document.createElement('i');
        icon.className = 'fa-solid fa-circle-exclamation';
        icon.setAttribute('aria-hidden', 'true');
        const span = document.createElement('span');
        span.textContent = msg; // textContent: pesan tidak pernah dianggap HTML
        box.append(icon, span);
        anchorOf(f).insertAdjacentElement('afterend', box);
        f._fldErr = box;
        f.classList.add('is-invalid');
        f.setAttribute('aria-invalid', 'true');
        f.setAttribute('aria-describedby', box.id);
        const trg = triggerOf(f);
        if (trg) trg.classList.add('is-invalid');
    }

    function hapusSemua(root) {
        if (!root) return;
        root.querySelectorAll('.fld-err').forEach(e => e.remove());
        root.querySelectorAll(FIELD).forEach(f => { f._fldErr = null; f.classList.remove('is-invalid'); f.removeAttribute('aria-invalid'); f.removeAttribute('aria-describedby'); });
        root.querySelectorAll('.cselect-trigger.is-invalid').forEach(b => b.classList.remove('is-invalid'));
    }

    function fokus(f) {
        const target = triggerOf(f) || f;
        try { target.focus({ preventScroll: false }); } catch (_) { /* elemen tak bisa difokus */ }
        if (target.scrollIntoView) target.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }

    function applicable(f) {
        if (f.disabled || SKIP_TYPES.includes(f.type)) return false;
        if (!f.willValidate && !(f.required && f.readOnly)) return false; // kolom readonly yang wajib tetap diperiksa kosong/tidaknya
        if (f.closest('.hidden')) return false;
        return true;
    }

    // Periksa semua isian di dalam `root` (form, langkah wizard, dst.). Mengembalikan true bila semuanya benar.
    function cek(root, opsi = {}) {
        if (!root) return true;
        let first = null;
        root.querySelectorAll(FIELD).forEach(f => {
            if (!applicable(f)) return;
            const blank = f.required && isTextual(f) && String(f.value).trim() === '';
            const tooShort = f.minLength > 0 && f.value.length > 0 && f.value.length < f.minLength;
            if (!f.checkValidity() || blank || tooShort) {
                tampil(f, pesan(f));
                if (!first) first = f;
            } else {
                hapus(f);
            }
        });
        if (first && opsi.fokus !== false) fokus(first);
        return !first;
    }

    function pasang() {
        // Gelembung bawaan browser dimatikan; pesan kita sendiri yang ditampilkan.
        document.addEventListener('invalid', (e) => {
            const f = e.target;
            if (!(f instanceof Element) || !f.matches(FIELD)) return;
            e.preventDefault();
            tampil(f, pesan(f));
            if (!focusPending) { focusPending = true; fokus(f); setTimeout(() => { focusPending = false; }, 0); }
        }, true);

        // Pesan hilang begitu pengguna memperbaiki isian
        const bersihkan = (e) => { const f = e.target; if (f && f._fldErr) hapus(f); };
        document.addEventListener('input', bersihkan, true);
        document.addEventListener('change', bersihkan, true);
    }
    pasang();

    return { cek, tampil, hapus, hapusSemua, pesan, fokus };
})();
window.Validasi = Validasi;
