/**
 * E-SURAT KECAMATAN - TRACKING & STATUS COMPONENT
 * Renders citizen request cards, visual progress timeline, status badges, and print triggers.
 */

class TrackingComponent {
    constructor() {
        this.container = document.getElementById('userRequestsList');
        this.currentFilter = 'all';
        this.cachedApps = [];

        this.init();
    }

    init() {
        this.loadAndRender();
        this.bindEvents();
        this.initRealtimeStream();
    }

    initRealtimeStream() {
        if (window.api && typeof window.api.subscribeToApplications === 'function') {
            window.api.subscribeToApplications((payload) => {
                this.loadAndRender();
            });
        }

    }

    bindEvents() {
        // Bind both tab-line-btn and pill-btn
        const filterBtns = document.querySelectorAll('.tab-line-btn, .pill-btn');
        filterBtns.forEach(btn => {
            btn.addEventListener('click', (e) => {
                const filter = btn.getAttribute('data-filter') || 'all';
                this.currentFilter = filter;

                document.querySelectorAll('.tab-line-btn, .pill-btn').forEach(b => {
                    if (b.getAttribute('data-filter') === filter) {
                        b.classList.add('active');
                    } else {
                        b.classList.remove('active');
                    }
                });

                // Admin mode: refresh all citizen apps; Citizen mode: render own apps
                if (window.app && window.app.currentRole === 'admin') {
                    this.loadAllAppsAndRender();
                } else {
                    this.renderUserRequests();
                }
            });
        });
    }

    // Sinkronisasi dari API khusus akun warga yang sedang login lalu render
    async loadAndRender() {
        const currentUserNik = store.currentUser ? store.currentUser.nik : null;

        try {
            if (window.api && typeof window.api.getApplications === 'function') {
                const apiApps = await window.api.getApplications(currentUserNik);
                this.cachedApps = apiApps || [];
            } else {
                this.cachedApps = store.getUserApplications(currentUserNik);
            }
        } catch (err) {
            console.warn('Tracking: Cloud API tidak tersedia, menggunakan data lokal akun ini:', err.message);
            this.cachedApps = store.getUserApplications(currentUserNik);
        }

        this.renderUserRequests();
    }

    renderUserRequests(highlightId = '') {
        if (!this.container) return;

        const currentUserNik = store.currentUser ? store.currentUser.nik : null;
        const allApps = (this.cachedApps && this.cachedApps.length > 0 ? this.cachedApps : store.getUserApplications(currentUserNik))
            .filter(a => !currentUserNik || (a.applicant && String(a.applicant.nik).trim() === String(currentUserNik).trim()));

        let filtered = allApps;
        if (this.currentFilter === 'proses') {
            filtered = allApps.filter(a => a.status === 'pending' || a.status === 'processing');
        } else if (this.currentFilter === 'selesai') {
            filtered = allApps.filter(a => a.status === 'approved');
        } else if (this.currentFilter === 'revisi') {
            filtered = allApps.filter(a => a.status === 'rejected' || a.status === 'revision');
        }

        if (filtered.length === 0) {
            this.container.innerHTML = `
                <div class="card p-8 text-center text-slate-500" style="padding: 2.5rem 1rem; border-radius: 14px;">
                    <i class="fa-solid fa-folder-open text-4xl mb-3 text-slate-300" style="font-size: 2.5rem; color: var(--text-muted); margin-bottom: 0.75rem;"></i>
                    <p class="font-bold text-slate-700" style="font-weight: 700; color: var(--text-primary);">Belum ada pengajuan surat pada akun Anda</p>
                    <p class="text-xs text-slate-500 mt-1" style="font-size: 0.75rem; color: var(--text-secondary); margin-top: 0.25rem;">Semua surat yang Anda ajukan akan muncul di sini secara privat.</p>
                </div>
            `;
            return;
        }

        this.container.innerHTML = filtered.map(app => this.createRequestCardHTML(app, highlightId)).join('');
        this.renderDashboardRecent();
    }

    renderDashboardRecent() {
        const recentEl = document.getElementById('dashboardRecentAppsList');
        if (!recentEl) return;

        const currentUserNik = store.currentUser ? store.currentUser.nik : null;
        const allApps = (this.cachedApps && this.cachedApps.length > 0 ? this.cachedApps : store.getUserApplications(currentUserNik))
            .filter(a => !currentUserNik || (a.applicant && String(a.applicant.nik).trim() === String(currentUserNik).trim()));
            
        const recent2 = allApps.slice(0, 2);

        if (recent2.length === 0) {
            recentEl.innerHTML = `
                <div class="card p-4 text-center text-slate-400" style="font-size:0.8rem; border-radius:12px;">
                    Belum ada pengajuan terbaru pada akun ini.
                </div>
            `;
            return;
        }

        recentEl.innerHTML = recent2.map(app => this.createRequestCardHTML(app)).join('');
    }

    // ---- Admin: Load ALL citizen applications (no NIK filter) ----
    async loadAllAppsAndRender() {
        const container = document.getElementById('userRequestsList');
        if (!container) return;

        // Show loading indicator
        container.innerHTML = `
            <div class="card p-8 text-center" style="padding: 2rem 1rem; border-radius: 14px;">
                <i class="fa-solid fa-spinner fa-spin text-3xl" style="font-size: 2rem; color: var(--brand); margin-bottom: 0.75rem;"></i>
                <p style="color: var(--text-secondary); font-size: 0.875rem; margin-top: 0.5rem;">Memuat data pengajuan semua warga dari Cloud Database...</p>
            </div>
        `;

        try {
            if (window.api && typeof window.api.getApplications === 'function') {
                const allApps = await window.api.getApplications();
                this.renderAllAppsAsAdmin(allApps || []);
            } else {
                this.renderAllAppsAsAdmin(store.getApplications());
            }
        } catch (err) {
            console.warn('Admin Tracking: Cloud API tidak tersedia, menggunakan data lokal:', err.message);
            this.renderAllAppsAsAdmin(store.getApplications());
        }
    }

    renderAllAppsAsAdmin(apps) {
        const container = document.getElementById('userRequestsList');
        if (!container) return;

        // Apply active filter
        let filtered = apps;
        if (this.currentFilter === 'proses') {
            filtered = apps.filter(a => a.status === 'pending' || a.status === 'processing');
        } else if (this.currentFilter === 'selesai') {
            filtered = apps.filter(a => a.status === 'approved');
        } else if (this.currentFilter === 'revisi') {
            filtered = apps.filter(a => a.status === 'rejected' || a.status === 'revision');
        }

        if (filtered.length === 0) {
            container.innerHTML = `
                <div class="card p-8 text-center text-slate-500" style="padding: 2.5rem 1rem; border-radius: 14px;">
                    <i class="fa-solid fa-folder-open" style="font-size: 2.5rem; color: var(--text-muted); margin-bottom: 0.75rem;"></i>
                    <p style="font-weight: 700; color: var(--text-primary);">Belum ada pengajuan warga pada kategori ini</p>
                    <p style="font-size: 0.75rem; color: var(--text-secondary); margin-top: 0.25rem;">Pengajuan baru akan muncul di sini secara otomatis.</p>
                </div>
            `;
            return;
        }

        // Sort by newest first
        filtered = [...filtered].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

        container.innerHTML = filtered.map(app => this.createAdminAppCardHTML(app)).join('');
    }

    createAdminAppCardHTML(appData) {
        let statusPillClass = 'diproses';
        let statusLabel = 'Diproses';
        if (appData.status === 'approved') { statusPillClass = 'selesai'; statusLabel = 'Selesai'; }
        else if (appData.status === 'rejected' || appData.status === 'revision') { statusPillClass = 'ditolak'; statusLabel = 'Ditolak/Revisi'; }
        else if (appData.status === 'processing') { statusPillClass = 'diproses'; statusLabel = 'Diproses'; }
        else { statusPillClass = 'pending'; statusLabel = 'Menunggu'; }

        const dateFormatted = new Date(appData.createdAt).toLocaleDateString('id-ID', {
            day: 'numeric', month: 'long', year: 'numeric'
        });
        const applicantName = (appData.applicant && appData.applicant.nama) ? appData.applicant.nama : 'Warga';
        const applicantNik = (appData.applicant && appData.applicant.nik) ? appData.applicant.nik : '-';

        return `
            <div class="app-clean-card" data-onclick="adminComponent.openVerifyModal('${esc(appData.id)}')" style="cursor:pointer;">
                <div class="app-clean-left">
                    <div class="app-clean-code">${esc(appData.id)}</div>
                    <div class="app-clean-title">${esc(appData.letterTitle)}</div>
                    <div class="app-clean-date" style="display:flex; flex-direction:column; gap:1px;">
                        <span><i class="fa-solid fa-user" style="width:12px; color:var(--brand);"></i> ${esc(applicantName)} &nbsp;·&nbsp; NIK ${esc(applicantNik)}</span>
                        <span>Diajukan: ${dateFormatted}</span>
                    </div>
                </div>
                <div class="app-clean-right">
                    <span class="status-pill ${statusPillClass}">${statusLabel}</span>
                    <i class="fa-solid fa-chevron-right app-clean-arrow"></i>
                </div>
            </div>
        `;
    }

    createRequestCardHTML(appData, highlightId) {
        let statusPillClass = 'diproses';
        let statusLabel = 'Diproses';

        if (appData.status === 'approved') {
            statusPillClass = 'selesai';
            statusLabel = 'Selesai';
        } else if (appData.status === 'rejected' || appData.status === 'revision') {
            statusPillClass = 'ditolak';
            statusLabel = 'Ditolak';
        }

        const dateFormatted = new Date(appData.createdAt).toLocaleDateString('id-ID', {
            day: 'numeric', month: 'long', year: 'numeric'
        });

        return `
            <div class="app-clean-card" data-onclick="trackingComponent.showTrackingDetail('${esc(appData.id)}')">
                <div class="app-clean-left">
                    <div class="app-clean-code">${esc(appData.id)}</div>
                    <div class="app-clean-title">${esc(appData.letterTitle)}</div>
                    <div class="app-clean-date">Diajukan: ${dateFormatted}</div>
                </div>
                <div class="app-clean-right">
                    <span class="status-pill ${statusPillClass}">${statusLabel}</span>
                    <i class="fa-solid fa-chevron-right app-clean-arrow"></i>
                </div>
            </div>
        `;
    }

    // Detail Pengajuan Modal (Matching Mockup Screens 6 - 10)
    // Bagikan tautan (Web Share API jika ada; selain itu salin ke clipboard)
    async shareApplication() {
        const data = { title: 'Surat Kecamatan Sanga-sanga', text: 'Surat dari Kecamatan Sanga-sanga', url: window.location.href };
        try {
            if (navigator.share) {
                await navigator.share(data);
            } else {
                await navigator.clipboard.writeText(data.url);
                app.showSuccess('Tautan disalin');
            }
        } catch (err) {
            if (err && err.name !== 'AbortError') app.showToast('Tidak dapat membagikan tautan.', 'warning');
        }
    }

    showTrackingDetail(appId, dataOverride = null) {
        const appData = dataOverride || (this.cachedApps && this.cachedApps.find(a => a.id === appId)) || store.getApplicationById(appId);
        if (!appData) {
            app.showToast('Data pengajuan tidak ditemukan', 'error');
            return;
        }

        const modalBody = document.getElementById('trackingDetailModalBody');
        if (!modalBody) return;

        let statusPillClass = 'diproses';
        let statusLabel = 'Diproses';
        let isSelesai = appData.status === 'approved';

        if (appData.status === 'pending') {
            statusPillClass = 'diproses';
            statusLabel = 'Menunggu';
        } else if (appData.status === 'processing') {
            statusPillClass = 'diproses';
            statusLabel = 'Diproses';
        } else if (isSelesai) {
            statusPillClass = 'selesai';
            statusLabel = 'Selesai';
        } else if (appData.status === 'rejected' || appData.status === 'revision') {
            statusPillClass = 'ditolak';
            statusLabel = appData.status === 'revision' ? 'Perlu Revisi' : 'Ditolak';
        }

        const dateFormatted = new Date(appData.createdAt).toLocaleDateString('id-ID', {
            day: 'numeric', month: 'long', year: 'numeric'
        });

        // Icon based on letter type
        let iconClass = 'fa-store';
        let iconBgClass = 'bg-green-soft text-green';
        if (appData.letterTitle.toLowerCase().includes('domisili')) {
            iconClass = 'fa-house-chimney';
            iconBgClass = 'bg-purple-soft text-purple';
        } else if (appData.letterTitle.toLowerCase().includes('tidak mampu')) {
            iconClass = 'fa-users';
            iconBgClass = 'bg-amber-soft text-amber';
        } else if (appData.letterTitle.toLowerCase().includes('pengantar')) {
            iconClass = 'fa-file-lines';
            iconBgClass = 'bg-blue-soft text-blue';
        }

        // Timeline items based on real status
        const isStep1Done = true;
        const isStep2Done = appData.status === 'processing' || appData.status === 'approved' || appData.status === 'revision' || appData.status === 'rejected';
        const isStep3Done = appData.status === 'approved';
        const isStep4Done = appData.status === 'approved';
        const isStep5Done = appData.status === 'approved';

        // Documents list
        const docs = appData.uploadedDocs && appData.uploadedDocs.length > 0 ? appData.uploadedDocs : [
            { type: 'KTP.pdf', fileName: 'scan_ktp_resmi.jpg' },
            { type: 'KK.pdf', fileName: 'scan_kk_keluarga.pdf' }
        ];

        // Format and collect ALL actual notes from admin
        let notesList = [];

        // 1. Check verification logs in appData
        if (appData.verificationLogs && Array.isArray(appData.verificationLogs)) {
            appData.verificationLogs.forEach(log => {
                if (log.note && log.note.trim()) {
                    let formattedTime = dateFormatted;
                    if (log.time) {
                        try {
                            const d = new Date(log.time);
                            if (!isNaN(d.getTime())) {
                                formattedTime = d.toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' }) + ', ' + d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
                            } else {
                                formattedTime = log.time;
                            }
                        } catch (e) {
                            formattedTime = log.time;
                        }
                    }
                    notesList.push({
                        time: formattedTime,
                        desc: log.note,
                        author: log.status === 'approved' ? '- Camat Sanga-sanga' : '- Admin Verifikasi Kecamatan Sanga-sanga'
                    });
                }
            });
        }

        // 2. Check timeline entries from server DB
        if (appData.timeline && Array.isArray(appData.timeline)) {
            appData.timeline.forEach(t => {
                if (t.note && t.note.trim()) {
                    const exists = notesList.some(n => n.desc === t.note);
                    if (!exists) {
                        notesList.push({
                            time: t.time || dateFormatted,
                            desc: t.note,
                            author: t.step ? `- ${t.step}` : '- Admin Kecamatan Sanga-sanga'
                        });
                    }
                }
            });
        }

        // 3. Check rejectionNote / admin note directly on appData
        if (appData.rejectionNote && appData.rejectionNote.trim()) {
            const exists = notesList.some(n => n.desc === appData.rejectionNote || n.desc.includes(appData.rejectionNote));
            if (!exists) {
                let noteTime = dateFormatted;
                if (appData.updatedAt) {
                    try {
                        const d = new Date(appData.updatedAt);
                        if (!isNaN(d.getTime())) {
                            noteTime = d.toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' }) + ', ' + d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
                        }
                    } catch (e) {}
                }
                notesList.unshift({
                    time: noteTime,
                    desc: appData.rejectionNote,
                    author: '- Admin Verifikasi Kecamatan Sanga-sanga'
                });
            }
        }

        // Fallback default note if none was typed yet
        if (notesList.length === 0) {
            if (appData.status === 'pending') {
                notesList.push({
                    time: dateFormatted,
                    desc: 'Permohonan telah dikirim dan masuk antrean sistem. Menunggu verifikasi berkas oleh admin kecamatan.',
                    author: '- Sistem Pelayanan Online Sanga-sanga'
                });
            } else if (appData.status === 'processing') {
                notesList.push({
                    time: dateFormatted,
                    desc: 'Berkas permohonan sedang dalam proses pemeriksaan dan validasi oleh admin kecamatan.',
                    author: '- Admin Verifikasi Kecamatan Sanga-sanga'
                });
            } else if (appData.status === 'approved') {
                notesList.push({
                    time: dateFormatted,
                    desc: 'Berkas lengkap dan sesuai persyaratan. Surat resmi telah disetujui dan ditandatangani oleh Camat Sanga-sanga.',
                    author: '- Camat Sanga-sanga'
                });
            } else {
                notesList.push({
                    time: dateFormatted,
                    desc: 'Belum ada catatan tambahan dari admin.',
                    author: '- Admin Verifikasi Kecamatan Sanga-sanga'
                });
            }
        }

        modalBody.innerHTML = `
            <!-- Top App Card -->
            <div class="tracking-top-card">
                <div class="tracking-top-left">
                    <div class="service-icon-box ${iconBgClass}">
                        <i class="fa-solid ${iconClass}"></i>
                    </div>
                    <div class="tracking-top-info">
                        <h3 class="tracking-top-title">${esc(appData.letterTitle)}</h3>
                        <div class="tracking-top-code">${esc(appData.id)}</div>
                        <div class="tracking-top-date">Diajukan: ${dateFormatted}</div>
                    </div>
                </div>
                <div class="tracking-top-right">
                    <span class="status-pill ${statusPillClass}">${statusLabel}</span>
                </div>
            </div>

            <!-- Section 1: Status Pengajuan Timeline -->
            <div class="tracking-section-block">
                <h4 class="tracking-section-title">Status Pengajuan</h4>
                <div class="tracking-timeline-vertical">
                    <div class="timeline-v-item ${isStep1Done ? 'done' : ''}">
                        <div class="timeline-v-icon"><i class="fa-solid fa-check"></i></div>
                        <div class="timeline-v-content">
                            <div class="timeline-v-time">${dateFormatted}</div>
                            <div class="timeline-v-label">Pengajuan Dikirim</div>
                        </div>
                    </div>
                    <div class="timeline-v-item ${appData.status === 'pending' ? 'active' : (isStep2Done ? 'done' : '')}">
                        <div class="timeline-v-icon"><i class="fa-solid ${appData.status === 'pending' ? 'fa-spinner fa-spin' : 'fa-check'}"></i></div>
                        <div class="timeline-v-content">
                            <div class="timeline-v-time">${dateFormatted}</div>
                            <div class="timeline-v-label">${appData.status === 'pending' ? 'Menunggu Verifikasi Berkas' : 'Berkas Diverifikasi'}</div>
                        </div>
                    </div>
                    <div class="timeline-v-item ${appData.status === 'processing' ? 'active' : (isStep3Done ? 'done' : '')}">
                        <div class="timeline-v-icon"><i class="fa-solid ${appData.status === 'processing' ? 'fa-spinner fa-spin' : (isStep3Done ? 'fa-check' : 'fa-circle-dot')}"></i></div>
                        <div class="timeline-v-content">
                            <div class="timeline-v-time">${dateFormatted}</div>
                            <div class="timeline-v-label">Sedang Diproses</div>
                        </div>
                    </div>
                    <div class="timeline-v-item ${appData.status === 'rejected' ? 'active text-rose-500' : (isStep4Done ? 'done' : '')}">
                        <div class="timeline-v-icon"><i class="fa-solid ${appData.status === 'rejected' ? 'fa-xmark text-rose-500' : 'fa-check'}"></i></div>
                        <div class="timeline-v-content">
                            <div class="timeline-v-time">${dateFormatted}</div>
                            <div class="timeline-v-label">${appData.status === 'rejected' ? 'Permohonan Ditolak' : 'Surat Disetujui'}</div>
                        </div>
                    </div>
                    <div class="timeline-v-item ${isStep5Done ? 'done' : ''}">
                        <div class="timeline-v-icon"><i class="fa-solid fa-check"></i></div>
                        <div class="timeline-v-content">
                            <div class="timeline-v-time">${dateFormatted}</div>
                            <div class="timeline-v-label">Selesai</div>
                        </div>
                    </div>
                </div>
            </div>

            <!-- Section 2: Dokumen Persyaratan -->
            <div class="tracking-section-block">
                <h4 class="tracking-section-title">Dokumen Persyaratan</h4>
                <div class="tracking-docs-list">
                    ${docs.map(doc => `
                        <div class="tracking-doc-item">
                            <div class="doc-item-left">
                                <i class="fa-regular fa-file-pdf text-slate-400"></i>
                                <div>
                                    <div class="doc-item-name">${esc(doc.fileName || doc.type || 'Dokumen.pdf')}</div>
                                    <div class="doc-item-date">Diunggah ${dateFormatted}</div>
                                </div>
                            </div>
                            <i class="fa-solid fa-circle-check text-green doc-item-check"></i>
                        </div>
                    `).join('')}
                </div>
            </div>

            <!-- Section 3: Catatan Admin (Real Dynamic Data) -->
            <div class="tracking-section-block">
                <h4 class="tracking-section-title">Catatan Admin</h4>
                <div class="tracking-notes-box">
                    ${notesList.map((n, idx) => `
                        ${idx > 0 ? '<div class="note-divider"></div>' : ''}
                        <div class="note-time">${esc(n.time)}</div>
                        <div class="note-desc">${esc(n.desc)}</div>
                        <div class="note-author">${esc(n.author)}</div>
                    `).join('')}
                </div>
            </div>

            <!-- Section 4: If Selesai, Action Buttons -->
            ${isSelesai ? `
                <div class="tracking-alert-success">
                    <i class="fa-solid fa-circle-check text-green"></i>
                    <span>Surat telah selesai dan siap diunduh.</span>
                </div>
                <button class="btn btn-primary btn-lg w-full mb-2" data-onclick="app.closeModal('trackingDetailModal'); letterTemplateComponent.showLetterModal('${esc(appData.id)}')">
                    <i class="fa-solid fa-download"></i> Unduh Surat (PDF)
                </button>
                <button class="btn btn-secondary w-full" data-onclick="trackingComponent.shareApplication()">
                    <i class="fa-solid fa-share-nodes"></i> Bagikan
                </button>
            ` : ''}
        `;

        app.openModal('trackingDetailModal');
    }
    showIkmModal(appId) {
        // Store appId globally for submission
        window.currentIkmAppId = appId;
        // Reset stars
        document.querySelectorAll('.ikm-star').forEach(star => {
            star.classList.remove('active', 'text-amber-500');
            star.classList.add('text-slate-300');
        });
        document.getElementById('ikmReviewText').value = '';
        app.openModal('ikmModal');
    }

    submitIkm(event) {
        event.preventDefault();
        const rating = document.querySelectorAll('.ikm-star.active').length;
        if (rating === 0) {
            app.showToast('Silakan pilih rating bintang terlebih dahulu', 'warning');
            return;
        }
        app.showSuccess('Penilaian terkirim', 'Terima kasih atas masukan Anda.');
        app.closeModal('ikmModal');
    }
}

let trackingComponent;
document.addEventListener('DOMContentLoaded', () => {
    trackingComponent = new TrackingComponent();
    window.trackingComponent = trackingComponent;
    
    // Star rating interaction
    document.addEventListener('click', (e) => {
        if (e.target.classList.contains('ikm-star')) {
            const val = parseInt(e.target.getAttribute('data-val'));
            document.querySelectorAll('.ikm-star').forEach(star => {
                const sVal = parseInt(star.getAttribute('data-val'));
                if (sVal <= val) {
                    star.classList.remove('text-slate-300');
                    star.classList.add('active', 'text-amber-500');
                } else {
                    star.classList.remove('active', 'text-amber-500');
                    star.classList.add('text-slate-300');
                }
            });
        }
    });
});
