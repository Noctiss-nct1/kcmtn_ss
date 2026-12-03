/**
 * E-SURAT KECAMATAN - MENU PILIHAN (DROPDOWN) BUATAN SENDIRI
 *
 * Di laptop/PC, semua <select> otomatis diganti tampilannya (termasuk yang dibuat belakangan lewat innerHTML).
 * Di HP/layar sentuh dipakai pilihan BAWAAN perangkat: paling andal untuk sentuhan (menu buatan sendiri
 * ikut tertutup saat bilah alamat atau keyboard HP mengubah tinggi layar).
 * <select> asli tetap ada di DOM (tersembunyi) sehingga `.value`, `required`, `name`, event `change`,
 * dan kode lain yang membacanya TIDAK perlu diubah.
 *
 *  - Desktop : panel turun di bawah kolom (naik ke atas bila ruang bawah kurang).
 *  - Jendela laptop yang disempitkan (<=768px) setelah halaman dimuat: panel berupa lembar dari bawah.
 *  - Keyboard: panah atas/bawah, Home/End, Enter/Spasi, Esc, ketik huruf untuk melompat.
 *  - Warna titik per opsi: tambahkan data-color="green|blue|amber|red|gray" pada <option>.
 *  - Ingin tetap bawaan browser? Tambahkan atribut data-native pada <select>.
 */
(function () {
    'use strict';

    const nativeValue = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value');
    const DOT = { green: '#16a34a', blue: '#2563eb', amber: '#d97706', red: '#e11d48', gray: '#94a3b8' };
    const isMobile = () => window.matchMedia('(max-width: 768px)').matches;
    const pakaiBawaan = () => window.matchMedia('(max-width: 768px), (hover: none) and (pointer: coarse)').matches;
    let uid = 0;
    let current = null; // menu yang sedang terbuka (hanya satu)

    function labelTextFor(select) {
        let lab = select.id ? document.querySelector('label[for="' + select.id + '"]') : null;
        if (!lab) { const g = select.closest('.form-group'); lab = g ? g.querySelector('.form-label') : null; }
        return lab ? lab.textContent.replace(/\*/g, '').trim() : '';
    }

    class CSelect {
        constructor(select) {
            this.select = select;
            this.uid = ++uid;
            this.typed = '';
            this.typedTimer = null;
            this.build();
        }

        build() {
            const s = this.select;
            const wrap = document.createElement('div');
            wrap.className = 'cselect';
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'form-input cselect-trigger';
            btn.setAttribute('aria-haspopup', 'listbox');
            btn.setAttribute('aria-expanded', 'false');
            btn.innerHTML = '<span class="cselect-label"></span><i class="fa-solid fa-chevron-down cselect-chevron" aria-hidden="true"></i>';
            const title = labelTextFor(s);
            if (title) btn.setAttribute('aria-label', title);
            this.btn = btn;
            this.title = title;

            s.parentNode.insertBefore(wrap, s);
            wrap.appendChild(btn);
            wrap.appendChild(s);
            s.classList.add('cselect-native');
            s.tabIndex = -1;
            s.setAttribute('aria-hidden', 'true');

            // kode lain yang melakukan select.value = '...' harus ikut memperbarui tampilan
            const inst = this;
            Object.defineProperty(s, 'value', {
                configurable: true,
                get() { return nativeValue.get.call(this); },
                set(v) { nativeValue.set.call(this, v); inst.refresh(); }
            });
            new MutationObserver(() => this.refresh()).observe(s, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['disabled'] });
            if (s.form) s.form.addEventListener('reset', () => setTimeout(() => this.refresh(), 0));
            // validasi bawaan (required) menunjuk ke tombol, bukan ke <select> yang tersembunyi
            s.addEventListener('invalid', () => { btn.classList.add('is-invalid'); btn.focus(); });
            s.addEventListener('change', () => btn.classList.remove('is-invalid'));

            btn.addEventListener('click', () => (current && current.inst === this ? this.close() : this.open()));
            btn.addEventListener('keydown', (e) => {
                if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) { e.preventDefault(); this.open(); }
            });
            this.refresh();
        }

        refresh() {
            const s = this.select;
            const opt = s.options[s.selectedIndex];
            const label = this.btn.querySelector('.cselect-label');
            label.textContent = '';
            if (opt && opt.dataset.color && DOT[opt.dataset.color]) {
                const dot = document.createElement('span');
                dot.className = 'cselect-dot';
                dot.style.background = DOT[opt.dataset.color];
                label.appendChild(dot);
            }
            const txt = document.createElement('span');
            txt.className = 'cselect-text';
            txt.textContent = opt ? opt.textContent.trim() : '';
            label.appendChild(txt);
            this.btn.classList.toggle('is-placeholder', !opt || opt.value === '');
            this.btn.disabled = s.disabled;
        }

        open() {
            const s = this.select;
            if (s.disabled) return;
            if (current) current.inst.close();

            const mobile = isMobile();
            const panel = document.createElement('div');
            panel.className = 'cselect-panel';
            panel.id = 'cselect-panel-' + this.uid;
            panel.setAttribute('role', 'listbox');
            if (this.title) panel.setAttribute('aria-label', this.title);

            if (mobile && this.title) {
                const h = document.createElement('div');
                h.className = 'cselect-sheet-title';
                h.textContent = this.title;
                panel.appendChild(h);
            }

            const items = [];
            Array.from(s.options).forEach((o, i) => {
                const it = document.createElement('div');
                it.className = 'cselect-option';
                it.setAttribute('role', 'option');
                it.id = panel.id + '-' + i;
                it.dataset.index = String(i);
                if (o.disabled) it.classList.add('is-disabled');
                if (o.dataset.color && DOT[o.dataset.color]) {
                    const dot = document.createElement('span');
                    dot.className = 'cselect-dot';
                    dot.style.background = DOT[o.dataset.color];
                    it.appendChild(dot);
                }
                const t = document.createElement('span');
                t.className = 'cselect-option-text';
                t.textContent = o.textContent.trim();
                it.appendChild(t);
                const chk = document.createElement('i');
                chk.className = 'fa-solid fa-check cselect-check';
                chk.setAttribute('aria-hidden', 'true');
                it.appendChild(chk);
                if (i === s.selectedIndex) { it.classList.add('is-selected'); it.setAttribute('aria-selected', 'true'); }
                panel.appendChild(it);
                items.push(it);
            });

            let backdrop = null;
            if (mobile) {
                backdrop = document.createElement('div');
                backdrop.className = 'cselect-backdrop';
                document.body.appendChild(backdrop);
            }
            document.body.appendChild(panel);

            const state = { inst: this, panel, backdrop, items, active: Math.max(0, s.selectedIndex) };
            current = state;
            this.btn.setAttribute('aria-expanded', 'true');
            this.btn.setAttribute('aria-controls', panel.id);
            this.position();
            this.setActive(state.active, true);

            state.onDown = (e) => { if (!panel.contains(e.target) && !this.btn.contains(e.target)) this.close(); };
            state.onScroll = (e) => { if (!panel.contains(e.target)) this.close(); };
            state.onResize = () => this.close();
            state.onKey = (e) => this.onKey(e);
            document.addEventListener('mousedown', state.onDown, true);
            document.addEventListener('touchstart', state.onDown, true);
            window.addEventListener('scroll', state.onScroll, true);
            window.addEventListener('resize', state.onResize);
            document.addEventListener('keydown', state.onKey, true);

            panel.addEventListener('click', (e) => {
                const it = e.target.closest('.cselect-option');
                if (it && !it.classList.contains('is-disabled')) this.choose(Number(it.dataset.index));
            });
            panel.addEventListener('mousemove', (e) => {
                const it = e.target.closest('.cselect-option');
                if (it) this.setActive(Number(it.dataset.index), false);
            });
        }

        position() {
            if (!current || isMobile()) return;
            const r = this.btn.getBoundingClientRect();
            const p = current.panel;
            p.style.minWidth = r.width + 'px';
            p.style.maxWidth = Math.max(r.width, 360) + 'px';
            p.style.left = Math.max(8, Math.min(r.left, window.innerWidth - r.width - 8)) + 'px';
            const below = window.innerHeight - r.bottom - 12;
            const above = r.top - 12;
            const h = Math.min(p.scrollHeight, 320);
            if (below >= h || below >= above) {
                p.style.top = (r.bottom + 6) + 'px';
                p.style.maxHeight = Math.min(320, below) + 'px';
            } else {
                p.style.maxHeight = Math.min(320, above) + 'px';
                p.style.top = (r.top - 6 - Math.min(h, above)) + 'px';
            }
        }

        setActive(i, scroll) {
            if (!current) return;
            const { items, panel } = current;
            current.active = i;
            items.forEach((it, k) => it.classList.toggle('is-active', k === i));
            if (items[i]) {
                this.btn.setAttribute('aria-activedescendant', items[i].id);
                if (scroll) items[i].scrollIntoView({ block: 'nearest' });
            }
            return panel;
        }

        onKey(e) {
            if (!current) return;
            const n = current.items.length;
            const move = (from, dir) => {
                let i = from;
                for (let k = 0; k < n; k++) {
                    i = (i + dir + n) % n;
                    if (!current.items[i].classList.contains('is-disabled')) return i;
                }
                return from;
            };
            const stop = () => { e.preventDefault(); e.stopPropagation(); };
            switch (e.key) {
                case 'ArrowDown': stop(); this.setActive(move(current.active, 1), true); break;
                case 'ArrowUp': stop(); this.setActive(move(current.active, -1), true); break;
                case 'Home': stop(); this.setActive(move(-1, 1), true); break;
                case 'End': stop(); this.setActive(move(0, -1), true); break;
                case 'Enter':
                case ' ': stop(); this.choose(current.active); break;
                case 'Escape': stop(); this.close(); break;
                case 'Tab': this.close(); break;
                default:
                    if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
                        clearTimeout(this.typedTimer);
                        this.typed += e.key.toLowerCase();
                        this.typedTimer = setTimeout(() => { this.typed = ''; }, 600);
                        const hit = current.items.findIndex(it => !it.classList.contains('is-disabled') && it.textContent.trim().toLowerCase().startsWith(this.typed));
                        if (hit >= 0) { stop(); this.setActive(hit, true); }
                    }
            }
        }

        choose(i) {
            const s = this.select;
            if (i < 0 || i >= s.options.length) return;
            const changed = s.selectedIndex !== i;
            s.selectedIndex = i;
            this.refresh();
            this.close();
            this.btn.focus();
            if (changed) {
                s.dispatchEvent(new Event('input', { bubbles: true }));
                s.dispatchEvent(new Event('change', { bubbles: true }));
            }
        }

        close() {
            if (!current || current.inst !== this) return;
            const st = current;
            current = null;
            document.removeEventListener('mousedown', st.onDown, true);
            document.removeEventListener('touchstart', st.onDown, true);
            window.removeEventListener('scroll', st.onScroll, true);
            window.removeEventListener('resize', st.onResize);
            document.removeEventListener('keydown', st.onKey, true);
            st.panel.remove();
            if (st.backdrop) st.backdrop.remove();
            this.btn.setAttribute('aria-expanded', 'false');
            this.btn.removeAttribute('aria-activedescendant');
        }
    }

    function enhance(select) {
        if (!(select instanceof HTMLSelectElement)) return;
        if (pakaiBawaan() || select._cselect || select.multiple || select.size > 1 || select.hasAttribute('data-native')) return;
        select._cselect = new CSelect(select);
    }

    function enhanceAll(root) {
        (root || document).querySelectorAll('select').forEach(enhance);
    }

    enhanceAll(document);
    new MutationObserver((mutations) => {
        for (const m of mutations) {
            m.addedNodes.forEach(n => {
                if (n.nodeType !== 1) return;
                if (n.tagName === 'SELECT') enhance(n);
                else if (n.querySelectorAll) n.querySelectorAll('select').forEach(enhance);
            });
        }
    }).observe(document.documentElement, { childList: true, subtree: true });

    window.CSelect = { enhance, enhanceAll, refreshAll: () => document.querySelectorAll('select').forEach(s => s._cselect && s._cselect.refresh()) };
})();
