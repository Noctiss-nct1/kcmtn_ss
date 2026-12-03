/**
 * E-SURAT KECAMATAN - LAPISAN POP-UP (dipakai menu pilihan & kalender buatan sendiri)
 *
 *  - HP / layar sentuh : lembar dari bawah layar + latar gelap. HANYA tertutup bila pengguna mengetuk latar,
 *                        memilih, menekan Esc, atau pindah halaman. Perubahan tinggi layar (bilah alamat,
 *                        keyboard HP) dan guliran sengaja diabaikan agar menu tidak hilang sendiri.
 *  - Laptop            : panel menempel di bawah/atas kolom; tertutup bila klik di luar, digulir, atau diubah ukurannya.
 */
(function () {
    'use strict';

    const pakaiLembar = () => window.matchMedia('(max-width: 768px), (hover: none) and (pointer: coarse)').matches;

    function pasang(tombol, panel, tutup) {
        const lembar = pakaiLembar();
        const pelepas = [];
        const dengar = (target, jenis, fn, opsi) => {
            target.addEventListener(jenis, fn, opsi);
            pelepas.push(() => target.removeEventListener(jenis, fn, opsi));
        };
        let latar = null;

        if (lembar) {
            // keyboard HP yang masih terbuka akan menutupi lembar di bawah layar
            const aktif = document.activeElement;
            if (aktif && aktif.matches && aktif.matches('input, textarea')) aktif.blur();
            panel.classList.add('is-sheet');
            latar = document.createElement('div');
            latar.className = 'cselect-backdrop';
            document.body.appendChild(latar);
            // ditutup pada "click" (bukan sentuhan pertama) agar ketukan tidak tembus ke elemen di bawahnya
            const dibuka = Date.now();
            dengar(latar, 'click', () => { if (Date.now() - dibuka > 250) tutup(); });
        }
        document.body.appendChild(panel);

        function posisi() {
            if (lembar) return;
            const r = tombol.getBoundingClientRect();
            panel.style.minWidth = r.width + 'px';
            panel.style.maxWidth = Math.max(r.width, 360) + 'px';
            panel.style.maxHeight = '';
            const bawah = window.innerHeight - r.bottom - 12;
            const atas = r.top - 12;
            const kalender = panel.classList.contains('cdate-panel');
            const batas = kalender ? 440 : 320;
            const tinggi = Math.min(panel.scrollHeight + 2, batas);
            if (kalender && bawah < tinggi && atas < tinggi) {
                // kalender harus utuh: bila tidak muat di atas maupun bawah kolom, boleh menutupi kolomnya
                panel.style.maxHeight = (window.innerHeight - 16) + 'px';
                panel.style.top = Math.max(8, window.innerHeight - tinggi - 8) + 'px';
            } else if (bawah >= tinggi || bawah >= atas) {
                panel.style.top = (r.bottom + 6) + 'px';
                panel.style.maxHeight = Math.min(batas, bawah) + 'px';
            } else {
                panel.style.maxHeight = Math.min(batas, atas) + 'px';
                panel.style.top = (r.top - 6 - Math.min(tinggi, atas)) + 'px';
            }
            panel.style.left = Math.max(8, Math.min(r.left, window.innerWidth - panel.offsetWidth - 8)) + 'px';
        }

        if (!lembar) {
            const diLuar = (e) => { if (!panel.contains(e.target) && !tombol.contains(e.target)) tutup(); };
            dengar(document, 'mousedown', diLuar, true);
            dengar(document, 'touchstart', diLuar, true);
            dengar(window, 'scroll', (e) => { if (!panel.contains(e.target)) tutup(); }, true);
            dengar(window, 'resize', tutup);
        }
        dengar(window, 'hashchange', tutup);

        return {
            lembar,
            posisi,
            lepas() {
                pelepas.forEach(f => f());
                panel.remove();
                if (latar) latar.remove();
            }
        };
    }

    window.Lapisan = { pasang, pakaiLembar };
})();
