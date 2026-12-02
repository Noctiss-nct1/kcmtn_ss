/**
 * E-SURAT KECAMATAN - NOTIFIKASI
 *
 * Notifikasi TIDAK disimpan di server: dibangun dari data pengajuan yang sudah dimuat (store.getApplications()).
 *  - Warga   : kabar pengajuannya sendiri (diterima, diproses, perlu revisi, ditolak, surat terbit) dari riwayat status.
 *  - Admin : pengajuan baru, menunggu terlalu lama (lewat batas hari kerja), surat diterbitkan, keputusan (ditolak/revisi).
 * Status "sudah dibaca" disimpan di browser (localStorage), terpisah per akun.
 * Angka di lonceng, menu samping, dan menu bawah (HP) memakai jumlah yang belum dibaca.
 */

// Hitungan hari kerja (Senin-Jumat). Hari libur nasional belum diperhitungkan.
window.Biz = {
    // jumlah hari kerja yang sudah lewat sejak `from` sampai `to` (berdasarkan tanggal kalender)
    between(from, to) {
        const d = new Date(from); d.setHours(0, 0, 0, 0);
        const end = new Date(to); end.setHours(0, 0, 0, 0);
        let n = 0;
        while (d < end) { d.setDate(d.getDate() + 1); const w = d.getDay(); if (w !== 0 && w !== 6) n++; }
        return n;
    },
    // awal hari ke-n hari kerja setelah `from`
    add(from, days) {
        const d = new Date(from); d.setHours(0, 0, 0, 0);
        let n = 0;
        while (n < days) { d.setDate(d.getDate() + 1); const w = d.getDay(); if (w !== 0 && w !== 6) n++; }
        return d;
    },
    // batas hari kerja pelayanan: belum disentuh = 1 hari; sedang diproses = batas atas estimasi layanannya
    sla(app) {
        if (app.status === 'pending') return 1;
        const tp = (store.letterTypes || []).find(l => l.id === app.letterTypeId);
        const nums = tp && tp.estTime ? (tp.estTime.match(/\d+/g) || []).map(Number) : [];
        return nums.length ? Math.max(...nums) : 2;
    },
    isOverdue(app, now = Date.now()) {
        if (app.status !== 'pending' && app.status !== 'processing') return false;
        return this.between(app.createdAt, now) > this.sla(app);
    }
};

const NOTIF_TEXT = {
    id: {
        title: 'Notifikasi', empty: 'Belum ada notifikasi.', markAll: 'Tandai semua dibaca', close: 'Tutup',
        now: 'Baru saja', min: '{n} menit yang lalu', hour: '{n} jam yang lalu', yesterday: 'Kemarin',
        diterima: ['Pengajuan diterima', '{judul} ({id}) berhasil dikirim dan menunggu verifikasi admin.'],
        diproses: ['Pengajuan sedang diproses', '{judul} ({id}) sedang diperiksa admin kecamatan.'],
        revisi: ['Perlu perbaikan berkas', '{judul} ({id}). Catatan admin: {note}'],
        ditolak: ['Pengajuan ditolak', '{judul} ({id}). Alasan: {note}'],
        terbit: ['Surat sudah terbit', '{judul} ({id}) telah diterbitkan dengan nomor {nomor}.'],
        baru: ['Pengajuan baru masuk', '{judul} dari {nama} ({id}) menunggu verifikasi.'],
        terlambat: ['Menunggu lebih dari {sla} hari kerja', '{judul} dari {nama} ({id}) sudah menunggu {hari} hari kerja.'],
        terbitAdmin: ['Surat diterbitkan', '{judul} untuk {nama}. No. {nomor}'],
        keputusanTolak: ['Pengajuan ditolak', '{judul} untuk {nama} ({id}).'],
        keputusanRevisi: ['Diminta perbaikan berkas', '{judul} untuk {nama} ({id}).'],
        toastBaru: '📬 {n} pengajuan baru masuk', toastStatus: '🔔 Status pengajuan Anda diperbarui',
        // isi notifikasi dipecah jadi baris: sub = keterangan, note = catatan/alasan, chip = nomor yang tidak boleh terputus
        sub: {
            diterima: 'Menunggu verifikasi admin', diproses: 'Sedang diperiksa admin kecamatan', terbit: 'Surat sudah diterbitkan',
            baru: 'dari {nama}', terlambat: 'dari {nama}, sudah menunggu {hari} hari kerja', terbitAdmin: 'untuk {nama}',
            keputusanTolak: 'untuk {nama}', keputusanRevisi: 'untuk {nama}'
        },
        note: { revisi: 'Catatan admin: {note}', ditolak: 'Alasan: {note}' },
        labelNomor: 'No. Surat', labelResi: 'No. Resi'
    },
    en: {
        title: 'Notifications', empty: 'No notifications yet.', markAll: 'Mark all as read', close: 'Close',
        now: 'Just now', min: '{n} minutes ago', hour: '{n} hours ago', yesterday: 'Yesterday',
        diterima: ['Request received', '{judul} ({id}) was sent and is waiting for admin verification.'],
        diproses: ['Request in progress', '{judul} ({id}) is being reviewed by the sub-district office.'],
        revisi: ['Documents need correction', '{judul} ({id}). Admin note: {note}'],
        ditolak: ['Request rejected', '{judul} ({id}). Reason: {note}'],
        terbit: ['Letter issued', '{judul} ({id}) has been issued with number {nomor}.'],
        baru: ['New request received', '{judul} from {nama} ({id}) is waiting for verification.'],
        terlambat: ['Waiting more than {sla} working day(s)', '{judul} from {nama} ({id}) has been waiting {hari} working days.'],
        terbitAdmin: ['Letter issued', '{judul} for {nama}. No. {nomor}'],
        keputusanTolak: ['Request rejected', '{judul} for {nama} ({id}).'],
        keputusanRevisi: ['Correction requested', '{judul} for {nama} ({id}).'],
        toastBaru: '📬 {n} new request(s) received', toastStatus: '🔔 Your request status was updated',
        sub: {
            diterima: 'Waiting for admin verification', diproses: 'Being reviewed by the sub-district office', terbit: 'The letter has been issued',
            baru: 'from {nama}', terlambat: 'from {nama}, waiting {hari} working days', terbitAdmin: 'for {nama}',
            keputusanTolak: 'for {nama}', keputusanRevisi: 'for {nama}'
        },
        note: { revisi: 'Admin note: {note}', ditolak: 'Reason: {note}' },
        labelNomor: 'Letter No.', labelResi: 'Tracking No.'
    }
};

const NOTIF_STYLE = {
    diterima: { icon: 'fa-paper-plane', tone: 'blue' },
    diproses: { icon: 'fa-hourglass-half', tone: 'blue' },
    revisi: { icon: 'fa-triangle-exclamation', tone: 'amber' },
    ditolak: { icon: 'fa-circle-xmark', tone: 'red' },
    terbit: { icon: 'fa-circle-check', tone: 'green' },
    baru: { icon: 'fa-inbox', tone: 'blue' },
    terlambat: { icon: 'fa-clock', tone: 'red' },
    terbitAdmin: { icon: 'fa-circle-check', tone: 'green' },
    keputusan: { icon: 'fa-gavel', tone: 'amber' }
};

// langkah riwayat (teks dari server) -> jenis notifikasi warga
const STEP_TO_TYPE = {
    'Pengajuan Diterima': 'diterima',
    'Sedang Diproses': 'diproses',
    'Permintaan Perbaikan Berkas': 'revisi',
    'Permohonan Ditolak': 'ditolak',
    'Penerbitan Surat & TTD Digital': 'terbit'
};

class NotificationComponent {
    constructor() {
        this.items = [];
        this.knownIds = null;
        this.primed = false;  // true setelah data PERTAMA dari server masuk; baru sesudah itu kejadian baru memunculkan pesan singkat
        this.stateKey = '';
        this.read = new Set();
    }

    L() { return store.language === 'en' ? 'en' : 'id'; }

    fmt(s, vars) {
        let out = s;
        Object.keys(vars || {}).forEach(k => { out = out.split('{' + k + '}').join(vars[k] === undefined || vars[k] === null || vars[k] === '' ? '-' : vars[k]); });
        return out;
    }

    // ---- status "dibaca" (per akun, di browser) ----
    loadState() {
        const uid = store.currentRole === 'admin' ? (store.adminUser && store.adminUser.nip) : (store.currentUser && store.currentUser.nik);
        const key = `esurat_notif_${store.currentRole}_${uid || 'anon'}`;
        if (key === this.stateKey) return;
        this.stateKey = key;
        this.primed = false; // akun/peran berganti: mulai pelacakan dari awal tanpa pesan palsu
        this.knownIds = null;
        this.read = new Set();
        try {
            const s = JSON.parse(localStorage.getItem(key) || 'null');
            if (s) this.read = new Set(s.read || []);
        } catch (_) { /* abaikan */ }
    }

    saveState() {
        try { localStorage.setItem(this.stateKey, JSON.stringify({ read: [...this.read].slice(-300) })); } catch (_) { /* abaikan */ }
    }

    // Belum dibaca = id notifikasi ini belum pernah dibuka / ditandai. (Bukan berdasarkan waktu kejadian: kejadian yang
    // terjadi sebelum 'tandai semua' tetapi baru termuat sesudahnya tetap dianggap baru.)
    isUnread(it) { return !this.read.has(it.id); }

    unreadCount() { return this.items.filter(it => this.isUnread(it)).length; }

    // ---- membangun daftar dari data pengajuan ----
    build() {
        const apps = store.getApplications() || [];
        const now = Date.now();
        const recent = now - 30 * 86400000;
        const out = [];
        const tm = NOTIF_TEXT[this.L()];
        const ts = (v) => { const n = new Date(v).getTime(); return Number.isNaN(n) ? 0 : n; };

        if (store.currentRole === 'admin') {
            apps.forEach(a => {
                const nama = (a.applicant && a.applicant.nama) || '';
                const base = { appId: a.id, judul: a.letterTitle, id: a.id, nama };
                const created = ts(a.createdAt), updated = ts(a.updatedAt || a.createdAt);
                if (a.status === 'pending' || a.status === 'processing') {
                    if (Biz.isOverdue(a, now)) {
                        const sla = Biz.sla(a);
                        out.push({ ...base, key: 'terlambat', style: 'terlambat', at: Biz.add(a.createdAt, sla + 1).getTime(), vars: { ...base, sla, hari: Biz.between(a.createdAt, now) } });
                    } else if (a.status === 'pending' && created > recent) {
                        out.push({ ...base, key: 'baru', style: 'baru', at: created, vars: base });
                    }
                } else if (a.status === 'approved' && updated > recent) {
                    out.push({ ...base, key: 'terbitAdmin', style: 'terbitAdmin', at: updated, vars: { ...base, nomor: a.letterNumber } });
                } else if ((a.status === 'rejected' || a.status === 'revision') && updated > recent) {
                    out.push({ ...base, key: a.status === 'rejected' ? 'keputusanTolak' : 'keputusanRevisi', style: 'keputusan', at: updated, vars: base });
                }
            });
        } else {
            apps.forEach(a => (a.timeline || []).forEach((tl, i) => {
                const type = STEP_TO_TYPE[tl.step];
                if (!type) return;
                const at = ts(tl.at) || (i === 0 ? ts(a.createdAt) : ts(a.updatedAt));
                if (at < recent) return;
                out.push({ appId: a.id, key: type, style: type, at, idx: i, vars: { judul: a.letterTitle, id: a.id, note: tl.note, nomor: a.letterNumber } });
            }));
        }

        out.forEach((it, n) => {
            it.id = `${it.appId}:${it.key}:${it.idx === undefined ? 0 : it.idx}`;
            const pair = tm[it.key];
            it.title = this.fmt(pair[0], it.vars);
            it.desc = this.fmt(pair[1], it.vars);
            // bentuk terstruktur untuk tampilan: judul surat, keterangan, catatan, dan nomor (resi / nomor surat)
            const hasNomor = it.key === 'terbit' || it.key === 'terbitAdmin';
            it.parts = {
                main: it.vars.judul || '',
                sub: tm.sub[it.key] ? this.fmt(tm.sub[it.key], it.vars) : '',
                note: tm.note[it.key] ? this.fmt(tm.note[it.key], it.vars) : '',
                chipLabel: hasNomor ? tm.labelNomor : tm.labelResi,
                chip: hasNomor ? (it.vars.nomor || '') : (it.vars.id || '')
            };
            it.icon = NOTIF_STYLE[it.style].icon;
            it.tone = NOTIF_STYLE[it.style].tone;
        });
        out.sort((x, y) => y.at - x.at);
        return out.slice(0, 40);
    }

    // dipanggil setiap data pengajuan diperbarui (tiap ~10 detik), saat login/ganti peran, dan saat bahasa berubah
    // fromServer = true hanya saat dipanggil setelah data pengajuan baru saja diambil dari server
    refresh(fromServer = false) {
        if (!store.isLoggedIn) { this.items = []; this.knownIds = null; this.primed = false; this.updateBadges(); return; }
        this.loadState();
        const items = this.build();

        // pesan singkat untuk kejadian BARU (bukan data awal saat halaman dibuka)
        if (fromServer && this.primed && this.knownIds) {
            const fresh = items.filter(it => !this.knownIds.has(it.id) && this.isUnread(it));
            const tm = NOTIF_TEXT[this.L()];
            if (store.currentRole === 'admin') {
                const baru = fresh.filter(it => it.key === 'baru').length;
                if (baru && window.app) window.app.showToast(this.fmt(tm.toastBaru, { n: baru }), 'info');
            } else if (fresh.some(it => ['terbit', 'revisi', 'ditolak', 'diproses'].includes(it.key)) && window.app) {
                window.app.showToast(tm.toastStatus, 'info');
            }
        }
        this.knownIds = new Set(items.map(it => it.id));
        if (fromServer) this.primed = true; // data awal dari server dijadikan acuan (tanpa pesan)
        this.items = items;
        this.updateBadges();
        if (document.getElementById('notifModal') && document.getElementById('notifModal').classList.contains('active')) this.render();
    }

    updateBadges() {
        const n = this.unreadCount();
        const label = n > 99 ? '99+' : String(n);
        ['headerNotifBadge', 'notifSidebarBadge'].forEach(id => {
            const el = document.getElementById(id);
            if (!el) return;
            el.textContent = label;
            el.classList.toggle('hidden', n === 0);
        });
        document.querySelectorAll('.mobile-bottom-nav-item[data-notif]').forEach(el => {
            if (n > 0) el.setAttribute('data-badge', label); else el.removeAttribute('data-badge');
        });
    }

    relTime(at) {
        const tm = NOTIF_TEXT[this.L()];
        const diff = Date.now() - at;
        const min = Math.floor(diff / 60000);
        if (min < 1) return tm.now;
        if (min < 60) return this.fmt(tm.min, { n: min });
        const hr = Math.floor(min / 60);
        if (hr < 24) return this.fmt(tm.hour, { n: hr });
        if (hr < 48) return tm.yesterday;
        return new Date(at).toLocaleDateString(this.L() === 'en' ? 'en-GB' : 'id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
    }

    // ---- jendela notifikasi ----
    bukaDaftar() {
        this.refresh();
        this.render();
        app.openModal('notifModal');
    }

    render() {
        const tm = NOTIF_TEXT[this.L()];
        const set = (id, txt) => { const el = document.getElementById(id); if (el) el.textContent = txt; };
        set('notifModalTitle', tm.title);
        set('notifMarkAllBtn', tm.markAll);
        set('notifCloseBtn', tm.close);
        const list = document.getElementById('notifList');
        if (!list) return;
        const markAll = document.getElementById('notifMarkAllBtn');
        if (markAll) markAll.disabled = this.unreadCount() === 0;

        if (!this.items.length) {
            list.innerHTML = `<div class="notif-empty"><i class="fa-regular fa-bell-slash"></i><p>${esc(tm.empty)}</p></div>`;
            return;
        }
        list.innerHTML = this.items.map(it => {
            const unread = this.isUnread(it);
            return `
                <button type="button" class="notif-item ${unread ? 'unread' : ''}" data-onclick="notifComponent.openItem(this.dataset.id)" data-id="${esc(it.id)}">
                    <span class="notif-icon tone-${it.tone}"><i class="fa-solid ${it.icon}"></i></span>
                    <span class="notif-content">
                        <span class="notif-head">
                            <span class="notif-title">${esc(it.title)}</span>
                            <span class="notif-time">${esc(this.relTime(it.at))}</span>
                        </span>
                        <span class="notif-main">${esc(it.parts.main)}</span>
                        ${it.parts.sub ? `<span class="notif-sub">${esc(it.parts.sub)}</span>` : ''}
                        ${it.parts.note ? `<span class="notif-note">${esc(it.parts.note)}</span>` : ''}
                        ${it.parts.chip ? `<span class="notif-chip" title="${esc(it.parts.chipLabel + ': ' + it.parts.chip)}"><span class="notif-chip-label">${esc(it.parts.chipLabel)}</span><span class="notif-chip-val">${esc(it.parts.chip)}</span></span>` : ''}
                    </span>
                    ${unread ? '<span class="notif-dot" aria-label="belum dibaca"></span>' : ''}
                </button>`;
        }).join('');
    }

    markAllRead() {
        this.items.forEach(it => this.read.add(it.id));
        this.saveState();
        this.updateBadges();
        this.render();
    }

    // klik notifikasi: tandai dibaca lalu buka pengajuannya
    openItem(id) {
        const it = this.items.find(x => x.id === id);
        if (!it) return;
        this.read.add(it.id);
        this.saveState();
        this.updateBadges();
        app.closeModal('notifModal');
        if (store.currentRole === 'admin') {
            app.navigateTo('admin-verifikasi');
            if (window.adminComponent) window.adminComponent.openVerifyModal(it.appId);
        } else {
            app.navigateTo('surat-saya');
            if (window.trackingComponent) window.trackingComponent.showTrackingDetail(it.appId);
        }
    }
}

let notifComponent;
document.addEventListener('DOMContentLoaded', () => {
    notifComponent = new NotificationComponent();
    window.notifComponent = notifComponent;
});
