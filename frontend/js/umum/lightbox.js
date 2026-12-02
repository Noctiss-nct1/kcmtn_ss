/**
 * E-SURAT KECAMATAN - LIGHTBOX (pratinjau berkas layar penuh)
 *
 * Lightbox.open(items, startIndex, { resolve })
 *   items   : [{ title, name, ref, kind: 'image' | 'pdf' }]
 *   resolve : (ref, fresh) => Promise<url>  — mengubah ref (path storage / URL) menjadi URL yang bisa dibuka
 *
 * Tampil di atas semua jendela lain. Fitur: panah kiri/kanan antar berkas (juga geser jari di HP), zoom (tombol,
 * roda mouse, ketuk dua kali), geser gambar saat diperbesar, buka di tab baru, Esc untuk menutup.
 * PDF tidak bisa ditanam (CSP melarang frame/object) sehingga ditampilkan sebagai kartu dengan tombol "Buka PDF".
 */
window.Lightbox = (function () {
    'use strict';

    const MIN = 1, MAX = 5;
    let root = null, els = {};
    let st = { items: [], index: 0, resolve: null, zoom: 1, x: 0, y: 0, token: 0, opener: null };
    let drag = null, swipe = null, moved = false;

    function make(tag, cls, html) {
        const e = document.createElement(tag);
        if (cls) e.className = cls;
        if (html) e.innerHTML = html;
        return e;
    }

    function build() {
        root = make('div', 'lb');
        root.setAttribute('role', 'dialog');
        root.setAttribute('aria-modal', 'true');
        root.setAttribute('aria-label', 'Pratinjau berkas');
        root.innerHTML = `
            <div class="lb-top">
                <div class="lb-title"><span class="lb-title-text"></span><span class="lb-count"></span></div>
                <div class="lb-tools">
                    <button type="button" class="lb-btn" data-act="zoomout" aria-label="Perkecil"><i class="fa-solid fa-minus"></i></button>
                    <span class="lb-zoom" aria-live="polite">100%</span>
                    <button type="button" class="lb-btn" data-act="zoomin" aria-label="Perbesar"><i class="fa-solid fa-plus"></i></button>
                    <button type="button" class="lb-btn" data-act="reset" aria-label="Ukuran semula"><i class="fa-solid fa-expand"></i></button>
                    <button type="button" class="lb-btn" data-act="newtab" aria-label="Buka di tab baru"><i class="fa-solid fa-up-right-from-square"></i></button>
                    <button type="button" class="lb-btn lb-close" data-act="close" aria-label="Tutup"><i class="fa-solid fa-xmark"></i></button>
                </div>
            </div>
            <button type="button" class="lb-nav lb-prev" data-act="prev" aria-label="Berkas sebelumnya"><i class="fa-solid fa-chevron-left"></i></button>
            <div class="lb-stage">
                <img class="lb-img" alt="" draggable="false">
                <div class="lb-state"></div>
            </div>
            <button type="button" class="lb-nav lb-next" data-act="next" aria-label="Berkas berikutnya"><i class="fa-solid fa-chevron-right"></i></button>
        `;
        els = {
            title: root.querySelector('.lb-title-text'), count: root.querySelector('.lb-count'), zoom: root.querySelector('.lb-zoom'),
            stage: root.querySelector('.lb-stage'), img: root.querySelector('.lb-img'), state: root.querySelector('.lb-state'),
            prev: root.querySelector('.lb-prev'), next: root.querySelector('.lb-next')
        };
        document.body.appendChild(root);

        root.addEventListener('click', (e) => {
            const b = e.target.closest('[data-act]');
            if (b) { act(b.dataset.act); return; }
            if (moved) { moved = false; return; } // selesai menggeser, bukan klik
            if (e.target === els.stage || e.target === root) close(); // klik area gelap = tutup
        });
        els.stage.addEventListener('wheel', (e) => {
            if (!isImage()) return;
            e.preventDefault();
            setZoom(st.zoom * (e.deltaY < 0 ? 1.15 : 1 / 1.15));
        }, { passive: false });
        els.img.addEventListener('dblclick', () => setZoom(st.zoom > 1 ? 1 : 2.5));

        // geser gambar saat diperbesar / geser jari untuk ganti berkas saat tidak diperbesar
        els.stage.addEventListener('pointerdown', (e) => {
            moved = false;
            if (!isImage() || (e.target !== els.img && e.target !== els.stage)) return;
            els.stage.setPointerCapture(e.pointerId);
            if (st.zoom > 1) drag = { sx: e.clientX, sy: e.clientY, ox: st.x, oy: st.y };
            else swipe = { sx: e.clientX, sy: e.clientY };
        });
        els.stage.addEventListener('pointermove', (e) => {
            const o = drag || swipe;
            if (o && Math.hypot(e.clientX - o.sx, e.clientY - o.sy) > 5) moved = true;
            if (drag) { st.x = drag.ox + (e.clientX - drag.sx); st.y = drag.oy + (e.clientY - drag.sy); apply(); }
        });
        const endPtr = (e) => {
            if (swipe) {
                const dx = e.clientX - swipe.sx, dy = e.clientY - swipe.sy;
                if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) go(dx < 0 ? 1 : -1);
            }
            drag = null; swipe = null;
        };
        els.stage.addEventListener('pointerup', endPtr);
        els.stage.addEventListener('pointercancel', endPtr);
    }

    const isImage = () => st.items[st.index] && st.items[st.index].kind !== 'pdf' && els.img.classList.contains('is-ready');

    function apply() {
        els.img.style.transform = `translate(${st.x}px, ${st.y}px) scale(${st.zoom})`;
        els.zoom.textContent = Math.round(st.zoom * 100) + '%';
        els.stage.classList.toggle('is-zoomed', st.zoom > 1);
    }

    function setZoom(z) {
        st.zoom = Math.min(MAX, Math.max(MIN, z));
        if (st.zoom === 1) { st.x = 0; st.y = 0; }
        apply();
    }

    function setState(html) {
        els.state.innerHTML = html || '';
        els.state.style.display = html ? 'flex' : 'none';
    }

    async function show(i) {
        const item = st.items[i];
        if (!item) return;
        const token = ++st.token;
        st.index = i; st.zoom = 1; st.x = 0; st.y = 0;
        els.title.textContent = item.title || item.name || 'Berkas';
        els.title.title = item.name || '';
        els.count.textContent = st.items.length > 1 ? `${i + 1} / ${st.items.length}` : '';
        els.prev.style.display = els.next.style.display = st.items.length > 1 ? '' : 'none';
        els.img.classList.remove('is-ready');
        els.img.removeAttribute('src');
        apply();

        if (!item.ref) { setState('<i class="fa-solid fa-file-circle-xmark"></i><p>Berkas ini tidak tersimpan di server.</p>'); return; }

        setState('<i class="fa-solid fa-spinner fa-spin"></i><p>Memuat berkas...</p>');
        let url;
        try {
            url = await st.resolve(item.ref, false);
        } catch (err) {
            if (token === st.token) setState(`<i class="fa-solid fa-triangle-exclamation"></i><p>${esc(err.message || 'Gagal memuat berkas.')}</p><button type="button" class="btn btn-secondary btn-sm" data-act="retry">Coba lagi</button>`);
            return;
        }
        if (token !== st.token) return; // pengguna sudah pindah ke berkas lain

        if (item.kind === 'pdf') {
            setState(`<i class="fa-solid fa-file-pdf lb-pdf-icon"></i><p><strong>${esc(item.name || 'Dokumen PDF')}</strong></p><p class="lb-hint">PDF dibuka di tab baru.</p><button type="button" class="btn btn-primary" data-act="newtab"><i class="fa-solid fa-up-right-from-square"></i> Buka PDF</button>`);
            return;
        }
        const probe = new Image();
        probe.onload = () => {
            if (token !== st.token) return;
            els.img.alt = item.name || '';
            els.img.src = url;
            els.img.classList.add('is-ready');
            setState('');
            apply();
        };
        probe.onerror = () => {
            if (token === st.token) setState('<i class="fa-solid fa-image"></i><p>Gambar tidak dapat ditampilkan.</p><button type="button" class="btn btn-secondary btn-sm" data-act="retry">Coba lagi</button>');
        };
        probe.src = url;
    }

    function go(d) {
        if (st.items.length < 2) return;
        show((st.index + d + st.items.length) % st.items.length);
    }

    async function newTab() {
        const item = st.items[st.index];
        if (!item || !item.ref) return;
        const w = window.open('', '_blank'); // dibuka dulu (sinkron) agar tidak diblokir pop-up
        try {
            const url = await st.resolve(item.ref, true); // tautan baru (yang lama berlaku 2 menit saja)
            if (w) { w.opener = null; w.location.href = url; }
        } catch (err) {
            if (w) w.close();
            if (window.app) window.app.showToast(esc(err.message || 'Gagal membuka berkas.'), 'error');
        }
    }

    function act(name) {
        switch (name) {
            case 'close': close(); break;
            case 'prev': go(-1); break;
            case 'next': go(1); break;
            case 'zoomin': if (isImage()) setZoom(st.zoom * 1.3); break;
            case 'zoomout': if (isImage()) setZoom(st.zoom / 1.3); break;
            case 'reset': setZoom(1); break;
            case 'newtab': newTab(); break;
            case 'retry': show(st.index); break;
        }
    }

    function onKey(e) {
        if (!root || !root.classList.contains('is-open')) return;
        const map = { Escape: 'close', ArrowLeft: 'prev', ArrowRight: 'next', '+': 'zoomin', '=': 'zoomin', '-': 'zoomout', '0': 'reset' };
        if (map[e.key]) { e.preventDefault(); e.stopPropagation(); act(map[e.key]); }
    }

    function open(items, start, opts) {
        if (!items || !items.length) return;
        if (!root) { build(); document.addEventListener('keydown', onKey, true); }
        st.items = items;
        st.resolve = (opts && opts.resolve) || (async (ref) => ref);
        st.opener = document.activeElement;
        root.classList.add('is-open');
        root.querySelector('.lb-close').focus();
        show(Math.min(Math.max(start || 0, 0), items.length - 1));
    }

    function close() {
        if (!root) return;
        root.classList.remove('is-open');
        st.token++;
        els.img.removeAttribute('src');
        if (st.opener && st.opener.focus) { try { st.opener.focus(); } catch (_) { } }
    }

    return { open, close, isOpen: () => !!root && root.classList.contains('is-open') };
})();
