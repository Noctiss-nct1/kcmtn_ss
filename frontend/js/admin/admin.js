/**
 * E-SURAT KECAMATAN - ADMIN / OFFICER VERIFICATION COMPONENT
 * Handles review of citizen applications, document verification, approval, revision, and letter number generation.
 * Data is loaded from Backend API (Supabase) with localStorage fallback.
 */

class AdminComponent {
    constructor() {
        this.tableBody = document.getElementById('adminTableBody');
        this.arsipTableBody = document.getElementById('arsipTableBody');
        this.layananTableBody = document.getElementById('adminLayananTableBody');
        this.currentFilter = 'pending';
        this.allAppsFromDB = []; // Cache data dari API

        this.init();
    }

    init() {
        this.loadAndRender();
        this.bindEvents();
        this.initRealtimeStream();
    }

    initRealtimeStream() {
        // 1. Supabase Realtime WebSocket Stream
        if (window.api && typeof window.api.subscribeToApplications === 'function') {
            window.api.subscribeToApplications((payload) => {
                if (payload.eventType === 'INSERT') {
                    if (window.app && typeof window.app.showToast === 'function') {
                        window.app.showToast('📬 Ada pengajuan surat baru masuk!', 'info');
                    }
                }
                this.loadAndRender();
            });
        }

    }

    // Pilih tab pada daftar verifikasi lewat kode: 'pending' | 'approved' | 'rejected' | 'all'
    setFilter(filter) {
        this.currentFilter = filter;
        document.querySelectorAll('.tab-btn[data-admin-filter]').forEach(b => b.classList.toggle('active', b.getAttribute('data-admin-filter') === filter));
        this.renderAdminTable();
    }

    bindEvents() {
        const filterBtns = document.querySelectorAll('.tab-btn');
        filterBtns.forEach(btn => {
            btn.addEventListener('click', (e) => {
                filterBtns.forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                this.currentFilter = btn.getAttribute('data-admin-filter');
                this.renderAdminTable();
            });
        });
    }

    // ====== LOAD DATA DARI CLOUD SUPABASE API + FALLBACK LOCALSTORAGE ======
    async loadAndRender() {
        // Daftar semua pengajuan hanya dimuat untuk akun admin (server juga menolak selain admin).
        if (store.currentRole === 'admin' && store.isLoggedIn) {
            try {
                this.allAppsFromDB = await window.api.getApplications();
            } catch (err) {
                console.warn('Admin: gagal memuat data dari server:', err.message);
                this.allAppsFromDB = store.getApplications(); // cache terakhir dari server
            }
        } else {
            this.allAppsFromDB = [];
        }

        this.renderAdminTable();
        this.renderArsipTable();
        this.renderLayananTable();
        this._updateDashboardStats();
        if (window.adminHome) window.adminHome.render();
    }

    // Normalize format API (snake_case) ke format lokal
    _normalizeApiApp(a) {
        return {
            id: a.id,
            letterTypeId: a.letterTypeCode || a.letterTypeId || '',
            letterTitle: a.letterTitle,
            letterNumber: a.letterNumber || '',
            createdAt: a.createdAt,
            updatedAt: a.updatedAt,
            status: a.status,
            applicant: a.applicant || {},
            formData: a.formData || {},
            uploadedDocs: (a.uploadedDocs || a.attachments || []).map(d => ({
                type: d.type || d.reqName || '',
                fileName: d.fileName || '',
                url: d.url || d.fileUrl || ''
            })),
            verificationLogs: a.timeline ? a.timeline.map(t => ({
                time: t.time || '',
                status: t.status || '',
                note: t.note || ''
            })) : (a.verificationLogs || []),
            officialSignatory: a.signedBy ? { nama: a.signedBy } : null
        };
    }

    _updateDashboardStats() {
        const apps = this.allAppsFromDB.length > 0 ? this.allAppsFromDB : store.getApplications();
        const pendingCount = apps.filter(a => a.status === 'pending' || a.status === 'processing').length;
        this._setPendingBadge(pendingCount);
    }

    // angka di menu "Verifikasi Surat": polos, dan disembunyikan bila tidak ada surat menunggu
    _setPendingBadge(n) {
        const el = document.getElementById('adminPendingBadge');
        if (!el) return;
        el.textContent = n > 99 ? '99+' : String(n);
        el.classList.toggle('hidden', n === 0);
    }

    renderAdminTable() {
        if (!this.tableBody) return;

        const allApps = this.allAppsFromDB.length > 0 ? this.allAppsFromDB : store.getApplications();
        let filtered = allApps;

        if (this.currentFilter === 'pending') {
            filtered = allApps.filter(a => a.status === 'pending' || a.status === 'processing');
        } else if (this.currentFilter === 'approved') {
            filtered = allApps.filter(a => a.status === 'approved');
        } else if (this.currentFilter === 'rejected') {
            filtered = allApps.filter(a => a.status === 'rejected' || a.status === 'revision');
        }

        // Update badge
        const pendingCount = allApps.filter(a => a.status === 'pending' || a.status === 'processing').length;
        this._setPendingBadge(pendingCount);

        if (filtered.length === 0) {
            this.tableBody.innerHTML = `
                <tr>
                    <td colspan="8" class="text-center py-8 text-slate-500">
                        <i class="fa-solid fa-clipboard-check text-3xl mb-2 text-slate-300"></i>
                        <p class="font-bold">Tidak ada permohonan surat pada kategori ini</p>
                    </td>
                </tr>
            `;
            return;
        }

        this.tableBody.innerHTML = filtered.map(app => {
            let statusBadge = `<span class="badge badge-pending">Menunggu Verifikasi</span>`;
            if (app.status === 'processing') statusBadge = `<span class="badge badge-processing">Proses Verifikasi</span>`;
            if (app.status === 'approved') statusBadge = `<span class="badge badge-approved">Disetujui / Terbit</span>`;
            if (app.status === 'revision') statusBadge = `<span class="badge badge-revision">Perlu Perbaikan</span>`;
            if (app.status === 'rejected') statusBadge = `<span class="badge badge-rejected">Ditolak</span>`;

            const created = new Date(app.createdAt);
            const dateStr = created.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
            const timeStr = created.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
            const docs = app.uploadedDocs || [];
            const docNames = docs.map(d => d.type || d.fileName).join(', ');

            return `
                <tr>
                    <td class="td-resi" data-label="No. Resi">
                        <span class="resi-no">${esc(app.id)}</span>
                        <small>${dateStr}, ${timeStr}</small>
                    </td>
                    <td class="td-nama" data-label="Pemohon">${esc(app.applicant.nama || '-')}</td>
                    <td class="td-nik" data-label="NIK">${esc(app.applicant.nik || '-')}</td>
                    <td class="td-jenis" data-label="Jenis Surat">${esc(app.letterTitle)}</td>
                    <td class="td-lampiran" data-label="Lampiran">
                        ${docs.length
                            ? `<button type="button" class="btn-lampiran" title="${esc(docNames)}" data-onclick="adminComponent.viewAttachments('${esc(app.id)}')">
                                <i class="fa-solid fa-paperclip"></i> ${docs.length} berkas
                            </button>`
                            : '<span class="td-kosong">Tidak ada</span>'}
                    </td>
                    <td class="td-status" data-label="Status">${statusBadge}</td>
                    <td class="td-aksi" data-label="">
                        <button class="btn btn-primary btn-sm" data-onclick="adminComponent.openVerifyModal('${esc(app.id)}')">
                            <i class="fa-solid fa-eye"></i> Periksa
                        </button>
                    </td>
                </tr>
            `;
        }).join('');
    }

    renderArsipTable() {
        if (!this.arsipTableBody) return;

        const allApps = this.allAppsFromDB.length > 0 ? this.allAppsFromDB : store.getApplications();
        const approvedApps = allApps.filter(a => a.status === 'approved');

        if (approvedApps.length === 0) {
            this.arsipTableBody.innerHTML = `
                <tr>
                    <td colspan="7" class="text-center py-6 text-slate-500">Belum ada arsip surat terbit.</td>
                </tr>
            `;
            return;
        }

        this.arsipTableBody.innerHTML = approvedApps.map(app => `
            <tr>
                <td class="td-resi td-nomor" data-label="Nomor Surat">${esc(app.letterNumber || '-')}</td>
                <td class="td-tgl" data-label="Tanggal Terbit"><span>${new Date(app.updatedAt || app.createdAt).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })}</span></td>
                <td class="td-nama" data-label="Pemohon">${esc(app.applicant ? (app.applicant.nama || '-') : '-')}</td>
                <td class="td-nik" data-label="NIK">${esc(app.applicant ? (app.applicant.nik || '-') : '-')}</td>
                <td class="td-jenis" data-label="Jenis Surat">${esc(app.letterTitle || '-')}</td>
                <td class="td-ttd" data-label="Penandatangan">${esc(app.officialSignatory ? app.officialSignatory.nama : (app.signedBy || '-'))}</td>
                <td class="td-aksi" data-label="">
                    <button class="btn btn-secondary btn-sm" data-onclick="letterTemplateComponent.showLetterModal('${esc(app.id)}')">
                        <i class="fa-solid fa-print"></i> Cetak
                    </button>
                </td>
            </tr>
        `).join('');
    }

    // ================================================================ LAMPIRAN (berkas persyaratan)
    // URL berkas = tautan sementara dari server (berlaku 120 detik). Disimpan 90 detik supaya gambar kecil dan
    // tampilan layar penuh memakai tautan yang sama tanpa meminta ulang ke server.
    async _fileUrl(ref, fresh = false) {
        if (!ref) throw new Error('Berkas ini tidak tersimpan di server.');
        if (/^https?:\/\//i.test(ref)) return ref;
        this._urlCache = this._urlCache || new Map();
        const hit = this._urlCache.get(ref);
        if (!fresh && hit && Date.now() - hit.t < 90 * 1000) return hit.url;
        const url = safeUrl(await window.api.getFileUrl(ref));
        if (!url) throw new Error('Tautan berkas tidak valid.');
        this._urlCache.set(ref, { url, t: Date.now() });
        return url;
    }

    _kindOf(name) { return /\.pdf$/i.test(name || '') ? 'pdf' : 'image'; }

    _lightboxItems(docs) {
        return docs.map(d => ({ title: d.type || d.fileName, name: d.fileName, ref: d.path || d.url, kind: this._kindOf(d.fileName) }));
    }

    // Buka satu berkas langsung di layar penuh (tombol lampiran di tabel daftar pengajuan).
    viewDocument(fileName, ref) {
        window.Lightbox.open([{ title: fileName, name: fileName, ref, kind: this._kindOf(fileName) }], 0, { resolve: (r, fresh) => this._fileUrl(r, fresh) });
    }

    // Tombol "N berkas" di tabel: semua lampiran pengajuan dibuka di layar penuh, panah untuk berpindah berkas.
    viewAttachments(appId) {
        const apps = this.allAppsFromDB.length > 0 ? this.allAppsFromDB : store.getApplications();
        const app = apps.find(a => a.id === appId);
        const docs = (app && app.uploadedDocs) || [];
        if (!docs.length) return;
        window.Lightbox.open(this._lightboxItems(docs), 0, { resolve: (r, fresh) => this._fileUrl(r, fresh) });
    }

    // Buka lampiran ke-i dari pengajuan yang sedang diperiksa, dengan panah untuk pindah ke lampiran lain.
    openLampiran(index) {
        const docs = this._lampiranAktif || [];
        window.Lightbox.open(this._lightboxItems(docs), Number(index) || 0, { resolve: (r, fresh) => this._fileUrl(r, fresh) });
    }

    // Mengisi gambar kecil lampiran satu per satu setelah jendela terbuka.
    _muatThumbnail(docs, token) {
        docs.forEach((d, i) => {
            const slot = document.querySelector(`#verifyActionModalBody [data-thumb="${i}"]`);
            if (!slot) return;
            if (this._kindOf(d.fileName) === 'pdf') { slot.innerHTML = '<i class="fa-solid fa-file-pdf"></i>'; return; }
            const ref = d.path || d.url;
            if (!ref) { slot.innerHTML = '<i class="fa-solid fa-file-circle-xmark"></i>'; return; }
            this._fileUrl(ref).then(url => {
                if (token !== this._verifyToken) return; // jendela sudah ditutup / pindah pengajuan
                const img = new Image();
                img.alt = d.fileName || '';
                img.onload = () => {
                    if (token !== this._verifyToken) return;
                    slot.textContent = '';
                    slot.appendChild(img);
                    slot.insertAdjacentHTML('beforeend', '<span class="vf-thumb-zoom"><i class="fa-solid fa-expand"></i></span>');
                };
                img.onerror = () => { slot.innerHTML = '<i class="fa-solid fa-image"></i>'; };
                img.src = url;
            }).catch(() => { slot.innerHTML = '<i class="fa-solid fa-triangle-exclamation"></i>'; });
        });
    }

    // ================================================================ JENDELA VERIFIKASI
    openVerifyModal(appId) {
        // Cari di cache API atau localStorage
        let appData = this.allAppsFromDB.find(a => a.id === appId);
        if (!appData) appData = store.getApplicationById(appId);
        if (!appData) return;

        const modalBody = document.getElementById('verifyActionModalBody');
        const A = appData.applicant || {};
        const docs = appData.uploadedDocs || [];
        this._lampiranAktif = docs;
        const token = this._verifyToken = (this._verifyToken || 0) + 1;

        // ---- judul jendela: nomor resi + status saat ini
        const ST = { pending: ['Menunggu', 'pending'], processing: ['Diproses', 'diproses'], approved: ['Disetujui', 'selesai'], rejected: ['Ditolak', 'ditolak'], revision: ['Perlu Revisi', 'ditolak'] };
        const [stLabel, stClass] = ST[appData.status] || ST.pending;
        const resiEl = document.getElementById('verifyModalResi');
        const stEl = document.getElementById('verifyModalStatus');
        if (resiEl) resiEl.textContent = appData.id;
        if (stEl) stEl.innerHTML = `<span class="status-pill ${stClass}">${stLabel}</span>`;

        // ---- pembantu tampilan
        const fmtTgl = (v) => {
            const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(v || '');
            return m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }) : (v || '');
        };
        const item = (label, value, wide) => {
            const empty = !(value && String(value).trim());
            return `<div class="vf-item${wide ? ' is-wide' : ''}"><div class="vf-label">${esc(label)}</div><div class="vf-value${empty ? ' is-empty' : ''}">${empty ? '-' : esc(value)}</div></div>`;
        };

        const ttl = [A.tempatLahir, fmtTgl(A.tanggalLahir)].filter(Boolean).join(', ');
        const alamat = [A.alamat, (A.rt || A.rw) ? `RT ${A.rt || '-'} / RW ${A.rw || '-'}` : ''].filter(Boolean).join(' · ');
        const diajukan = new Date(appData.createdAt).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });

        // label isian formulir diambil dari katalog jenis surat (bukan nama kolom mentah)
        const letterType = (store.letterTypes || []).find(l => l.id === appData.letterTypeId);
        const labelOf = (key) => {
            const f = letterType && (letterType.fields || []).find(x => x.name === key);
            return f ? f.label : key.replace(/([A-Z])/g, ' $1').replace(/^./, c => c.toUpperCase());
        };
        const formKeys = Object.keys(appData.formData || {});

        const defaultNomorSurat = (() => {
            const d = new Date(appData.updatedAt || appData.createdAt);
            const seq = appData.id ? String(parseInt(appData.id.split('-').pop(), 10) || Math.floor(100 + Math.random() * 900)) : Math.floor(100 + Math.random() * 900);
            return appData.letterNumber || `B-${seq}/KC.SS/000/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
        })();

        // ---- bagian keputusan: surat yang sudah terbit tidak bisa diubah lagi
        const keputusan = appData.status === 'approved'
            ? `
            <section class="vf-card">
                <h4 class="vf-card-title"><i class="fa-solid fa-circle-check"></i> Status penerbitan</h4>
                <div class="vf-note">
                    <i class="fa-solid fa-circle-info"></i>
                    <div>Surat sudah <strong>terbit</strong> dengan nomor <strong>${esc(appData.letterNumber || '-')}</strong>${appData.letterDate ? ` pada ${esc(appData.letterDate)}` : ''}. Surat yang sudah terbit tidak dapat diubah lagi.</div>
                </div>
                <div style="margin-top:0.9rem;">
                    <button type="button" class="btn btn-secondary" data-onclick="app.closeModal('verifyActionModal'); letterTemplateComponent.showLetterModal('${esc(appData.id)}')">
                        <i class="fa-solid fa-print"></i> Lihat / Cetak Surat
                    </button>
                </div>
            </section>`
            : `
            <section class="vf-card">
                <h4 class="vf-card-title"><i class="fa-solid fa-gavel"></i> Keputusan admin</h4>
                <form id="adminVerifyActionForm" class="vf-form" novalidate data-onsubmit="adminComponent.handleVerifySubmit(event, '${esc(appData.id)}')">
                    <div class="form-group">
                        <label class="form-label">Tindakan <span class="required">*</span></label>
                        <select id="verifyStatusSelect" class="form-select" data-onchange="adminComponent.toggleVerifyFields(this.value)">
                            <option value="approved" data-color="green">Setujui &amp; terbitkan nomor surat</option>
                            <option value="processing" data-color="blue">Tandai sedang diproses</option>
                            <option value="revision" data-color="amber">Minta perbaikan / revisi berkas</option>
                            <option value="rejected" data-color="red">Tolak permohonan</option>
                        </select>
                    </div>

                    <div id="approvedFieldsGroup" class="form-group">
                        <label class="form-label">Nomor surat resmi <span class="required">*</span></label>
                        <input type="text" id="verifyNomorSuratInput" class="form-input font-mono" value="${esc(defaultNomorSurat)}" required>
                        <p class="text-xs text-slate-500 mt-1">Nomor ini tercetak pada kop surat resmi Kecamatan Sanga-sanga.</p>
                    </div>

                    <div class="form-group">
                        <label class="form-label">Catatan / alasan admin</label>
                        <textarea id="verifyNoteInput" class="form-textarea" rows="3" placeholder="Opsional. Untuk revisi atau penolakan, jelaskan apa yang perlu diperbaiki warga."></textarea>
                    </div>
                </form>
            </section>`;

        modalBody.innerHTML = `
            <div class="vf">
                <section class="vf-card">
                    <div class="vf-hero">
                        <div>
                            <div class="vf-hero-label">Jenis surat diajukan</div>
                            <div class="vf-hero-title">${esc(appData.letterTitle)}</div>
                        </div>
                        <div class="vf-item"><div class="vf-label">Tanggal pengajuan</div><div class="vf-value">${esc(diajukan)}</div></div>
                    </div>
                    <h4 class="vf-card-title"><i class="fa-solid fa-user"></i> Data pemohon</h4>
                    <div class="vf-grid">
                        ${item('Nama lengkap', A.nama)}
                        ${item('NIK', A.nik)}
                        ${item('No. HP / WhatsApp', A.noHp)}
                        ${item('Tempat, tanggal lahir', ttl)}
                        ${item('Jenis kelamin', A.jenisKelamin)}
                        ${item('Agama', A.agama)}
                        ${item('Pekerjaan', A.pekerjaan)}
                        ${item('Alamat', alamat, true)}
                    </div>
                </section>

                <section class="vf-card">
                    <h4 class="vf-card-title"><i class="fa-solid fa-list-check"></i> Isian formulir</h4>
                    ${formKeys.length
                        ? `<div class="vf-grid">${formKeys.map(k => item(labelOf(k), appData.formData[k], String(appData.formData[k] || '').length > 40)).join('')}</div>`
                        : '<p class="vf-empty">Tidak ada isian formulir tambahan.</p>'}
                </section>

                <section class="vf-card">
                    <h4 class="vf-card-title"><i class="fa-solid fa-paperclip"></i> Lampiran <span class="vf-count">${docs.length}</span></h4>
                    ${docs.length
                        ? `<div class="vf-thumbs">${docs.map((d, i) => `
                            <button type="button" class="vf-thumb" data-onclick="adminComponent.openLampiran(${i})" title="Klik untuk memperbesar">
                                <span class="vf-thumb-media" data-thumb="${i}"><i class="fa-solid fa-spinner fa-spin"></i></span>
                                <span class="vf-thumb-cap"><strong>${esc(d.type || 'Lampiran')}</strong><small>${esc(d.fileName)}</small></span>
                            </button>`).join('')}</div>`
                        : '<p class="vf-empty">Pemohon tidak mengunggah lampiran.</p>'}
                </section>

                ${keputusan}
                ${appData.status === 'approved' ? '' : `
                <div class="vf-actions">
                    <button type="button" class="btn btn-secondary" data-onclick="app.closeModal('verifyActionModal')">Batal</button>
                    <button type="submit" form="adminVerifyActionForm" class="btn btn-primary" id="verifySubmitBtn">
                        <i class="fa-solid fa-floppy-disk"></i> Simpan keputusan
                    </button>
                </div>`}
            </div>
        `;

        modalBody.scrollTop = 0;
        app.openModal('verifyActionModal');
        this._muatThumbnail(docs, token);
    }

    toggleVerifyFields(status) {
        const approvedGroup = document.getElementById('approvedFieldsGroup');
        if (approvedGroup) {
            approvedGroup.style.display = status === 'approved' ? 'block' : 'none';
            const numInput = document.getElementById('verifyNomorSuratInput');
            if (numInput) numInput.required = status === 'approved';
        }
    }

    async handleVerifySubmit(e, appId) {
        e.preventDefault();
        if (window.Validasi && !Validasi.cek(e.target)) return;

        const status = document.getElementById('verifyStatusSelect').value;
        const note = document.getElementById('verifyNoteInput').value;
        const letterNum = document.getElementById('verifyNomorSuratInput') ? document.getElementById('verifyNomorSuratInput').value : '';

        const submitBtn = document.getElementById('verifySubmitBtn');
        if (submitBtn) {
            submitBtn.disabled = true;
            submitBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Menyimpan...';
        }

        try {
            // signedBy dikosongkan: server memakai nama akun admin yang sedang login
            await window.api.updateApplicationStatus(appId, status, note, letterNum, '');
        } catch (err) {
            if (submitBtn) {
                submitBtn.disabled = false;
                submitBtn.innerHTML = '<i class="fa-solid fa-floppy-disk"></i> Simpan keputusan';
            }
            app.showToast(esc(err.message || 'Gagal menyimpan keputusan verifikasi.'), 'error');
            return;
        }

        if (submitBtn) {
            submitBtn.disabled = false;
            submitBtn.innerHTML = '<i class="fa-solid fa-floppy-disk"></i> Simpan keputusan';
        }

        app.closeModal('verifyActionModal');
        await this.loadAndRender();

        if (status === 'approved') {
            app.showSuccess('Surat disetujui', `${appId} masuk ke arsip.`);
            // Otomatis pindah ke menu Arsip & Laporan
            app.navigateTo('admin-arsip');
        } else if (status === 'processing') {
            app.showToast(`🔄 Permohonan ${esc(appId)} ditandai sedang diproses.`, 'info');
        } else if (status === 'revision') {
            app.showToast(`⚠️ Permohonan ${esc(appId)} dikembalikan untuk revisi warga.`, 'warning');
        } else {
            app.showToast(`❌ Permohonan ${esc(appId)} ditolak.`, 'error');
        }

        if (window.trackingComponent) {
            window.trackingComponent.renderUserRequests();
        }
    }

    renderLayananTable() {
        if (!this.layananTableBody) return;
        
        const services = store.letterTypes;
        
        if (!services || services.length === 0) {
            this.layananTableBody.innerHTML = `<tr><td colspan="5" class="text-center py-4 text-slate-500">Tidak ada data layanan</td></tr>`;
            return;
        }

        this.layananTableBody.innerHTML = services.map(s => `
            <tr>
                <td><strong>${s.id}</strong></td>
                <td>
                    <div style="display:flex; align-items:center; gap:12px;">
                        <div class="service-icon-box bg-${s.badgeColor}-soft" style="width:36px; height:36px; border-radius:8px; display:flex; align-items:center; justify-content:center; flex-shrink:0;">
                            <i class="fa-solid ${s.icon} text-${s.badgeColor}"></i>
                        </div>
                        <div>
                            <div style="font-weight:600; color:var(--gray-800);">${s.title}</div>
                        </div>
                    </div>
                </td>
                <td><span style="font-size:0.8rem; color:var(--gray-500);">Layanan Administrasi</span></td>
                <td><span class="status-pill selesai">Aktif</span></td>
                <td>
                    <button class="btn btn-sm" style="background:var(--blue-50); color:var(--blue-600); border:1px solid var(--blue-200); padding:4px 8px; font-size:0.8rem;" data-onclick="app.showToast('Fitur edit sedang dikembangkan', 'info')"><i class="fa-solid fa-pen"></i></button>
                    <button class="btn btn-sm" style="background:var(--rose-50); color:var(--rose-600); border:1px solid var(--rose-200); padding:4px 8px; font-size:0.8rem;" data-onclick="app.showToast('Fitur hapus sedang dikembangkan', 'info')"><i class="fa-solid fa-trash"></i></button>
                </td>
            </tr>
        `).join('');
    }

    openLayananModal() {
        app.showToast('Formulir penambahan layanan baru sedang dikembangkan.', 'info');
    }
}

let adminComponent;
document.addEventListener('DOMContentLoaded', () => {
    adminComponent = new AdminComponent();
    window.adminComponent = adminComponent;
});
