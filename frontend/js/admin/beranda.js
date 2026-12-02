/**
 * E-SURAT KECAMATAN - BERANDA ADMIN
 * Ringkasan pekerjaan dari data pengajuan yang sudah dimuat: angka status, antrean yang perlu tindakan
 * (yang terlambat di urutan paling atas), dan aktivitas terakhir. Semua kartu angka bisa diklik.
 */
class AdminHome {
    apps() {
        // cache pengajuan terbaru dari server (diperbarui setiap data dimuat)
        return store.getApplications() || [];
    }

    greeting() {
        const h = new Date().getHours();
        const part = h < 11 ? 'pagi' : h < 15 ? 'siang' : h < 18 ? 'sore' : 'malam';
        const nama = (store.adminUser && store.adminUser.nama) || 'Admin';
        return `Selamat ${part}, ${nama}`;
    }

    umur(a) {
        const n = Biz.between(a.createdAt, Date.now());
        return n === 0 ? 'Masuk hari ini' : `Menunggu ${n} hari kerja`;
    }

    rel(v) {
        const diff = Date.now() - new Date(v).getTime();
        const min = Math.floor(diff / 60000);
        if (min < 1) return 'Baru saja';
        if (min < 60) return `${min} menit lalu`;
        const hr = Math.floor(min / 60);
        if (hr < 24) return `${hr} jam lalu`;
        if (hr < 48) return 'Kemarin';
        return new Date(v).toLocaleDateString('id-ID', { day: 'numeric', month: 'short' });
    }

    render() {
        if (store.currentRole !== 'admin') return;
        const statsEl = document.getElementById('adminHomeStats');
        if (!statsEl) return;

        const apps = this.apps();
        const now = Date.now();
        const monthStart = new Date(); monthStart.setDate(1); monthStart.setHours(0, 0, 0, 0);
        const todayStart = new Date(); todayStart.setHours(0, 0, 0, 0);

        const pending = apps.filter(a => a.status === 'pending');
        const processing = apps.filter(a => a.status === 'processing');
        const overdue = apps.filter(a => Biz.isOverdue(a, now));
        const approved = apps.filter(a => a.status === 'approved');
        const approvedMonth = approved.filter(a => new Date(a.updatedAt || a.createdAt) >= monthStart);
        const approvedToday = approved.filter(a => new Date(a.updatedAt || a.createdAt) >= todayStart);

        document.getElementById('adminHomeGreeting').textContent = this.greeting();
        const need = pending.length + processing.length;
        document.getElementById('adminHomeSub').textContent = need
            ? `Ada ${need} pengajuan yang perlu ditangani${overdue.length ? `, ${overdue.length} di antaranya melewati batas waktu` : ''}.`
            : 'Semua pengajuan sudah ditangani. Tidak ada antrean saat ini.';

        const stat = (tone, icon, num, label, sub, target) => `
            <button type="button" class="ah-stat tone-${tone}" data-onclick="adminHome.goto('${target}')">
                <span class="ah-stat-icon"><i class="fa-solid ${icon}"></i></span>
                <span class="ah-stat-num">${num}</span>
                <span class="ah-stat-label">${esc(label)}</span>
                <span class="ah-stat-sub">${esc(sub)}</span>
            </button>`;
        statsEl.innerHTML =
            stat('blue', 'fa-inbox', pending.length, 'Menunggu verifikasi', 'Belum disentuh admin', 'pending') +
            stat('amber', 'fa-hourglass-half', processing.length, 'Sedang diproses', 'Dalam pemeriksaan', 'pending') +
            stat(overdue.length ? 'red' : 'slate', 'fa-clock', overdue.length, 'Melewati batas waktu', 'Lebih dari estimasi layanan', 'pending') +
            stat('green', 'fa-circle-check', approvedMonth.length, 'Surat terbit bulan ini', `${approvedToday.length} terbit hari ini`, 'approved');

        // antrean: yang terlambat dulu, lalu yang paling lama menunggu
        const queue = [...pending, ...processing].sort((x, y) => {
            const ox = Biz.isOverdue(x, now) ? 0 : 1, oy = Biz.isOverdue(y, now) ? 0 : 1;
            return ox - oy || new Date(x.createdAt) - new Date(y.createdAt);
        });
        document.getElementById('adminHomeQueueCount').textContent = queue.length ? String(queue.length) : '';
        document.getElementById('adminHomeQueue').innerHTML = queue.length
            ? queue.slice(0, 6).map(a => {
                const late = Biz.isOverdue(a, now);
                return `
                <div class="ah-row">
                    <div class="ah-row-main">
                        <div class="ah-row-top"><span class="ah-resi">${esc(a.id)}</span>${late ? '<span class="ah-late">Terlambat</span>' : ''}${a.status === 'processing' ? '<span class="ah-proc">Diproses</span>' : ''}</div>
                        <strong class="ah-row-title">${esc(a.letterTitle)}</strong>
                        <span class="ah-row-sub">${esc((a.applicant && a.applicant.nama) || '-')} &middot; ${esc(this.umur(a))}</span>
                    </div>
                    <button type="button" class="btn btn-primary btn-sm" data-onclick="adminComponent.openVerifyModal('${esc(a.id)}')">Periksa</button>
                </div>`;
            }).join('') + (queue.length > 6 ? `<button type="button" class="ah-more" data-onclick="adminHome.goto('pending')">Lihat semua ${queue.length} pengajuan <i class="fa-solid fa-arrow-right"></i></button>` : '')
            : '<div class="ah-empty"><i class="fa-solid fa-circle-check"></i><p>Tidak ada antrean. Semua pengajuan sudah ditangani.</p></div>';

        // aktivitas terakhir: pengajuan yang paling baru berubah
        const LABEL = { pending: ['Masuk', 'blue'], processing: ['Diproses', 'amber'], approved: ['Diterbitkan', 'green'], rejected: ['Ditolak', 'red'], revision: ['Revisi', 'amber'] };
        const recent = [...apps].sort((x, y) => new Date(y.updatedAt || y.createdAt) - new Date(x.updatedAt || x.createdAt)).slice(0, 5);
        document.getElementById('adminHomeRecent').innerHTML = recent.length
            ? `<ul class="ah-feed">${recent.map(a => {
                const [txt, tone] = LABEL[a.status] || LABEL.pending;
                return `<li><span class="ah-feed-dot tone-${tone}"></span><div><strong>${esc(txt)}</strong> &middot; ${esc(a.letterTitle)}<br><small>${esc((a.applicant && a.applicant.nama) || '-')} &middot; ${esc(this.rel(a.updatedAt || a.createdAt))}</small></div></li>`;
            }).join('')}</ul>`
            : '<div class="ah-empty"><i class="fa-regular fa-folder-open"></i><p>Belum ada aktivitas.</p></div>';
    }

    // klik kartu angka: buka daftar verifikasi pada tab yang sesuai
    goto(filter) {
        app.navigateTo('admin-verifikasi');
        if (window.adminComponent) window.adminComponent.setFilter(filter === 'approved' ? 'approved' : 'pending');
    }
}

let adminHome;
document.addEventListener('DOMContentLoaded', () => {
    adminHome = new AdminHome();
    window.adminHome = adminHome;
});
