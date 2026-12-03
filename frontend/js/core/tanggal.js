/**
 * E-SURAT KECAMATAN - PEMILIH TANGGAL (KALENDER) BUATAN SENDIRI
 *
 * Semua <input type="date"> (termasuk yang dibuat belakangan lewat innerHTML) memakai kalender ini sebagai ganti
 * kalender bawaan browser. Kolom asli tetap ada di DOM (tersembunyi) dengan nilai "YYYY-MM-DD", sehingga
 * `.value`, `required`, `name`, event `input`/`change`, dan kode lain yang membacanya TIDAK perlu diubah.
 *
 *  - data-mulai="tahun" : bila masih kosong, kalender dibuka pada pilihan tahun (cocok untuk tanggal lahir).
 *  - Ingin tetap bawaan browser? Tambahkan atribut data-native.
 */
(function () {
    'use strict';

    const nativeValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
    const TAHUN_AWAL = 1900;
    let uid = 0;
    let aktif = null; // kalender yang sedang terbuka (hanya satu)

    const teks = (kunci) => (typeof t === 'function' ? t(kunci) : kunci);
    const lokal = () => (document.documentElement.lang === 'en' ? 'en-GB' : 'id-ID');
    const dua = (n) => String(n).padStart(2, '0');
    const keIso = (d) => `${d.getFullYear()}-${dua(d.getMonth() + 1)}-${dua(d.getDate())}`;
    const namaBulan = (m, gaya) => new Intl.DateTimeFormat(lokal(), { month: gaya }).format(new Date(2024, m, 1));

    function dariIso(s) {
        const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || '');
        return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null;
    }

    function buat(tag, kelas, isi) {
        const el = document.createElement(tag);
        if (kelas) el.className = kelas;
        if (isi !== undefined) el.textContent = isi;
        if (tag === 'button') el.type = 'button';
        return el;
    }

    class CDate {
        constructor(input) {
            this.input = input;
            this.uid = ++uid;
            this.pasang();
        }

        pasang() {
            const input = this.input;
            const bungkus = buat('div', 'cselect cdate');
            const tombol = buat('button', 'form-input cselect-trigger');
            tombol.setAttribute('aria-haspopup', 'dialog');
            tombol.setAttribute('aria-expanded', 'false');
            const label = buat('span', 'cselect-label');
            label.appendChild(buat('span', 'cselect-text'));
            const ikon = buat('i', 'fa-regular fa-calendar cdate-ikon');
            ikon.setAttribute('aria-hidden', 'true');
            tombol.append(label, ikon);
            this.tombol = tombol;

            const grup = input.closest('.form-group');
            const lab = (input.id && document.querySelector('label[for="' + input.id + '"]')) || (grup && grup.querySelector('.form-label'));
            this.judul = () => (lab ? lab.textContent.replace(/\*/g, '').trim() : teks('tgl.pilih'));

            input.parentNode.insertBefore(bungkus, input);
            bungkus.append(tombol, input);
            input.classList.add('cselect-native');
            input.tabIndex = -1;
            input.setAttribute('aria-hidden', 'true');

            const diri = this;
            Object.defineProperty(input, 'value', {
                configurable: true,
                get() { return nativeValue.get.call(this); },
                set(v) { nativeValue.set.call(this, v); diri.segarkan(); }
            });
            new MutationObserver(() => this.segarkan()).observe(input, { attributes: true, attributeFilter: ['disabled', 'readonly', 'value'] });
            if (input.form) input.form.addEventListener('reset', () => setTimeout(() => this.segarkan(), 0));
            input.addEventListener('invalid', () => { tombol.classList.add('is-invalid'); tombol.focus(); });
            input.addEventListener('change', () => tombol.classList.remove('is-invalid'));
            tombol.addEventListener('click', () => (aktif && aktif.inst === this ? this.tutup() : this.buka()));
            this.segarkan();
        }

        segarkan() {
            const d = dariIso(this.input.value);
            const isi = d ? new Intl.DateTimeFormat(lokal(), { day: 'numeric', month: 'long', year: 'numeric' }).format(d) : teks('tgl.pilih');
            this.tombol.querySelector('.cselect-text').textContent = isi;
            this.tombol.classList.toggle('is-placeholder', !d);
            this.tombol.setAttribute('aria-label', this.judul() + ': ' + isi);
            this.tombol.disabled = this.input.disabled || this.input.readOnly;
        }

        buka() {
            if (this.tombol.disabled) return;
            if (aktif) aktif.inst.tutup();
            const panel = buat('div', 'cselect-panel cdate-panel');
            panel.id = 'cdate-panel-' + this.uid;
            panel.setAttribute('role', 'dialog');
            panel.setAttribute('aria-label', this.judul());

            const dipilih = dariIso(this.input.value);
            const dasar = dipilih || new Date();
            const keadaan = {
                inst: this, panel,
                tahun: dasar.getFullYear(), bulan: dasar.getMonth(),
                tampilan: !dipilih && this.input.dataset.mulai === 'tahun' ? 'tahun' : 'hari'
            };
            aktif = keadaan;
            this.tombol.setAttribute('aria-expanded', 'true');
            keadaan.lapisan = window.Lapisan.pasang(this.tombol, panel, () => this.tutup());
            keadaan.tombolKeyboard = (e) => this.keyboard(e);
            document.addEventListener('keydown', keadaan.tombolKeyboard, true);
            this.gambar();
        }

        gambar(fokusTanggal) {
            if (!aktif || aktif.inst !== this) return;
            const k = aktif, panel = k.panel;
            panel.textContent = '';
            if (k.lapisan.lembar) panel.appendChild(buat('div', 'cselect-sheet-title', this.judul()));

            const kepala = buat('div', 'cdate-kepala');
            const geser = (arah, ikon, nama) => {
                const b = buat('button', 'cdate-geser');
                b.setAttribute('aria-label', teks(nama));
                b.appendChild(buat('i', 'fa-solid ' + ikon));
                b.addEventListener('click', () => {
                    const d = new Date(k.tahun, k.bulan + arah, 1);
                    if (d.getFullYear() < TAHUN_AWAL) return;
                    k.tahun = d.getFullYear(); k.bulan = d.getMonth(); k.tampilan = 'hari';
                    this.gambar();
                });
                return b;
            };
            const pilih = (jenis, isi) => {
                const b = buat('button', 'cdate-pilih cdate-pilih-' + jenis + (k.tampilan === jenis ? ' is-active' : ''), isi + ' ▾');
                b.addEventListener('click', () => { k.tampilan = k.tampilan === jenis ? 'hari' : jenis; this.gambar(); });
                return b;
            };
            kepala.append(geser(-1, 'fa-chevron-left', 'tgl.sebelumnya'), pilih('bulan', namaBulan(k.bulan, 'long')), pilih('tahun', String(k.tahun)), geser(1, 'fa-chevron-right', 'tgl.berikutnya'));
            panel.appendChild(kepala);

            const badan = buat('div', 'cdate-badan');
            panel.appendChild(badan);
            if (k.tampilan === 'tahun') this.gambarTahun(badan);
            else if (k.tampilan === 'bulan') this.gambarBulan(badan);
            else this.gambarHari(badan);

            const kaki = buat('div', 'cdate-kaki');
            const hapus = buat('button', 'cdate-aksi cdate-hapus', teks('tgl.hapus'));
            hapus.addEventListener('click', () => this.simpan(''));
            const kini = buat('button', 'cdate-aksi', teks('tgl.hariIni'));
            kini.addEventListener('click', () => this.simpan(keIso(new Date())));
            kaki.append(hapus, kini);
            panel.appendChild(kaki);

            k.lapisan.posisi();
            const tahunAktif = badan.querySelector('.cdate-kotak-tahun .is-selected');
            if (tahunAktif) {
                const daftar = tahunAktif.parentNode;
                daftar.scrollTop = tahunAktif.offsetTop - daftar.offsetTop - daftar.clientHeight / 2 + tahunAktif.offsetHeight / 2;
            }
            const sasaran = (fokusTanggal && badan.querySelector(`[data-iso="${fokusTanggal}"]`)) || badan.querySelector('.is-selected') || badan.querySelector('.is-today');
            if (sasaran) sasaran.focus({ preventScroll: true });
        }

        gambarHari(badan) {
            const k = aktif;
            const kisi = buat('div', 'cdate-hari');
            // Senin lebih dulu; 1 Januari 2024 jatuh pada hari Senin
            for (let i = 0; i < 7; i++) kisi.appendChild(buat('span', 'cdate-nama', new Intl.DateTimeFormat(lokal(), { weekday: 'short' }).format(new Date(2024, 0, 1 + i))));
            const kosong = (new Date(k.tahun, k.bulan, 1).getDay() + 6) % 7;
            for (let i = 0; i < kosong; i++) kisi.appendChild(buat('span'));
            const jumlah = new Date(k.tahun, k.bulan + 1, 0).getDate();
            const dipilih = this.input.value, hariIni = keIso(new Date());
            for (let n = 1; n <= jumlah; n++) {
                const iso = `${k.tahun}-${dua(k.bulan + 1)}-${dua(n)}`;
                const b = buat('button', 'cdate-tgl', String(n));
                b.dataset.iso = iso;
                if (iso === hariIni) b.classList.add('is-today');
                if (iso === dipilih) { b.classList.add('is-selected'); b.setAttribute('aria-current', 'date'); }
                b.addEventListener('click', () => this.simpan(iso));
                kisi.appendChild(b);
            }
            badan.appendChild(kisi);
        }

        gambarBulan(badan) {
            const k = aktif;
            const kisi = buat('div', 'cdate-kotak cdate-kotak-bulan');
            for (let m = 0; m < 12; m++) {
                const b = buat('button', 'cdate-item' + (m === k.bulan ? ' is-selected' : ''), namaBulan(m, 'short'));
                b.addEventListener('click', () => { k.bulan = m; k.tampilan = 'hari'; this.gambar(); });
                kisi.appendChild(b);
            }
            badan.appendChild(kisi);
        }

        gambarTahun(badan) {
            const k = aktif;
            const kisi = buat('div', 'cdate-kotak cdate-kotak-tahun');
            const akhir = Math.max(new Date().getFullYear() + 10, k.tahun);
            for (let y = akhir; y >= Math.min(TAHUN_AWAL, k.tahun); y--) {
                const b = buat('button', 'cdate-item' + (y === k.tahun ? ' is-selected' : ''), String(y));
                b.addEventListener('click', () => { k.tahun = y; k.tampilan = 'bulan'; this.gambar(); });
                kisi.appendChild(b);
            }
            badan.appendChild(kisi);
        }

        keyboard(e) {
            if (!aktif || aktif.inst !== this) return;
            if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); this.tutup(); this.tombol.focus({ preventScroll: true }); return; }
            const langkah = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
            const iso = document.activeElement && document.activeElement.dataset && document.activeElement.dataset.iso;
            if (!langkah || !iso) return;
            e.preventDefault();
            const d = dariIso(iso);
            d.setDate(d.getDate() + langkah);
            aktif.tahun = d.getFullYear(); aktif.bulan = d.getMonth();
            this.gambar(keIso(d));
        }

        simpan(iso) {
            const berubah = this.input.value !== iso;
            this.input.value = iso;
            this.tutup();
            this.tombol.focus({ preventScroll: true });
            if (berubah) {
                this.input.dispatchEvent(new Event('input', { bubbles: true }));
                this.input.dispatchEvent(new Event('change', { bubbles: true }));
            }
        }

        tutup() {
            if (!aktif || aktif.inst !== this) return;
            const k = aktif;
            aktif = null;
            document.removeEventListener('keydown', k.tombolKeyboard, true);
            k.lapisan.lepas();
            this.tombol.setAttribute('aria-expanded', 'false');
        }
    }

    function tingkatkan(input) {
        if (!(input instanceof HTMLInputElement) || input.type !== 'date') return;
        if (input._cdate || input.hasAttribute('data-native')) return;
        input._cdate = new CDate(input);
    }
    const semua = (akar) => akar.querySelectorAll('input[type="date"]').forEach(tingkatkan);
    const segarkanSemua = () => document.querySelectorAll('input[type="date"]').forEach(i => i._cdate && i._cdate.segarkan());

    semua(document);
    new MutationObserver((perubahan) => {
        for (const m of perubahan) {
            m.addedNodes.forEach(n => {
                if (n.nodeType !== 1) return;
                if (n.tagName === 'INPUT') tingkatkan(n);
                else if (n.querySelectorAll) semua(n);
            });
        }
    }).observe(document.documentElement, { childList: true, subtree: true });
    // ganti bahasa -> nama bulan pada kolom ikut berganti
    new MutationObserver(segarkanSemua).observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });

    window.CDate = { tingkatkan, segarkanSemua };
})();
