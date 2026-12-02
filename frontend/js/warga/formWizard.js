/**
 * E-SURAT KECAMATAN - 3-STEP WIZARD COMPONENT
 * Handles 3-step application workflow:
 * Step 1: Data Pemohon & Detail Form
 * Step 2: Upload Berkas Persyaratan
 * Step 3: Review & Konfirmasi
 */

class FormWizardComponent {
    constructor() {
        this.currentStep = 1;
        this.selectedLetterId = 'sku';
        this.uploadedFiles = {};

        this.form = document.getElementById('pengajuanWizardForm');
        this.prevBtn = document.getElementById('wizardPrevBtn');
        this.nextBtn = document.getElementById('wizardNextBtn');
        this.submitBtn = document.getElementById('wizardSubmitBtn');
        this.autoFillBtn = document.getElementById('autoFillProfileBtn');

        this.init();
    }

    init() {
        this.selectLetterType('sku');
        this.bindEvents();
    }

    bindEvents() {
        if (this.prevBtn) {
            this.prevBtn.addEventListener('click', () => this.navigateStep(-1));
        }
        if (this.nextBtn) {
            this.nextBtn.addEventListener('click', () => this.navigateStep(1));
        }
        if (this.autoFillBtn) {
            this.autoFillBtn.addEventListener('click', () => this.fillApplicantData());
        }
        if (this.form) {
            this.form.addEventListener('submit', (e) => this.handleSubmit(e));
        }
    }

    selectLetterType(id) {
        let letter = store.letterTypes.find(l => l.id === id);
        if (!letter) {
            letter = store.letterTypes[0]; // Fallback to first available letter
        }
        this.selectedLetterId = letter.id; // Store the valid ID

        const titleEl = document.getElementById('wizardTitle');
        if (titleEl && letter) {
            titleEl.innerText = `Pengajuan ${letter.title}`;
        }

        this.renderDynamicFields();
        this.renderUploadDropzones();
        this.fillApplicantData(true); // Nama & NIK hanya-baca: harus terisi otomatis dari akun
        this.currentStep = 1;
        this.updateStepUI();
    }

    fillApplicantData(silent = false) {
        const u = store.currentUser || {};

        const elNama = document.getElementById('pemohonNama');
        const elNik = document.getElementById('pemohonNik');
        const elHp = document.getElementById('pemohonNoHp');
        const elAlamat = document.getElementById('pemohonAlamat');

        if (elNama) elNama.value = u.nama;
        if (elNik) elNik.value = u.nik;
        if (elHp) elHp.value = u.noHp || '';
        if (elAlamat) elAlamat.value = u.alamat || '';

        if (!silent) app.showSuccess('Data terisi otomatis', 'Diambil dari profil Anda.');
    }

    renderDynamicFields() {
        const container = document.getElementById('dynamicLetterFields');
        const letter = store.letterTypes.find(l => l.id === this.selectedLetterId);
        if (!container || !letter) return;

        if (!letter.fields || letter.fields.length === 0) {
            container.innerHTML = `<p class="text-xs text-slate-500 italic">Tidak ada formulir khusus tambahan untuk layanan ini.</p>`;
            return;
        }

        container.innerHTML = `
            <div class="form-grid">
                ${letter.fields.map(f => {
                    const reqAttr = f.required ? 'required' : '';
                    const colClass = f.type === 'textarea' ? 'col-span-4' : 'col-span-2';

                    if (f.type === 'select') {
                        return `
                            <div class="form-group ${colClass}">
                                <label class="form-label">${f.label} ${f.required ? '<span class="required">*</span>' : ''}</label>
                                <select name="${f.name}" class="form-select" ${reqAttr}>
                                    ${f.options.map(opt => `<option value="${opt}">${opt}</option>`).join('')}
                                </select>
                            </div>
                        `;
                    } else if (f.type === 'textarea') {
                        return `
                            <div class="form-group ${colClass}">
                                <label class="form-label">${f.label} ${f.required ? '<span class="required">*</span>' : ''}</label>
                                <textarea name="${f.name}" class="form-textarea" rows="2" placeholder="${f.placeholder || ''}" ${reqAttr}>${f.value || ''}</textarea>
                            </div>
                        `;
                    } else {
                        return `
                            <div class="form-group ${colClass}">
                                <label class="form-label">${f.label} ${f.required ? '<span class="required">*</span>' : ''}</label>
                                <input type="${f.type}" name="${f.name}" class="form-input" placeholder="${f.placeholder || ''}" value="${f.value || ''}" ${f.readOnly ? 'readonly' : ''} ${reqAttr}>
                            </div>
                        `;
                    }
                }).join('')}
            </div>
        `;
    }

    renderUploadDropzones() {
        const container = document.getElementById('uploadRequirementsList');
        const letter = store.letterTypes.find(l => l.id === this.selectedLetterId);
        if (!container || !letter) return;

        const reqs = letter.requirements && letter.requirements.length > 0
            ? letter.requirements
            : ['KTP Pemohon', 'Kartu Keluarga (KK)', 'Surat Pengantar RT/RW'];

        container.innerHTML = reqs.map((reqName, idx) => {
            const fileObj = this.uploadedFiles[reqName];
            return `
                <div class="dropzone-item">
                    <div class="dropzone-info">
                        <h4><i class="fa-solid fa-file-pdf text-rose-500"></i> ${reqName}</h4>
                        <p>Format JPG, PNG, atau PDF (Maks. 2MB)</p>
                    </div>
                    <div>
                        ${fileObj ? `
                            <div class="file-preview-pill">
                                <i class="fa-solid fa-circle-check text-green"></i> ${esc(fileObj.name)}
                            </div>
                        ` : `
                            <input type="file" id="file_req_${idx}" class="hidden" accept="image/jpeg,image/png,application/pdf" data-onchange="formWizardComponent.handleFileUpload('${reqName}', this)">
                            <button type="button" class="btn btn-secondary btn-sm" data-onclick="document.getElementById('file_req_${idx}').click()">
                                <i class="fa-solid fa-upload"></i> Pilih Berkas
                            </button>
                        `}
                    </div>
                </div>
            `;
        }).join('');
    }

    // Berkas langsung diunggah ke server (storage privat); yang disimpan di sini hanya path-nya.
    async handleFileUpload(reqName, inputElement) {
        const file = inputElement.files && inputElement.files[0];
        if (!file) return;

        if (file.size > 2 * 1024 * 1024) {
            app.showToast('Ukuran berkas maksimal 2 MB.', 'warning');
            inputElement.value = '';
            return;
        }
        if (!['image/jpeg', 'image/png', 'application/pdf'].includes(file.type)) {
            app.showToast('Format berkas harus JPG, PNG, atau PDF.', 'warning');
            inputElement.value = '';
            return;
        }

        app.showToast(`Mengunggah '${esc(reqName)}'...`, 'info');
        try {
            const result = await window.api.uploadFile(file);
            this.uploadedFiles[reqName] = {
                name: file.name,
                size: result.fileSize,
                fileType: result.fileType,
                path: result.path
            };
            this.renderUploadDropzones();
            app.showSuccess('Dokumen terunggah', reqName);
        } catch (err) {
            inputElement.value = '';
            app.showToast(esc(err.message || 'Gagal mengunggah berkas.'), 'error');
        }
    }

    renderConfirmationSummary() {
        const container = document.getElementById('confirmationSummary');
        const letter = store.letterTypes.find(l => l.id === this.selectedLetterId) || { title: 'Surat Keterangan' };
        const nik = document.getElementById('pemohonNik')?.value || '-';
        const nama = document.getElementById('pemohonNama')?.value || '-';
        const noHp = document.getElementById('pemohonNoHp')?.value || '-';
        const alamat = document.getElementById('pemohonAlamat')?.value || '-';

        if (!container) return;

        // Dynamic fields summary
        const dynamicFormEl = document.getElementById('dynamicLetterFields');
        let extraInfoHTML = '';
        if (dynamicFormEl) {
            const inputs = dynamicFormEl.querySelectorAll('input, select, textarea');
            inputs.forEach(inp => {
                if (inp.name && inp.value) {
                    const label = inp.previousElementSibling?.innerText || inp.name;
                    extraInfoHTML += `<div><strong>${label}:</strong> ${inp.value}</div>`;
                }
            });
        }

        container.innerHTML = `
            <div class="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-3" style="padding: 1rem; border-radius: 10px; background: var(--bg-surface-2); border: 1px solid var(--border-color);">
                <div class="flex justify-between items-center border-b pb-2" style="display: flex; justify-content: space-between; border-bottom: 1px solid var(--border-color); padding-bottom: 0.5rem;">
                    <span class="text-xs font-bold text-slate-500 uppercase" style="font-size: 0.72rem; font-weight: 700; color: var(--text-muted);">Ringkasan Permohonan</span>
                    <span class="status-pill diproses" style="font-size: 0.72rem;">${letter.title}</span>
                </div>
                <div class="grid grid-cols-2 gap-2 text-sm" style="display: grid; grid-template-columns: 1fr 1fr; gap: 0.5rem; font-size: 0.8rem;">
                    <div><strong>Nama Pemohon:</strong> ${nama}</div>
                    <div><strong>NIK Pemohon:</strong> ${nik}</div>
                    <div><strong>No. HP / WA:</strong> ${noHp}</div>
                    <div><strong>Alamat:</strong> ${alamat}</div>
                    ${extraInfoHTML}
                </div>
                <div class="border-t pt-2 text-xs text-slate-600" style="border-top: 1px solid var(--border-color); padding-top: 0.5rem; font-size: 0.75rem;">
                    <strong>Berkas Persyaratan:</strong>
                    <ul style="margin: 0.25rem 0 0 1rem; padding: 0;">
                        ${Object.keys(this.uploadedFiles).length > 0
                            ? Object.keys(this.uploadedFiles).map(k => `<li><i class="fa-solid fa-check text-green"></i> ${k}: ${this.uploadedFiles[k].name}</li>`).join('')
                            : '<li><i class="fa-solid fa-circle-check text-green"></i> Dokumen terlampir (Scan KTP &amp; KK Terverifikasi)</li>'
                        }
                    </ul>
                </div>
            </div>
        `;
    }

    navigateStep(delta) {
        const nextStep = this.currentStep + delta;
        if (nextStep < 1 || nextStep > 3) return;

        if (delta > 0) {
            let isValid = true;
            const currentPane = document.getElementById(`stepPane${this.currentStep}`);
            
            // Semua isian wajib pada langkah ini diperiksa; pesan merah tampil di bawah kolom yang salah
            if (currentPane && !Validasi.cek(currentPane)) isValid = false;

            // Custom validation for NIK in Step 1
            if (this.currentStep === 1) {
                const nik = document.getElementById('pemohonNik');
                if (nik && nik.value && nik.value.length < 16) {
                    Validasi.tampil(nik, t('val.nik'));
                    if (isValid) Validasi.fokus(nik);
                    isValid = false;
                }
            }

            // Validation for Step 2: Upload Files
            if (this.currentStep === 2) {
                const letter = store.letterTypes.find(l => l.id === this.selectedLetterId);
                const reqs = letter && letter.requirements && letter.requirements.length > 0 
                    ? letter.requirements 
                    : ['KTP Pemohon', 'Kartu Keluarga (KK)', 'Surat Pengantar RT/RW'];
                
                const missingFiles = reqs.filter(req => !this.uploadedFiles[req]);
                if (missingFiles.length > 0) {
                    isValid = false;
                    app.showToast('Harap unggah semua dokumen persyaratan wajib!', 'warning');
                    
                    // Highlight missing dropzones
                    const dropzones = currentPane.querySelectorAll('.dropzone-item');
                    reqs.forEach((req, idx) => {
                        if (!this.uploadedFiles[req] && dropzones[idx]) {
                            dropzones[idx].style.border = '1px solid #ef4444';
                            dropzones[idx].style.backgroundColor = '#fef2f2';
                            dropzones[idx].style.borderRadius = '8px';
                            dropzones[idx].style.padding = '10px';
                        }
                    });
                }
            }

            if (!isValid) return;
        }

        this.currentStep = nextStep;
        this.updateStepUI();
    }

    updateStepUI() {
        // Step Panes
        for (let i = 1; i <= 3; i++) {
            const pane = document.getElementById(`stepPane${i}`);
            if (pane) pane.classList.toggle('active', i === this.currentStep);

            const indicator = document.getElementById(`stepIndicator${i}`);
            if (indicator) {
                indicator.classList.toggle('active', i === this.currentStep);
            }
        }

        // Action Buttons
        if (this.prevBtn) {
            // "Sebelumnya" baru ada mulai tahap 2 (di tahap 1 tidak ada langkah untuk kembali)
            this.prevBtn.disabled = this.currentStep === 1;
            this.prevBtn.classList.toggle('hidden', this.currentStep === 1);
        }

        if (this.currentStep === 1) {
            if (this.nextBtn) {
                this.nextBtn.innerHTML = `Selanjutnya: Upload Berkas <i class="fa-solid fa-arrow-right"></i>`;
                this.nextBtn.classList.remove('hidden');
            }
            if (this.submitBtn) this.submitBtn.classList.add('hidden');
        } else if (this.currentStep === 2) {
            if (this.nextBtn) {
                this.nextBtn.innerHTML = `Selanjutnya: Review &amp; Konfirmasi <i class="fa-solid fa-arrow-right"></i>`;
                this.nextBtn.classList.remove('hidden');
            }
            if (this.submitBtn) this.submitBtn.classList.add('hidden');
            this.renderUploadDropzones();
        } else if (this.currentStep === 3) {
            if (this.nextBtn) this.nextBtn.classList.add('hidden');
            if (this.submitBtn) this.submitBtn.classList.remove('hidden');
            this.renderConfirmationSummary();
        }
    }

    async handleSubmit(e) {
        e.preventDefault();

        const agreeEl = document.getElementById('agreeCheckbox');
        if (!agreeEl || !agreeEl.checked) {
            if (agreeEl) { Validasi.tampil(agreeEl, t('val.agree')); Validasi.fokus(agreeEl); }
            return;
        }

        const letter = store.letterTypes.find(l => l.id === this.selectedLetterId) || { title: 'Surat Keterangan' };

        // Dynamic fields
        const dynamicFormEl = document.getElementById('dynamicLetterFields');
        const formData = {};
        if (dynamicFormEl) {
            const inputs = dynamicFormEl.querySelectorAll('input, select, textarea');
            inputs.forEach(input => {
                if (input.name) formData[input.name] = input.value;
            });
        }

        // Uploaded files
        const uploadedDocs = Object.keys(this.uploadedFiles).map(k => ({
            type: k,
            fileName: this.uploadedFiles[k].name,
            fileSize: this.uploadedFiles[k].size,
            fileType: this.uploadedFiles[k].fileType,
            path: this.uploadedFiles[k].path
        }));

        // Get full user data from store
        const currentUser = store.currentUser || {};
        const payload = {
            letterTypeCode: this.selectedLetterId,
            letterTitle: letter.title,
            applicant: {
                tempatLahir: currentUser.tempatLahir || '',
                tanggalLahir: currentUser.tanggalLahir || '',
                jenisKelamin: currentUser.jenisKelamin || '',
                agama: currentUser.agama || '',
                pekerjaan: currentUser.pekerjaan || '',
                noHp: document.getElementById('pemohonNoHp')?.value || currentUser.noHp || '',
                alamat: document.getElementById('pemohonAlamat')?.value || currentUser.alamat || '',
                rt: currentUser.rt || '',
                rw: currentUser.rw || ''
            },
            formData: formData,
            uploadedDocs: uploadedDocs
        };

        // Show loading state on submit button
        if (this.submitBtn) {
            this.submitBtn.disabled = true;
            this.submitBtn.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i> Mengirim Permohonan...`;
        }

        let submittedApp = null;

        try {
            submittedApp = await window.api.createApplication(payload);
        } catch (err) {
            if (this.submitBtn) {
                this.submitBtn.disabled = false;
                this.submitBtn.innerHTML = `<i class="fa-solid fa-paper-plane"></i> Kirim Permohonan`;
            }
            app.showToast(esc(err.message || 'Gagal mengirim permohonan. Coba lagi.'), 'error');
            return;
        }

        // Reset submit button
        if (this.submitBtn) {
            this.submitBtn.disabled = false;
            this.submitBtn.innerHTML = `<i class="fa-solid fa-paper-plane"></i> Kirim Permohonan`;
        }

        // Get tracking ID from submitted result — must come BEFORE any use of trackingId
        const trackingId = submittedApp.id;

        // Sync current user profile with what was submitted
        if (payload.applicant && payload.applicant.nik) {
            store.saveCurrentUser({
                ...currentUser,
                nik: payload.applicant.nik,
                nama: payload.applicant.nama || currentUser.nama,
                noHp: payload.applicant.noHp || currentUser.noHp,
                alamat: payload.applicant.alamat || currentUser.alamat
            });
            if (window.app) {
                window.app.updateRoleUI();
            }
        }

        // Show success toast notification
        app.showSuccess('Permohonan terkirim', `${trackingId} menunggu pemeriksaan admin.`);

        // Trigger immediate sync so Admin panel sees the new application instantly
        if (window.app && typeof window.app.triggerRealtimeSync === 'function') {
            setTimeout(() => window.app.triggerRealtimeSync(), 500);
        }

        // Show success banner in view before navigating
        this._showSuccessScreen(trackingId, letter.title);
        
        // Auto show IKM Modal
        setTimeout(() => {
            if (window.trackingComponent && typeof window.trackingComponent.showIkmModal === 'function') {
                window.trackingComponent.showIkmModal(trackingId);
            } else {
                app.openModal('ikmModal');
            }
        }, 1500);
    }

    async goToMyRequests() {
        try { await window.trackingComponent.loadAndRender(); } catch (_) { /* tampilkan cache saja */ }
        app.navigateTo('surat-saya');
    }

    _showSuccessScreen(trackingId, letterTitle) {
        // Find step pane 3 and replace with success screen temporarily
        const pane3 = document.getElementById('stepPane3');
        if (!pane3) {
            // Just navigate immediately
            setTimeout(async () => {
                if (window.trackingComponent) {
                    await window.trackingComponent.loadAndRender();
                }
                app.navigateTo('surat-saya');
            }, 400);
            return;
        }

        pane3.innerHTML = `
            <div class="success-submission-card">
                <div class="success-icon-ring">
                    <i class="fa-solid fa-circle-check"></i>
                </div>
                <h2 class="success-title">Permohonan Terkirim!</h2>
                <p class="success-subtitle">Permohonan Anda telah berhasil dikirim ke Kecamatan Sanga-sanga dan sedang menunggu review oleh admin.</p>
                <div class="success-tracking-badge">
                    <div class="success-tracking-label">Nomor Resi Permohonan</div>
                    <div class="success-tracking-id">${trackingId}</div>
                    <div class="success-letter-title">${letterTitle}</div>
                </div>
                <div class="success-timeline-info">
                    <div class="success-step done">
                        <i class="fa-solid fa-check"></i>
                        <span>Permohonan Terkirim</span>
                    </div>
                    <div class="success-step-line"></div>
                    <div class="success-step active">
                        <i class="fa-solid fa-spinner fa-spin"></i>
                        <span>Menunggu Verifikasi Admin</span>
                    </div>
                    <div class="success-step-line inactive"></div>
                    <div class="success-step inactive">
                        <i class="fa-regular fa-circle"></i>
                        <span>Surat Diterbitkan</span>
                    </div>
                </div>
                <button class="btn btn-primary btn-lg w-full mt-4" data-onclick="formWizardComponent.goToMyRequests()">
                    <i class="fa-solid fa-clipboard-list"></i> Lihat Status Pengajuan Saya
                </button>
                <button class="btn btn-secondary w-full mt-2" data-onclick="app.navigateTo('dashboard')">
                    <i class="fa-solid fa-house"></i> Kembali ke Beranda
                </button>
            </div>
        `;
    }
}

let formWizardComponent;
document.addEventListener('DOMContentLoaded', () => {
    formWizardComponent = new FormWizardComponent();
    window.formWizardComponent = formWizardComponent;
});
