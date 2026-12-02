/**
 * E-SURAT KECAMATAN - KATALOG LAYANAN
 * Kartu ringkas seragam, filter kategori, pencarian (juga mencocokkan nama syarat), dan jendela "Lihat syarat".
 * Admin melihat katalog tanpa tombol "Ajukan" (pengajuan hanya untuk akun warga).
 */

// Warna per kategori (kelas .cat-* ada di css/ui.css). Kategori baru otomatis memakai warna netral (slate).
const CATEGORY_STYLE = {
    'Kependudukan': 'blue',
    'Bantuan Sosial': 'green',
    'Administrasi': 'purple',
    'Ekonomi & Usaha': 'amber',
    'Pelayanan Umum': 'teal',
    'Umum': 'slate'
};
const CATEGORY_ORDER = Object.keys(CATEGORY_STYLE);

class CatalogComponent {
    constructor() {
        this.grid = document.getElementById('fullCatalogGrid');
        this.filterEl = document.getElementById('katalogFilter');
        this.countEl = document.getElementById('katalogCount');
        this.searchInput = document.getElementById('katalogSearchInput');
        this.category = ''; // '' = semua kategori
        this.query = '';
        this.waktu = '';    // '' = semua | '1' = 1 hari | '3' = sampai 3 hari | 'lama' = lebih dari 3 hari
        this.urut = '';     // '' = bawaan | nama | cepat | syarat
        this.resetEl = document.getElementById('katalogReset');
        this.modalId = null;
        this.init();
    }

    init() {
        this.render();
        if (this.searchInput) {
            this.searchInput.addEventListener('input', (e) => this.handleSearch(e.target.value));
        }
    }

    // ---- pembantu ----
    tr(key, vars) {
        let s = typeof t === 'function' ? t(key) : key;
        if (vars) Object.keys(vars).forEach(k => { s = s.split('{' + k + '}').join(vars[k]); });
        return s;
    }

    tone(category) { return 'cat-' + (CATEGORY_STYLE[category] || 'slate'); }

    canApply() { return store.currentRole !== 'admin'; }

    matches(type, query) {
        const words = query.toLowerCase().split(/\s+/).filter(Boolean);
        if (!words.length) return true;
        const hay = [type.title, type.description, type.category, ...(type.requirements || [])].join(' ').toLowerCase();
        return words.every(w => hay.includes(w));
    }

    // Estimasi terlama dalam hari kerja dari teks seperti "1 - 3 Hari Kerja" (tanpa angka = tidak diketahui)
    maxDays(type) {
        const nums = String(type.estTime || '').match(/\d+/g);
        return nums ? Math.max(...nums.map(Number)) : null;
    }

    matchesWaktu(type) {
        if (!this.waktu) return true;
        const d = this.maxDays(type);
        if (d === null) return false;
        if (this.waktu === '1') return d <= 1;
        if (this.waktu === '3') return d <= 3;
        return d > 3;
    }

    sortList(list) {
        if (!this.urut) return list;
        const byName = (a, b) => String(a.title).localeCompare(String(b.title), 'id');
        const days = (x) => { const d = this.maxDays(x); return d === null ? Infinity : d; };
        const reqs = (x) => (x.requirements || []).length;
        const cmp = {
            nama: byName,
            cepat: (a, b) => days(a) - days(b) || byName(a, b),
            syarat: (a, b) => reqs(a) - reqs(b) || byName(a, b)
        }[this.urut];
        return cmp ? [...list].sort(cmp) : list;
    }

    hasFilter() { return !!(this.query.trim() || this.category || this.waktu || this.urut); }

    // ---- tampilan ----
    render() {
        const all = store.letterTypes || [];
        const searched = all.filter(tp => this.matches(tp, this.query) && this.matchesWaktu(tp));
        const shown = this.sortList(this.category ? searched.filter(tp => tp.category === this.category) : searched);
        if (this.resetEl) this.resetEl.classList.toggle('hidden', !this.hasFilter());

        this.renderFilter(all, searched);
        if (this.countEl) {
            this.countEl.textContent = this.tr('katalog.hasil', { n: shown.length, total: all.length });
        }
        if (this.grid) {
            this.grid.innerHTML = shown.length ? shown.map(tp => this.createCardHTML(tp)).join('') : this.emptyHTML();
        }
    }

    renderCatalog(query) { // nama lama (dipakai kode lain)
        if (typeof query === 'string') this.query = query;
        this.render();
    }

    renderFilter(all, searched) {
        if (!this.filterEl) return;
        const found = [...new Set(all.map(tp => tp.category))];
        const cats = [...CATEGORY_ORDER.filter(c => found.includes(c)), ...found.filter(c => !CATEGORY_ORDER.includes(c))];
        const chip = (value, label, count, tone) => `
            <button type="button" class="kc-chip-btn ${tone || ''} ${this.category === value ? 'is-active' : ''} ${count === 0 ? 'is-empty' : ''}"
                data-cat="${esc(value)}" data-onclick="catalogComponent.setCategory(this.dataset.cat)" aria-pressed="${this.category === value}">
                ${esc(label)} <span class="n">${count}</span>
            </button>`;
        this.filterEl.innerHTML = chip('', this.tr('katalog.filter.semua'), searched.length, '')
            + cats.map(c => chip(c, c, searched.filter(tp => tp.category === c).length, this.tone(c))).join('');
    }

    createCardHTML(type) {
        const n = (type.requirements || []).length;
        const apply = this.canApply();
        return `
            <article class="kc ${this.tone(type.category)}">
                <div class="kc-head">
                    <span class="kc-icon"><i class="fa-solid ${esc(type.icon)}"></i></span>
                    <div class="kc-headtext">
                        <h3 class="kc-title" title="${esc(type.title)}">${esc(type.title)}</h3>
                        <span class="kc-cat">${esc(type.category)}</span>
                    </div>
                </div>
                <p class="kc-desc">${esc(type.description)}</p>
                <div class="kc-meta">
                    <span class="kc-chip"><i class="fa-solid fa-paperclip"></i> ${this.tr('katalog.chip.syarat', { n })}</span>
                    <span class="kc-chip"><i class="fa-regular fa-clock"></i> ${esc(type.estTime)}</span>
                </div>
                <div class="kc-actions">
                    <button type="button" class="btn btn-secondary btn-sm" data-onclick="catalogComponent.showRequirements('${esc(type.id)}')">
                        <i class="fa-solid fa-list-check"></i> ${this.tr('katalog.btn.syarat')}
                    </button>
                    ${apply ? `<button type="button" class="btn btn-primary btn-sm" data-onclick="app.startApplication('${esc(type.id)}')">
                        <i class="fa-solid fa-paper-plane"></i> ${this.tr('katalog.btn.ajukanShort')}
                    </button>` : ''}
                </div>
            </article>`;
    }

    emptyHTML() {
        const q = this.query.trim();
        return `
            <div class="kc-empty">
                <i class="fa-solid fa-folder-open"></i>
                <p>${this.tr('katalog.kosong')}${q ? ` &ldquo;${esc(q)}&rdquo;` : ''}</p>
                <button type="button" class="btn btn-secondary btn-sm" data-onclick="catalogComponent.resetFilter()">${this.tr('katalog.kosong.reset')}</button>
            </div>`;
    }

    // ---- interaksi ----
    setCategory(category) {
        this.category = category || '';
        this.render();
    }

    setWaktu(value) {
        this.waktu = value || '';
        this.render();
    }

    setUrut(value) {
        this.urut = value || '';
        this.render();
    }

    handleSearch(query) {
        this.query = query || '';
        this.render();
    }

    // dipakai pencarian di bilah atas (app.handleGlobalSearch)
    filterByQuery(query) {
        this.query = query || '';
        this.category = '';
        this.waktu = '';
        this.urut = '';
        this.syncSelects();
        if (this.searchInput) this.searchInput.value = this.query;
        this.render();
    }

    syncSelects() {
        const w = document.getElementById('katalogWaktu'), u = document.getElementById('katalogUrut');
        if (w) w.value = this.waktu;
        if (u) u.value = this.urut;
    }

    resetFilter() {
        this.query = '';
        this.category = '';
        this.waktu = '';
        this.urut = '';
        this.syncSelects();
        if (this.searchInput) this.searchInput.value = '';
        this.render();
    }

    // Jendela rincian: deskripsi lengkap, semua syarat berkas (bernomor), dan data yang perlu diisi.
    showRequirements(id) {
        const tp = (store.letterTypes || []).find(l => l.id === id);
        const body = document.getElementById('syaratModalBody');
        const title = document.getElementById('syaratModalTitle');
        if (!tp || !body) return;
        this.modalId = id;
        if (title) title.textContent = tp.title;

        const reqs = tp.requirements || [];
        const fields = tp.fields || [];
        body.innerHTML = `
            <div class="${this.tone(tp.category)}">
                <div class="sy-top">
                    <span class="kc-icon"><i class="fa-solid ${esc(tp.icon)}"></i></span>
                    <div>
                        <span class="kc-cat">${esc(tp.category)}</span>
                        <div class="sy-desc">${esc(tp.description)}</div>
                    </div>
                </div>
                <div class="sy-meta">
                    <span class="kc-chip"><i class="fa-regular fa-clock"></i> ${this.tr('katalog.modal.estimasi')}: ${esc(tp.estTime)}</span>
                    <span class="kc-chip"><i class="fa-solid fa-paperclip"></i> ${this.tr('katalog.chip.syarat', { n: reqs.length })}</span>
                </div>
                <h4 class="sy-h"><i class="fa-solid fa-list-check"></i> ${this.tr('katalog.modal.syarat')}</h4>
                <ol class="sy-list">${reqs.map(r => `<li>${esc(r)}</li>`).join('')}</ol>
                ${fields.length ? `
                    <h4 class="sy-h"><i class="fa-solid fa-pen-to-square"></i> ${this.tr('katalog.modal.data')}</h4>
                    <ul class="sy-fields">${fields.map(f => `<li>${esc(f.label)}${f.required ? ' <span class="required">*</span>' : ''}</li>`).join('')}</ul>` : ''}
                ${this.canApply() ? '' : `<div class="vf-note" style="margin-top:1.2rem;"><i class="fa-solid fa-circle-info"></i><div>${this.tr('katalog.modal.petugas')}</div></div>`}
                <div class="sy-actions">
                    <button type="button" class="btn btn-secondary" data-onclick="app.closeModal('syaratModal')">${this.tr('katalog.modal.tutup')}</button>
                    ${this.canApply() ? `<button type="button" class="btn btn-primary" data-onclick="catalogComponent.ajukanDariModal()"><i class="fa-solid fa-paper-plane"></i> ${this.tr('katalog.btn.ajukan')}</button>` : ''}
                </div>
            </div>`;
        const mb = document.getElementById('syaratModalBody');
        if (mb) mb.scrollTop = 0;
        app.openModal('syaratModal');
    }

    ajukanDariModal() {
        const id = this.modalId;
        app.closeModal('syaratModal');
        if (id) app.startApplication(id);
    }
}

let catalogComponent;
document.addEventListener('DOMContentLoaded', () => {
    catalogComponent = new CatalogComponent();
    window.catalogComponent = catalogComponent;
});
