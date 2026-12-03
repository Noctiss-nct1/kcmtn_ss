/**
 * E-SURAT KECAMATAN - MAIN APPLICATION COORDINATOR
 * TRANSLATIONS moved to js/core/translations.js
 */

class App {
    constructor() {
        this.currentView = 'dashboard';
        this.currentRole = store.currentRole;

        this.init();
    }


    renderHomeServices() {
        const grid = document.getElementById('homeServicesGrid');
        if (!grid) return;

        const types = store.letterTypes.slice(0, 8);
        let html = '';

        types.forEach(type => {
            html += `
                <div class="service-card" data-onclick="app.showLetterDetail('${type.id}')">
                    <div class="service-card-top">
                        <div class="service-icon-box bg-${type.badgeColor}-soft">
                            <i class="fa-solid ${type.icon} text-${type.badgeColor}"></i>
                        </div>
                        <div class="service-info">
                            <h3 class="service-title">${type.title}</h3>
                            <p class="service-desc">${type.description}</p>
                        </div>
                    </div>
                    <div class="service-card-bottom">
                        <span class="service-link" data-i18n="katalog.btn.ajukan">Ajukan <i class="fa-solid fa-arrow-right"></i></span>
                    </div>
                </div>
            `;
        });

        grid.innerHTML = html;
        this.applyLanguage(this.language || 'id', false);
    }

    init() {
        this.renderHomeServices();
        this.bindNavigation();
        this.bindRoleSwitcher();
        this.bindQuickTrack();
        this.bindMobileSidebar();
        this.bindLoginUX();
        this.bindLogoutConfirm();
        this.syncUserToFormInputs();
        this.updateRoleUI();
        this.updateStatsUI();

        // Apply saved theme & language on load (no toast on init)
        this.applyTheme(store.theme, false);
        this.applyLanguage(store.language, false);

        // Pastikan web dibuka lewat server aplikasi; jika tidak, beri tahu alamat yang benar
        this.checkServer();
        window.addEventListener('resize', () => { const b = document.getElementById('serverBanner'); if (b && !b.classList.contains('hidden')) document.body.style.setProperty('--banner-h', b.offsetHeight + 'px'); });
        window.addEventListener('focus', () => { const b = document.getElementById('serverBanner'); if (b && !b.classList.contains('hidden')) this.checkServer(); });

        // ALWAYS REQUIRE LOGIN FIRST IF NOT LOGGED IN
        const isPublicHash = window.location.hash.replace('#', '').startsWith('cek-keaslian');
        if (!store.isLoggedIn) {
            if (!isPublicHash) this.requireLogin();
        } else {
            this.refreshProfileFromServer();
        }

        document.documentElement.classList.remove('tamu-awal'); // sejak titik ini layar login diatur app (lihat awal.js)

        // Tautan reset password dari email: tampilkan form password baru (di atas layar login)
        this.openResetFromHash();

        // Handle hash navigation
        window.addEventListener('hashchange', () => this.handleHashChange());
        this.handleHashChange();

        // Close profile dropdown on outside click
        document.addEventListener('click', (e) => {
            const wrap = document.getElementById('userProfileChipWrap');
            if (wrap && !wrap.contains(e.target)) {
                this.closeProfileDropdown();
            }
        });

        // Start Universal Real-Time Cloud Synchronization Loop (Mobile + Desktop Sync)
        this.startGlobalRealtimeSync();

        // Alamat situs resmi untuk QR pada surat
        window.api.getPublicConfig().then(c => { window.ESURAT_PUBLIC_URL = c.publicUrl || ''; }).catch(() => { });
    }

    bindNavigation() {
        const navLinks = document.querySelectorAll('.nav-item, .mobile-bottom-nav-item, [data-view]');
        navLinks.forEach(link => {
            link.addEventListener('click', (e) => {
                const targetView = link.getAttribute('data-view') || link.getAttribute('href')?.replace('#', '');
                if (targetView) {
                    e.preventDefault();
                    this.navigateTo(targetView);
                }
            });
        });
    }

    navigateTo(viewId, params = {}) {
        // Selain "Cek Keaslian" (publik), semua halaman butuh login.
        if (!store.isLoggedIn && viewId !== 'cek-keaslian') {
            this.requireLogin();
            return;
        }
        // Halaman admin hanya untuk akun admin (server tetap memvalidasi setiap request).
        if ((viewId === 'admin-verifikasi' || viewId === 'admin-arsip') && this.currentRole !== 'admin') {
            viewId = 'dashboard';
        }

        // Beranda admin berbeda dari beranda warga; alamat (#dashboard) dan penanda menu tetap "dashboard"
        const navId = viewId;
        if (viewId === 'dashboard' && this.currentRole === 'admin') viewId = 'admin-beranda';
        if (viewId === 'admin-beranda' && this.currentRole !== 'admin') viewId = 'dashboard';

        const views = document.querySelectorAll('.content-view');
        const navItems = document.querySelectorAll('.nav-item, .mobile-bottom-nav-item');

        views.forEach(v => v.classList.remove('active'));
        navItems.forEach(n => n.classList.remove('active'));

        const targetViewEl = document.getElementById(`view-${viewId}`);
        const activeNavEls = document.querySelectorAll(`[data-view="${navId}"]`);

        if (targetViewEl) {
            targetViewEl.classList.add('active');
            this.currentView = viewId;
            window.location.hash = navId;
        }

        activeNavEls.forEach(el => el.classList.add('active'));

        this.closeMobileSidebar();
        this.updateStatsUI();

        if (viewId === 'surat-saya' && window.trackingComponent) {
            if (this.currentRole === 'admin') {
                window.trackingComponent.loadAllAppsAndRender();
            } else {
                window.trackingComponent.renderUserRequests();
            }
        } else if (viewId === 'dashboard' && window.trackingComponent) {
            window.trackingComponent.renderDashboardRecent();
        } else if (viewId === 'admin-beranda' && window.adminHome) {
            window.adminHome.render();
        } else if (viewId === 'admin-verifikasi' && window.adminComponent) {
            window.adminComponent.renderAdminTable();
        } else if (viewId === 'admin-arsip' && window.adminComponent) {
            window.adminComponent.renderArsipTable();
        } else if (viewId === 'pengaturan') {
            this.updateRoleUI();
        }

        window.scrollTo({ top: 0, behavior: 'smooth' });
    }

    handleHashChange() {
        const raw = window.location.hash.replace('#', '');
        if (!raw) return;
        const [view, query] = raw.split('?');
        const code = query ? new URLSearchParams(query).get('kode') : null;
        this.navigateTo(view);
        if (code && view === 'cek-keaslian' && typeof qrValidatorComponent !== 'undefined' && qrValidatorComponent) {
            qrValidatorComponent.validateCode(code);
        }
    }

    bindRoleSwitcher() {
        const citizenBtn = document.getElementById('roleCitizenBtn');
        const adminBtn = document.getElementById('roleAdminBtn');

        if (citizenBtn) {
            citizenBtn.addEventListener('click', () => this.switchRole('citizen'));
        }
        if (adminBtn) {
            adminBtn.addEventListener('click', () => this.switchRole('admin'));
        }
    }

    switchRole(role) {
        // Peran ditentukan oleh akun yang login (token), bukan oleh tombol di UI.
        const authRole = (store.tokenPayload() || {}).role;
        if (!authRole || role !== authRole) return;
        this.currentRole = role;
        store.setRole(role);
        this.updateRoleUI();

        if (role === 'admin') {
            this.showToast('Mode Peran beralih ke: ADMIN KECAMATAN', 'warning');
            this.navigateTo('dashboard');
        } else {
            this.showToast('Mode Peran beralih ke: WARGA / PEMOHON', 'info');
            this.navigateTo('dashboard');
        }

        // Trigger immediate sync on role change
        if (this.triggerRealtimeSync) {
            this.triggerRealtimeSync();
        }
    }

    // ---- Universal Real-Time Cloud Sync (Every 4 seconds for all devices) ----
    startGlobalRealtimeSync() {
        if (this._globalRealtimeInterval) {
            clearInterval(this._globalRealtimeInterval);
        }

        this.triggerRealtimeSync = async () => {
            try {
                if (!store.isLoggedIn || document.hidden) return;
                this.perpanjangSesi();
                if (this.currentRole === 'admin') {
                    if (window.adminComponent) {
                        await window.adminComponent.loadAndRender();
                    }
                    if (this.currentView === 'surat-saya' && window.trackingComponent) {
                        await window.trackingComponent.loadAllAppsAndRender();
                    }
                } else {
                    if (window.trackingComponent) {
                        await window.trackingComponent.loadAndRender();
                    }
                }
                this.updateStatsUI();
            } catch (e) {
                console.warn('Realtime sync tick error:', e.message);
            }
        };

        // Jalankan sekali di awal, lalu tiap 10 detik
        setTimeout(() => this.triggerRealtimeSync(), 500);
        this._globalRealtimeInterval = setInterval(() => this.triggerRealtimeSync(), 10000);
    }

    // Dipanggil saat web dibuka, lalu paling sering tiap 6 jam selama tetap terbuka
    perpanjangSesi() {
        const kunci = (store.tokenPayload() || {}).sub;
        if (this._sesiKunci === kunci && Date.now() - this._sesiTerakhir < 6 * 60 * 60 * 1000) return;
        this._sesiKunci = kunci;
        this._sesiTerakhir = Date.now();
        window.api.refreshSession().catch(() => { this._sesiTerakhir = 0; }); // gagal (mis. offline): coba lagi nanti
    }

    // Avatar berisi inisial nama (SVG data-URI) — menggantikan foto stok yang sama untuk semua pengguna.
    makeAvatar(name) {
        const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
        const initials = ((parts[0] || '?')[0] + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
        const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200"><rect width="200" height="200" fill="#16a34a"/>`
            + `<text x="50%" y="50%" dy=".35em" text-anchor="middle" font-family="Arial,Helvetica,sans-serif" font-size="84" font-weight="700" fill="#ffffff">${esc(initials)}</text></svg>`;
        return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    }

    // Menu bawah (ponsel): warga =Beranda/Layanan/Ajukan/Pengajuan/Profil, admin = Beranda/Verifikasi/Arsip/Pengajuan/Profil
    updateMobileNav() {
        const items = document.querySelectorAll('.mobile-bottom-nav .mobile-bottom-nav-item');
        if (items.length < 3) return;
        const isAdmin = this.currentRole === 'admin';
        const cfg = isAdmin
            ? [{ view: 'admin-verifikasi', label: 'Verifikasi', icon: 'fa-clipboard-check' }, { view: 'admin-arsip', label: 'Arsip', icon: 'fa-box-archive' }]
            : [{ view: 'katalog', label: 'Layanan', icon: 'fa-file-lines' }, { view: 'pengajuan-baru', label: 'Ajukan', icon: 'fa-plus' }];
        [items[1], items[2]].forEach((el, i) => {
            el.setAttribute('data-view', cfg[i].view);
            el.setAttribute('href', '#' + cfg[i].view);
            const span = el.querySelector('span');
            if (span) span.textContent = cfg[i].label;
            const icon = el.querySelector('i');
            if (icon) icon.className = 'fa-solid ' + cfg[i].icon;
        });

        // item ke-4: warga = Pengajuan, admin = Notifikasi (daftar pengajuan admin sudah ada di Verifikasi)
        const n3 = items[3];
        if (n3) {
            const span = n3.querySelector('span'), icon = n3.querySelector('i');
            if (isAdmin) {
                n3.removeAttribute('data-view');
                n3.setAttribute('href', '#');
                n3.setAttribute('data-notif', '1');
                n3.setAttribute('data-onclick', 'notifComponent.bukaDaftar()');
                if (span) span.textContent = 'Notifikasi';
                if (icon) icon.className = 'fa-solid fa-bell';
            } else {
                n3.setAttribute('data-view', 'surat-saya');
                n3.setAttribute('href', '#surat-saya');
                n3.removeAttribute('data-notif');
                n3.removeAttribute('data-onclick');
                n3.removeAttribute('data-badge');
                if (span) span.textContent = 'Pengajuan';
                if (icon) icon.className = 'fa-solid fa-clipboard-list';
            }
        }
    }

    // Elemen ber-atribut data-role-only="citizen|admin" hanya tampil untuk peran tersebut (menu samping)
    applyRoleVisibility() {
        const role = this.currentRole === 'admin' ? 'admin' : 'citizen';
        document.querySelectorAll('[data-role-only]').forEach(el => el.classList.toggle('hidden', el.dataset.roleOnly !== role));
        document.querySelectorAll('[data-guest-only]').forEach(el => el.classList.toggle('hidden', !!store.isLoggedIn));
    }

    updateRoleUI() {
        this.updateMobileNav();
        this.applyRoleVisibility();
        this._tampilkanTombolFoto();
        if (window.catalogComponent) window.catalogComponent.render(); // tombol "Ajukan" hanya untuk warga
        if (window.notifComponent) window.notifComponent.refresh();     // notifikasi mengikuti peran/akun
        const citizenBtn = document.getElementById('roleCitizenBtn');
        const adminBtn = document.getElementById('roleAdminBtn');
        const adminSection = document.getElementById('adminSidebarSection');
        const roleSwitcher = document.querySelector('.dropdown-item-role');
        if (roleSwitcher) roleSwitcher.style.display = 'none';

        // Topbar Chip & Dropdown elements
        const headerName = document.getElementById('headerUserName');
        const headerRole = document.getElementById('headerUserRole');
        const headerAvatar = document.getElementById('headerUserAvatar');
        const dropdownName = document.getElementById('dropdownUserName');
        const dropdownNik = document.getElementById('dropdownUserNik');
        const welcomeName = document.getElementById('welcomeUserName');

        // Sidebar elements (if present)
        const sidebarName = document.getElementById('sidebarUserName');
        const sidebarNik = document.getElementById('sidebarUserNik');
        const sidebarAvatar = document.getElementById('sidebarAvatar');

        // Settings / Profile page elements
        const settingsDisplayName = document.getElementById('settingsDisplayName');
        const settingsDisplayNik = document.getElementById('settingsDisplayNik');
        const settingsAvatar = document.getElementById('settingsAvatar');
        const settingsNama = document.getElementById('settingsNama');
        const settingsNik = document.getElementById('settingsNik');
        const settingsEmail = document.getElementById('settingsEmail');
        const settingsNoHp = document.getElementById('settingsNoHp');
        const settingsAlamat = document.getElementById('settingsAlamat');
        const settingsRt = document.getElementById('settingsRt');
        const settingsRw = document.getElementById('settingsRw');
        const settingsNikLabel = document.querySelector('#settingsPanel-profil label[data-i18n="form.nik"]');

        // Update nav label for surat-saya
        const navSuratSayaLabel = document.getElementById('navSuratSayaLabel');
        const suratSayaViewTitle = document.getElementById('suratSayaViewTitle');
        const suratSayaViewSubtitle = document.getElementById('suratSayaViewSubtitle');
        const mobileNavSuratLabel = document.querySelector('#mobileBottomNav [data-view="surat-saya"] span');

        if (this.currentRole === 'admin') {
            if (navSuratSayaLabel) navSuratSayaLabel.innerText = 'Pengajuan Warga';
            if (suratSayaViewTitle) suratSayaViewTitle.innerText = 'Pengajuan Warga';
            if (suratSayaViewSubtitle) suratSayaViewSubtitle.innerText = 'Daftar semua pengajuan surat dari seluruh warga.';
            if (mobileNavSuratLabel) mobileNavSuratLabel.innerText = 'Pengajuan Warga';
            if (citizenBtn) citizenBtn.classList.remove('active');
            if (adminBtn) adminBtn.classList.add('active');
            if (adminSection) adminSection.classList.remove('hidden');

            const adminName = (store.adminUser && store.adminUser.nama) ? store.adminUser.nama : 'Admin';
            const adminNip = (store.adminUser && store.adminUser.nip) ? store.adminUser.nip : '-';
            const adminAvatarUrl = (store.adminUser && store.adminUser.foto) || this.makeAvatar(adminName);
            const adminEmail = (store.adminUser && store.adminUser.email) ? store.adminUser.email : '';
            const adminNoHp = (store.adminUser && store.adminUser.noHp) ? store.adminUser.noHp : '';
            const adminAlamat = (store.adminUser && store.adminUser.alamat) ? store.adminUser.alamat : '';

            if (headerName) headerName.innerText = adminName;
            if (headerRole) headerRole.innerText = 'Admin Kecamatan';
            if (headerAvatar) headerAvatar.src = adminAvatarUrl;
            if (dropdownName) dropdownName.innerText = adminName;
            if (dropdownNik) dropdownNik.innerText = `NIP ${adminNip}`;
            if (welcomeName) welcomeName.innerText = adminName;

            if (sidebarName) sidebarName.innerText = adminName.toUpperCase();
            if (sidebarNik) sidebarNik.innerText = `NIP ${adminNip}`;
            if (sidebarAvatar) sidebarAvatar.src = adminAvatarUrl;

            // Update Settings / Profil Saya page for Admin
            if (settingsDisplayName) settingsDisplayName.innerText = adminName.toUpperCase();
            if (settingsDisplayNik) settingsDisplayNik.innerText = `NIP ${adminNip}`;
            if (settingsAvatar) settingsAvatar.src = adminAvatarUrl;
            if (settingsNama) settingsNama.value = adminName;
            if (settingsNik) {
                settingsNik.value = adminNip;
                settingsNik.placeholder = 'Masukkan NIP Admin';
            }
            if (settingsNikLabel) settingsNikLabel.innerText = 'NIP (Nomor Induk Pegawai)';
            if (settingsEmail) settingsEmail.value = adminEmail;
            if (settingsNoHp) settingsNoHp.value = adminNoHp;
            if (settingsAlamat) settingsAlamat.value = adminAlamat;
            if (settingsRt) settingsRt.value = '-';
            if (settingsRw) settingsRw.value = '-';
        } else {
            if (navSuratSayaLabel) navSuratSayaLabel.innerText = 'Pengajuan Saya';
            if (suratSayaViewTitle) suratSayaViewTitle.innerText = 'Pengajuan Saya';
            if (suratSayaViewSubtitle) suratSayaViewSubtitle.innerText = 'Berikut adalah daftar pengajuan surat Anda.';
            if (mobileNavSuratLabel) mobileNavSuratLabel.innerText = 'Pengajuan Saya';
            if (citizenBtn) citizenBtn.classList.add('active');
            if (adminBtn) adminBtn.classList.remove('active');
            if (adminSection) adminSection.classList.add('hidden');

            const userName = (store.currentUser && store.currentUser.nama) ? store.currentUser.nama : 'Warga';
            const userNik = (store.currentUser && store.currentUser.nik) ? store.currentUser.nik : '';
            const userAvatarUrl = (store.currentUser && store.currentUser.foto) || this.makeAvatar(userName);
            const userEmail = (store.currentUser && store.currentUser.email) ? store.currentUser.email : '';
            const userNoHp = (store.currentUser && store.currentUser.noHp) ? store.currentUser.noHp : '';
            const userAlamat = (store.currentUser && store.currentUser.alamat) ? store.currentUser.alamat : '';
            const userRt = (store.currentUser && store.currentUser.rt) ? store.currentUser.rt : '';
            const userRw = (store.currentUser && store.currentUser.rw) ? store.currentUser.rw : '';

            if (headerName) headerName.innerText = userName;
            if (headerRole) headerRole.innerText = 'Warga';
            if (headerAvatar) headerAvatar.src = userAvatarUrl;
            if (dropdownName) dropdownName.innerText = userName;
            if (dropdownNik) dropdownNik.innerText = `NIK ${userNik}`;
            if (welcomeName) welcomeName.innerText = userName;

            if (sidebarName) sidebarName.innerText = userName.toUpperCase();
            if (sidebarNik) sidebarNik.innerText = `NIK ${userNik}`;
            if (sidebarAvatar) sidebarAvatar.src = userAvatarUrl;

            // Update Settings / Profil Saya page for Citizen
            if (settingsDisplayName) settingsDisplayName.innerText = userName.toUpperCase();
            if (settingsDisplayNik) settingsDisplayNik.innerText = `NIK ${userNik}`;
            if (settingsAvatar) settingsAvatar.src = userAvatarUrl;
            if (settingsNama) settingsNama.value = userName;
            if (settingsNik) {
                settingsNik.value = userNik;
                settingsNik.placeholder = 'Masukkan 16 digit NIK';
            }
            if (settingsNikLabel) settingsNikLabel.innerText = 'NIK (Nomor Induk Kependudukan)';
            if (settingsEmail) settingsEmail.value = userEmail;
            if (settingsNoHp) settingsNoHp.value = userNoHp;
            if (settingsAlamat) settingsAlamat.value = userAlamat;
            if (settingsRt) settingsRt.value = userRt;
            if (settingsRw) settingsRw.value = userRw;
        }
    }

    updateStatsUI() {
        const currentNik = store.currentUser ? store.currentUser.nik : null;
        const stats = store.getStats(this.currentRole, currentNik);
        const elTotal = document.getElementById('statTotalPermohonan');
        const elPending = document.getElementById('statMenungguVerifikasi');
        const elSelesai = document.getElementById('statSelesai');

        if (elTotal) elTotal.innerText = stats.total;
        if (elPending) elPending.innerText = stats.pending;
        if (elSelesai) elSelesai.innerText = stats.approved;
    }

    bindQuickTrack() {
        const form = document.getElementById('quickTrackForm');
        const input = document.getElementById('quickTrackInput');

        if (form && input) {
            form.addEventListener('submit', async (e) => {
                e.preventDefault();
                const code = input.value.trim();
                if (!code) return;
                // Cek ke server: pemilik/admin melihat detail lengkap, pihak lain hanya status & riwayat (NIK disamarkan).
                try {
                    const data = await window.api.trackByResi(code);
                    if (window.trackingComponent) {
                        window.trackingComponent.showTrackingDetail(data.id, window.api.mapAppOut(data));
                    }
                } catch (err) {
                    this.showToast(err.status === 404 ? `Nomor resi "${esc(code)}" tidak ditemukan.` : esc(err.message), 'error');
                }
            });
        }
    }

    startApplication(letterTypeId) {
        this.selectedLetterDetailId = letterTypeId;
        if (window.formWizardComponent) {
            window.formWizardComponent.selectLetterType(letterTypeId);
        }
        this.navigateTo('pengajuan-baru');
    }

    showLetterDetail(letterId) {
        this.selectedLetterDetailId = letterId;
        const letter = (store.letterTypes && store.letterTypes.find(l => l.id === letterId)) || {
            title: 'Surat Keterangan',
            description: 'Layanan administrasi resmi kecamatan.',
            estTime: '1 - 2 Hari Kerja',
            requirements: ['KTP Pemohon', 'Kartu Keluarga (KK)', 'Surat Pengantar RT/RW']
        };

        const titleEl = document.getElementById('detailServiceTitle');
        const estEl = document.getElementById('detailServiceEstTime');
        const descEl = document.getElementById('detailServiceDesc');
        const reqListEl = document.getElementById('detailServiceReqList');

        if (titleEl) titleEl.innerText = letter.title || 'Surat Keterangan';
        if (estEl) estEl.innerText = letter.estTime || '1 - 2 Hari Kerja';
        if (descEl) descEl.innerText = letter.description || 'Layanan administrasi resmi kecamatan Sejahtera.';
        if (reqListEl && letter.requirements) {
            reqListEl.innerHTML = letter.requirements.map(req => `
                <li><i class="fa-solid fa-check text-green"></i> ${req}</li>
            `).join('');
        }

        this.navigateTo('detail-layanan');
    }

    startApplicationFromDetail() {
        const id = this.selectedLetterDetailId || 'sku';
        this.startApplication(id);
    }

    toggleProfileDropdown() {
        const menu = document.getElementById('profileDropdownMenu');
        if (menu) {
            menu.classList.toggle('hidden');
        }
    }

    closeProfileDropdown() {
        const menu = document.getElementById('profileDropdownMenu');
        if (menu) {
            menu.classList.add('hidden');
        }
    }

    bindMobileSidebar() {
        const toggleBtn = document.getElementById('sidebarToggleBtn');
        const sidebar = document.getElementById('sidebar');
        const overlay = document.getElementById('sidebarOverlay');

        if (toggleBtn && sidebar && overlay) {
            toggleBtn.addEventListener('click', () => {
                sidebar.classList.toggle('open');
                overlay.classList.toggle('active');
            });

            overlay.addEventListener('click', () => this.closeMobileSidebar());
        }
    }

    closeMobileSidebar() {
        const sidebar = document.getElementById('sidebar');
        const overlay = document.getElementById('sidebarOverlay');
        if (sidebar) sidebar.classList.remove('open');
        if (overlay) overlay.classList.remove('active');
    }

    openLoginModal() {
        this.openModal('loginModal');
    }

    switchLoginTab(type) {
        const tabUser = document.getElementById('loginTabUser');
        const tabAdmin = document.getElementById('loginTabAdmin');
        const formUser = document.getElementById('formLoginUser');
        const formAdmin = document.getElementById('formLoginAdmin');
        const isAdmin = type === 'admin';

        if (tabUser) { tabUser.classList.toggle('active', !isAdmin); tabUser.setAttribute('aria-selected', String(!isAdmin)); }
        if (tabAdmin) { tabAdmin.classList.toggle('active', isAdmin); tabAdmin.setAttribute('aria-selected', String(isAdmin)); }
        if (formUser) formUser.classList.toggle('hidden', isAdmin);
        if (formAdmin) formAdmin.classList.toggle('hidden', !isAdmin);
        this.setLoginError('user', '');
        this.setLoginError('admin', '');
        const first = document.getElementById(isAdmin ? 'loginAdminNip' : 'loginUserNik');
        if (first && window.matchMedia && !window.matchMedia('(max-width: 768px)').matches) first.focus();
    }

    // Ganti bahasa langsung dari layar login
    setLoginLang(lang) {
        this.applyLanguage(lang, false);
    }

    // Halaman publik: bisa dibuka tanpa login
    bukaCekKeaslian() {
        this.closeModal('loginModal');
        this.unlockPageAfterLogin();
        this.navigateTo('cek-keaslian');
    }

    setLoginError(which, msg) {
        const box = document.getElementById(which === 'admin' ? 'loginErrAdmin' : 'loginErrUser');
        if (!box) return;
        box.textContent = msg || '';
        box.classList.toggle('hidden', !msg);
    }

    // Perilaku kolom login yang tidak bisa lewat atribut data-on* (tombol keyboard, filter angka)
    bindLoginUX() {
        const modal = document.getElementById('loginModal');
        if (!modal) return;

        const nik = document.getElementById('loginUserNik');
        const counter = document.getElementById('loginNikCount');
        const syncCounter = () => {
            if (!nik || !counter) return;
            counter.textContent = `${nik.value.length}/16`;
            counter.classList.toggle('ok', nik.value.length === 16);
        };
        if (nik) nik.addEventListener('input', () => {
            const clean = nik.value.replace(/\D/g, '').slice(0, 16); // NIK hanya angka
            if (clean !== nik.value) nik.value = clean;
            syncCounter();
        });

        // pesan error hilang begitu pengguna mulai memperbaiki isian
        modal.addEventListener('input', (e) => {
            const form = e.target && e.target.closest ? e.target.closest('form') : null;
            if (form && form.id === 'formLoginUser') this.setLoginError('user', '');
            if (form && form.id === 'formLoginAdmin') this.setLoginError('admin', '');
        });

        // peringatan Caps Lock di bawah kolom password
        const caps = (e) => {
            if (!e.getModifierState || !e.target || e.target.type === undefined) return;
            const group = e.target.closest ? e.target.closest('.auth-field') : null;
            const hint = group ? group.querySelector('[data-caps]') : null;
            if (!hint) return;
            const on = !!e.target.closest('.input-with-icon') && e.getModifierState('CapsLock');
            hint.classList.toggle('hidden', !on);
        };
        modal.addEventListener('keydown', caps);
        modal.addEventListener('keyup', caps);
        modal.addEventListener('focusout', (e) => {
            const group = e.target && e.target.closest ? e.target.closest('.auth-field') : null;
            const hint = group ? group.querySelector('[data-caps]') : null;
            if (hint) hint.classList.add('hidden');
        });
        this._syncLoginCounter = syncCounter;
    }

    requireLogin() {
        this.openModal('loginModal');
        const wrapper = document.querySelector('.main-wrapper');
        const sidebar = document.getElementById('sidebar');
        if (wrapper) wrapper.style.filter = 'blur(6px)';
        if (sidebar) sidebar.style.filter = 'blur(6px)';
    }

    unlockPageAfterLogin() {
        const wrapper = document.querySelector('.main-wrapper');
        const sidebar = document.getElementById('sidebar');
        if (wrapper) wrapper.style.filter = 'none';
        if (sidebar) sidebar.style.filter = 'none';
    }

    async handleLoginSubmit(e, role) {
        e.preventDefault();

        const isAdmin = role === 'admin';
        const which = isAdmin ? 'admin' : 'user';
        const identifier = (document.getElementById(isAdmin ? 'loginAdminNip' : 'loginUserNik')?.value || '').trim();
        const passEl = document.getElementById(isAdmin ? 'loginAdminPass' : 'loginUserPass');
        const password = passEl?.value || '';
        const remember = !!document.getElementById(isAdmin ? 'loginRememberAdmin' : 'loginRememberUser')?.checked;

        // validasi di tempat, pesan tampil tepat di bawah kolom (bukan toast yang cepat hilang)
        let problem = '';
        let focusEl = null;
        if (!identifier && !password) { problem = t('modal.login.errEmpty'); focusEl = document.getElementById(isAdmin ? 'loginAdminNip' : 'loginUserNik'); }
        else if (!isAdmin && !/^\d{16}$/.test(identifier)) { problem = t('modal.login.errNik'); focusEl = document.getElementById('loginUserNik'); }
        else if (isAdmin && !identifier) { problem = t('modal.login.errEmpty'); focusEl = document.getElementById('loginAdminNip'); }
        else if (!password) { problem = t('modal.login.errPass'); focusEl = passEl; }
        if (problem) {
            this.setLoginError(which, problem);
            if (focusEl) focusEl.focus();
            return;
        }
        this.setLoginError(which, '');

        const form = e.target && e.target.querySelector ? e.target : null;
        const submitBtn = form ? form.querySelector('button[type="submit"]') : null;
        if (submitBtn) { submitBtn.disabled = true; submitBtn.classList.add('is-loading'); }

        const captchaBox = isAdmin ? 'captchaLoginAdmin' : 'captchaLoginUser';
        this._loginCaptcha = this._loginCaptcha || {};
        const masuk = (captchaToken) => window.api.login(identifier, password, isAdmin ? 'admin' : 'citizen', remember, captchaToken);

        try {
            // captcha hanya dipakai setelah server memintanya
            const user = this._loginCaptcha[which] ? await Captcha.pakai(captchaBox, masuk) : await masuk('');
            this._loginCaptcha[which] = false;
            document.getElementById(captchaBox)?.classList.add('hidden');
            if (passEl) passEl.value = '';
            this.applyAuthenticatedUser(user);
            this.closeModal('loginModal');
            this.showSuccess(t('ok.login.title'), t('ok.login.line').replace('{nama}', user.nama));
        } catch (err) {
            this.setLoginError(which, err.message || t('modal.login.errFail'));
            if (err.captchaRequired) {
                this._loginCaptcha[which] = true;
                this.pasangCaptcha(captchaBox, msg => this.setLoginError(which, msg));
            }
            // password dihapus hanya bila memang salah; bila yang kurang captcha, tidak perlu diketik ulang
            if (passEl && !(err.captchaRequired && err.status !== 401)) { passEl.value = ''; passEl.focus(); }
        } finally {
            if (submitBtn) { submitBtn.disabled = false; submitBtn.classList.remove('is-loading'); }
        }
    }

    // Terapkan data akun yang baru login/daftar ke UI & store
    applyAuthenticatedUser(user) {
        store.saveApplications([]); // buang cache pengajuan milik sesi sebelumnya
        if (user.role === 'admin') {
            store.saveAdminUser({ nama: user.nama, nip: user.nip || '', email: user.email || '', noHp: user.noHp || '', alamat: user.alamat || '', jabatan: user.pekerjaan || 'Admin Kecamatan', foto: user.foto || '' });
        } else {
            store.saveCurrentUser(user);
        }
        store.setLoggedIn(true);
        this.syncUserToFormInputs();
        this.unlockPageAfterLogin();
        this.currentRole = user.role === 'admin' ? 'admin' : 'citizen';
        store.setRole(this.currentRole);
        this.updateRoleUI();
        this.navigateTo('dashboard');
        if (this.triggerRealtimeSync) this.triggerRealtimeSync();
    }

    // Sesi habis / token ditolak server
    handleSessionExpired() {
        if (!store.isLoggedIn || this._keluarSemuaBerjalan) return;
        store.clearSessionData();
        this.currentRole = 'citizen';
        this.updateRoleUI();
        this.closeModal('logoutModal');
        this.batalEmailOtp();
        this.requireLogin();
        this.showToast('Sesi Anda telah berakhir. Silakan login kembali.', 'warning');
    }

    // Ambil data profil terbaru dari server setelah halaman dibuka ulang
    async refreshProfileFromServer() {
        try {
            const user = await window.api.me();
            if (user.role === 'admin') {
                store.saveAdminUser({ nama: user.nama, nip: user.nip || '', email: user.email || '', noHp: user.noHp || '', alamat: user.alamat || '', jabatan: user.pekerjaan || 'Admin Kecamatan', foto: user.foto || '' });
            } else {
                store.saveCurrentUser(user);
            }
            this.syncUserToFormInputs();
            this.updateRoleUI();
        } catch (_) { /* 401 sudah ditangani handleSessionExpired; error jaringan diabaikan */ }
    }

    togglePasswordVisibility(inputId) {
        const input = document.getElementById(inputId);
        const icon = document.getElementById(`eye_${inputId}`);
        if (!input || !icon) return;

        if (input.type === 'password') {
            input.type = 'text';
            icon.classList.remove('fa-eye');
            icon.classList.add('fa-eye-slash');
        } else {
            input.type = 'password';
            icon.classList.remove('fa-eye-slash');
            icon.classList.add('fa-eye');
        }
    }

    async handleRegisterSubmit(e) {
        e.preventDefault();
        const form = e.target;
        this._setBox('regErr', '');
        if (!Validasi.cek(form)) return; // pesan merah tampil di bawah kolom yang salah

        const nik = document.getElementById('regNik')?.value.trim() || '';
        const nama = document.getElementById('regNama')?.value.trim() || '';
        const email = document.getElementById('regEmail')?.value.trim() || '';
        const noHp = document.getElementById('regHp')?.value.trim() || '';
        const password = document.getElementById('regPass')?.value || '';

        // aturan tambahan yang sama dengan server
        const extra = [];
        if (!/^\d{16}$/.test(nik)) extra.push(['regNik', 'val.nik']);
        if (nama.length < 3) extra.push(['regNama', 'val.nama']);
        if (!/^[0-9+\-\s]{8,20}$/.test(noHp)) extra.push(['regHp', 'val.hp']);
        if (password.length < 8) extra.push(['regPass', 'val.pass8']);
        if (extra.length) {
            extra.forEach(([id, key]) => Validasi.tampil(document.getElementById(id), t(key)));
            Validasi.fokus(document.getElementById(extra[0][0]));
            return;
        }

        const submitBtn = form.querySelector('button[type="submit"]');
        if (submitBtn) { submitBtn.disabled = true; submitBtn.classList.add('is-loading'); }

        try {
            const payload = { nik, nama, email, noHp, password };
            const res = await Captcha.pakai('captchaRegister', captchaToken => window.api.register({ ...payload, captchaToken }));
            if (res.otpRequired) this.showRegisterOtp(payload, res);
            else this.finishRegister(res.user);
        } catch (err) {
            const msg = err.message || 'Pendaftaran gagal. Coba lagi.';
            // kesalahan yang menyangkut satu kolom ditampilkan tepat di bawah kolom itu
            if (/NIK/.test(msg) && /terdaftar/i.test(msg)) { Validasi.tampil(document.getElementById('regNik'), msg); Validasi.fokus(document.getElementById('regNik')); }
            else if (/email/i.test(msg) && /terdaftar|valid/i.test(msg)) { Validasi.tampil(document.getElementById('regEmail'), msg); Validasi.fokus(document.getElementById('regEmail')); }
            else this._setBox('regErr', msg);
        } finally {
            if (submitBtn) { submitBtn.disabled = false; submitBtn.classList.remove('is-loading'); }
        }
    }

    finishRegister(user) {
        const passEl = document.getElementById('regPass');
        if (passEl) passEl.value = '';
        this.backToRegisterForm();
        this._regPayload = null;
        this.applyAuthenticatedUser(user);
        this.closeModal('registerModal');
        this.closeModal('loginModal');
        this.showSuccess(t('ok.reg.title'), t('ok.reg.line').replace('{nama}', user.nama));
    }

    // ---- Daftar langkah 2: kode OTP yang dikirim ke email ----
    showRegisterOtp(payload, res) {
        this._regPayload = payload;
        document.getElementById('formRegister')?.classList.add('hidden');
        document.getElementById('formRegisterOtp')?.classList.remove('hidden');
        const mail = document.getElementById('regOtpEmail');
        if (mail) mail.textContent = payload.email;
        const input = document.getElementById('regOtp');
        if (input) { input.value = ''; input.focus(); }
        this._setBox('regOtpErr', '');
        this._setBox('regOtpOk', res.message);
        this._startOtpCountdown('regOtpResend', res.retryAfter);
        this.pasangCaptcha('captchaOtp', msg => this._setBox('regOtpErr', msg)); // dipakai bila minta kirim ulang
    }

    backToRegisterForm() {
        this._stopOtpCountdown('regOtpResend');
        document.getElementById('formRegisterOtp')?.classList.add('hidden');
        document.getElementById('formRegister')?.classList.remove('hidden');
    }

    _stopOtpCountdown(btnId) {
        clearInterval((this._otpTimers || {})[btnId]);
    }

    // tombol "Kirim ulang" dinonaktifkan selama jeda yang diminta server
    _startOtpCountdown(btnId, seconds) {
        const btn = document.getElementById(btnId);
        if (!btn) return;
        this._stopOtpCountdown(btnId);
        this._otpTimers = this._otpTimers || {};
        const until = Date.now() + (Number(seconds) || 0) * 1000; // dihitung dari jam, tetap tepat setelah tab ditinggal
        const tick = () => {
            const left = Math.ceil((until - Date.now()) / 1000);
            if (left <= 0) {
                this._stopOtpCountdown(btnId);
                btn.disabled = false;
                btn.textContent = t('modal.otp.resend');
                return;
            }
            btn.disabled = true;
            btn.textContent = t('modal.otp.resendWait').replace('{waktu}', `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`);
        };
        this._otpTimers[btnId] = setInterval(tick, 1000);
        tick();
    }

    async handleRegisterOtpSubmit(e) {
        e.preventDefault();
        if (!this._regPayload) return this.backToRegisterForm();
        const input = document.getElementById('regOtp');
        const otp = (input?.value || '').replace(/\D/g, ''); // kode yang ditempel boleh berisi spasi
        this._setBox('regOtpErr', '');
        this._setBox('regOtpOk', '');
        if (otp.length !== 6) { this._setBox('regOtpErr', t('modal.otp.errFormat')); return; }

        const btn = e.target.querySelector('button[type="submit"]');
        if (btn) { btn.disabled = true; btn.classList.add('is-loading'); }
        try {
            const res = await window.api.register({ ...this._regPayload, otp });
            this.finishRegister(res.user);
        } catch (err) {
            this._setBox('regOtpErr', err.message || t('modal.login.errFail'));
            if (input) { input.value = ''; input.focus(); }
        } finally {
            if (btn) { btn.disabled = false; btn.classList.remove('is-loading'); }
        }
    }

    async resendRegisterOtp() {
        if (!this._regPayload) return this.backToRegisterForm();
        const btn = document.getElementById('regOtpResend');
        if (btn) btn.disabled = true;
        this._setBox('regOtpErr', '');
        this._setBox('regOtpOk', '');
        try {
            const payload = this._regPayload;
            const res = await Captcha.pakai('captchaOtp', captchaToken => window.api.register({ ...payload, captchaToken }));
            this._setBox('regOtpOk', res.message);
            this._startOtpCountdown('regOtpResend', res.retryAfter);
        } catch (err) {
            this._setBox('regOtpErr', err.message || t('modal.login.errFail'));
            if (btn) btn.disabled = false;
        }
    }

    // ---- Lupa password: kirim tautan reset ke email ----
    openForgot() {
        const nik = (document.getElementById('loginUserNik') || {}).value || '';
        const input = document.getElementById('forgotInput');
        if (input) input.value = nik; // bawa NIK yang sudah diketik di layar login
        this._setBox('forgotErr', '');
        this._setBox('forgotOk', '');
        this.openModal('forgotPasswordModal');
        if (input) input.focus();
    }

    infoResetPetugas() {
        this.showToast(t('modal.forgot.petugas'), 'info');
    }

    _setBox(id, msg) {
        const box = document.getElementById(id);
        if (!box) return;
        box.textContent = msg || '';
        box.classList.toggle('hidden', !msg);
    }

    async handleForgotSubmit(e) {
        e.preventDefault();
        const identifier = (document.getElementById('forgotInput')?.value || '').trim();
        this._setBox('forgotErr', '');
        this._setBox('forgotOk', '');
        if (!identifier) { this._setBox('forgotErr', t('modal.forgot.errEmpty')); return; }

        const btn = e.target.querySelector('button[type="submit"]');
        if (btn) { btn.disabled = true; btn.classList.add('is-loading'); }
        try {
            const res = await Captcha.pakai('captchaForgot', captchaToken => window.api.forgotPassword(identifier, captchaToken));
            this._setBox('forgotOk', res.message);
        } catch (err) {
            this._setBox('forgotErr', err.message || t('modal.login.errFail'));
        } finally {
            if (btn) { btn.disabled = false; btn.classList.remove('is-loading'); }
        }
    }

    // ---- Tautan dari email: #reset-password?token=... ----
    // Token langsung dihapus dari alamat browser (tidak tertinggal di riwayat / tidak ikut terbagikan).
    openResetFromHash() {
        const raw = window.location.hash.replace('#', '');
        if (!raw.startsWith('reset-password')) return false;
        const token = new URLSearchParams(raw.split('?')[1] || '').get('token') || '';
        try { history.replaceState(null, '', window.location.pathname + window.location.search); } catch (_) { window.location.hash = ''; }
        this._resetToken = token;
        this._setBox('resetErr', '');
        const f = document.getElementById('formReset');
        if (f) f.reset();
        this.openModal('resetPasswordModal');
        return true;
    }

    async handleResetSubmit(e) {
        e.preventDefault();
        const p1 = document.getElementById('resetPass')?.value || '';
        const p2 = document.getElementById('resetPass2')?.value || '';
        this._setBox('resetErr', '');
        if (p1.length < 8) { this._setBox('resetErr', t('modal.reset.errLen')); return; }
        if (p1 !== p2) { this._setBox('resetErr', t('modal.reset.errMatch')); return; }

        const btn = e.target.querySelector('button[type="submit"]');
        if (btn) { btn.disabled = true; btn.classList.add('is-loading'); }
        try {
            await window.api.resetPassword(this._resetToken || '', p1);
            this._resetToken = '';
            document.getElementById('formReset')?.reset();
            this.closeModal('resetPasswordModal');
            this.showSuccess(t('ok.reset.title'), t('ok.reset.line'));
            const nik = document.getElementById('loginUserPass');
            if (nik) nik.focus();
        } catch (err) {
            this._setBox('resetErr', err.message || t('modal.login.errFail'));
        } finally {
            if (btn) { btn.disabled = false; btn.classList.remove('is-loading'); }
        }
    }

    openModal(modalId) {
        const modal = document.getElementById(modalId);
        if (modal) modal.classList.add('active');
        // pemeriksaan captcha dimulai begitu jendela dibuka, jadi biasanya sudah selesai saat tombol ditekan
        if (modalId === 'registerModal') this.pasangCaptcha('captchaRegister', msg => this._setBox('regErr', msg));
        if (modalId === 'forgotPasswordModal') this.pasangCaptcha('captchaForgot', msg => this._setBox('forgotErr', msg));
    }

    pasangCaptcha(idKotak, tampilkanGalat) {
        Captcha.pasang(idKotak).catch(err => tampilkanGalat(err.message));
    }

    closeModal(modalId) {
        const modal = document.getElementById(modalId);
        if (!modal) return;
        modal.classList.remove('active');
        // pesan kesalahan lama tidak boleh muncul lagi saat jendela dibuka berikutnya
        if (window.Validasi) Validasi.hapusSemua(modal);
        if (window.Kekuatan) setTimeout(() => Kekuatan.segarkanSemua(), 0);
        modal.querySelectorAll('.auth-error, .auth-ok').forEach(b => b.classList.add('hidden'));
    }

    // ---- PESAN: satu gaya kartu di tengah atas, hilang sendiri atau ditutup dengan × ----
    // Teks selalu lewat textContent (bukan HTML); tag, entitas, emoji, dan tanda seru dibersihkan.
    showToast(message, type = 'info', detail = '') {
        const bersih = (v) => new DOMParser().parseFromString(String(v || ''), 'text/html').body.textContent
            .replace(/[\u{1F000}-\u{1FFFF}\u2600-\u27BF\uFE0F]/gu, '')
            .replace(/!+/g, '').replace(/\s+/g, ' ').trim();
        this._kartu(['success', 'info', 'warning', 'error'].includes(type) ? type : 'info', bersih(message), bersih(detail));
    }

    showSuccess(title, detail = '') {
        this._kartu('success', String(title || ''), String(detail || ''));
    }

    _kartu(type, title, detail) {
        if (!title) return;
        let host = document.getElementById('successHost');
        if (!host) {
            host = document.createElement('div');
            host.id = 'successHost';
            host.className = 'ok-host';
            host.setAttribute('role', 'status');
            host.setAttribute('aria-live', 'polite');
            document.body.appendChild(host);
        }
        const buang = (c) => {
            clearTimeout(c._hide);
            c.classList.add('ok-out');
            c._hide = setTimeout(() => c.remove(), 250);
        };
        const lama = type === 'error' || type === 'warning' ? 5000 : 3000;
        const kunci = [type, title, detail].join('|');
        // pesan yang sama yang masih tampil tidak ditumpuk; cukup diperpanjang waktunya
        const kembar = Array.from(host.children).find(c => c.dataset.key === kunci);
        if (kembar) {
            clearTimeout(kembar._hide);
            kembar.classList.remove('ok-out');
            kembar._hide = setTimeout(() => buang(kembar), lama);
            return;
        }

        const ikon = {
            success: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
            info: '<path d="M12 11v7M12 6.5v.01"/>',
            warning: '<path d="M12 6v8M12 17.5v.01"/>',
            error: '<path d="M7 7l10 10M17 7L7 17"/>'
        };
        const card = document.createElement('div');
        card.className = 'ok-card is-' + type;
        card.dataset.key = kunci;
        const ico = document.createElement('span');
        ico.className = 'ok-ico';
        ico.setAttribute('aria-hidden', 'true');
        ico.innerHTML = `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">${ikon[type]}</svg>`;
        const txt = document.createElement('span');
        txt.className = 'ok-txt';
        const h = document.createElement('strong');
        h.textContent = title;
        txt.appendChild(h);
        if (detail) {
            const p = document.createElement('span');
            p.textContent = detail;
            txt.appendChild(p);
        }
        const tutup = document.createElement('button');
        tutup.type = 'button';
        tutup.className = 'ok-tutup';
        tutup.setAttribute('aria-label', t('pesan.tutup'));
        tutup.textContent = '×';
        tutup.addEventListener('click', () => buang(card));
        card.append(ico, txt, tutup);
        host.appendChild(card);
        while (host.children.length > 3) { clearTimeout(host.firstElementChild._hide); host.firstElementChild.remove(); }
        card._hide = setTimeout(() => buang(card), lama);
    }

    muatUlang() {
        window.location.reload();
    }

    // ---- Deteksi salah alamat: web dibuka tanpa server aplikasi (mis. Live Server / klik ganda index.html) ----
    async checkServer() {
        const banner = document.getElementById('serverBanner');
        if (!banner) return;
        const base = ((window.ESURAT_API_BASE || '').replace(/\/+$/, '')) + '/api/health';
        let state = 'ok';
        try {
            const res = await fetch(base, { cache: 'no-store' });
            let data = null;
            try { data = await res.json(); } catch (_) { /* bukan JSON */ }
            if (!res.ok || !data || data.status !== 'OK') state = 'wrong';
        } catch (_) {
            state = location.protocol === 'file:' ? 'wrong' : 'down';
        }

        if (state === 'ok') {
            banner.classList.add('hidden');
            document.body.classList.remove('has-server-banner');
            return;
        }
        const local = location.protocol === 'file:' || ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
        // Salah alamat di komputer sendiri: pindah otomatis jika server aplikasi hidup.
        // Syarat port != 5000 mencegah muat ulang berulang saat sudah berada di server aplikasi.
        if (state === 'wrong' && local && location.port !== '5000') {
            try {
                // 'no-cors': cukup tahu server menjawab, isinya tidak dibaca
                await fetch('http://localhost:5000/api/health', { mode: 'no-cors', cache: 'no-store' });
                location.replace('http://localhost:5000/' + location.search + location.hash);
                return;
            } catch (_) { /* server belum dijalankan: tampilkan peringatan */ }
        }
        const title = document.getElementById('serverBannerTitle');
        const desc = document.getElementById('serverBannerDesc');
        const link = document.getElementById('serverBannerLink');
        title.textContent = t(state === 'wrong' ? 'server.wrong.title' : 'server.down.title');
        desc.textContent = t(state === 'wrong' ? 'server.wrong.desc' : 'server.down.desc');
        const showLink = state === 'wrong' && local;
        link.classList.toggle('hidden', !showLink);
        if (showLink) {
            link.href = 'http://localhost:5000';
            link.textContent = t('server.wrong.btn') + ' (localhost:5000)';
        }
        banner.classList.remove('hidden');
        document.body.classList.add('has-server-banner');
        document.body.style.setProperty('--banner-h', banner.offsetHeight + 'px');
    }

    // ---- LOGOUT: minta persetujuan dulu, baru keluar ----
    mintaLogout(semua = false) {
        if (this._keluarSemuaBerjalan) return;
        this._logoutSemua = semua === true;
        // satu jendela konfirmasi untuk dua jenis keluar; data-i18n ikut diganti agar tetap benar saat ganti bahasa
        const awalan = this._logoutSemua ? 'konfirm.semua.' : 'konfirm.logout.';
        [['logoutTitle', 'title'], ['logoutDesc', 'desc'], ['logoutYa', 'ya']].forEach(([id, bagian]) => {
            const el = document.getElementById(id);
            if (!el) return;
            el.setAttribute('data-i18n', awalan + bagian);
            el.textContent = t(awalan + bagian);
        });
        this.closeProfileDropdown();
        this.closeMobileSidebar();
        this.openModal('logoutModal');
        const batal = document.getElementById('logoutBatal');
        if (batal) batal.focus({ preventScroll: true });
    }

    bindLogoutConfirm() {
        const modal = document.getElementById('logoutModal');
        if (!modal) return;
        modal.addEventListener('click', (e) => { if (e.target === modal) this.closeModal('logoutModal'); });
        document.addEventListener('keydown', (e) => { if (e.key === 'Escape') this.closeModal('logoutModal'); });
    }

    konfirmasiLogout() {
        return this._logoutSemua ? this.logoutSemuaPerangkat() : this.handleLogout();
    }

    // Cabut semua sesi di server; baru keluar dari perangkat ini bila server berhasil mencatatnya
    async logoutSemuaPerangkat() {
        if (this._keluarSemuaBerjalan) return;
        const tombol = document.getElementById('logoutYa');
        this._keluarSemuaBerjalan = true; // permintaan lain yang ditolak selama proses ini bukan "sesi berakhir"
        if (tombol) tombol.disabled = true;
        let gagal = null;
        try {
            await window.api.logoutAll();
        } catch (err) {
            gagal = err;
        }
        this._keluarSemuaBerjalan = false;
        if (tombol) tombol.disabled = false;

        if (!gagal) return this.handleLogout('ok.semua.title', 'ok.semua.line');
        this.closeModal('logoutModal');
        if (gagal.status === 401) return this.handleSessionExpired(); // sesi ini memang sudah tidak berlaku
        this.showToast(t('semua.gagal'), 'error', gagal.message);
    }

    handleLogout(judul = 'ok.logout.title', baris = 'ok.logout.line') {
        this.closeModal('logoutModal');
        // Hapus token + seluruh data sesi di browser
        store.clearSessionData();
        this.currentRole = 'citizen';
        this.updateRoleUI();
        const wrapView = document.getElementById('userRequestsList');
        if (wrapView) wrapView.innerHTML = '';

        // Close any open mobile sidebar
        this.closeMobileSidebar();

        // Force require login screen immediately!
        this.requireLogin();

        this.showToast(t(judul), 'info', t(baris));
    }

    // ---- SEARCH: Global search handler from topbar ----
    handleGlobalSearch(value) {
        if (!value || value.trim().length < 2) return;
        const q = value.trim().toLowerCase();
        const letterMatches = (store.letterTypes || []).filter(l =>
            (l.title || '').toLowerCase().includes(q) ||
            (l.description || '').toLowerCase().includes(q)
        );
        if (letterMatches.length > 0) {
            // navigate to katalog and filter
            this.navigateTo('katalog');
            if (window.catalogComponent) {
                window.catalogComponent.filterByQuery(q);
            }
        }
    }

    // ---- SETTINGS: Switch between 4 tabs ----

    switchSettingsTab(tab) {
        const tabs = ['profil', 'keamanan', 'notifikasi', 'preferensi'];

        // Update menu buttons
        tabs.forEach(t => {
            const btn = document.getElementById(`settingsTab${t.charAt(0).toUpperCase() + t.slice(1)}`);
            if (btn) btn.classList.remove('active');
        });
        const activeBtn = document.getElementById(`settingsTab${tab.charAt(0).toUpperCase() + tab.slice(1)}`);
        if (activeBtn) activeBtn.classList.add('active');

        // Show/hide panels
        tabs.forEach(t => {
            const panel = document.getElementById(`settingsPanel-${t}`);
            if (panel) panel.classList.add('hidden');
        });
        const activePanel = document.getElementById(`settingsPanel-${tab}`);
        if (activePanel) activePanel.classList.remove('hidden');
    }

    // ---- USER DATA SYNCHRONIZATION ----
    syncUserToFormInputs() {
        const u = store.currentUser;
        if (!u) return;

        // Settings form inputs
        const setNama = document.getElementById('settingsNama');
        const setNik = document.getElementById('settingsNik');
        const setEmail = document.getElementById('settingsEmail');
        const setNoHp = document.getElementById('settingsNoHp');
        const setAlamat = document.getElementById('settingsAlamat');
        const setRt = document.getElementById('settingsRt');
        const setRw = document.getElementById('settingsRw');
        const setDisplayName = document.getElementById('settingsDisplayName');
        const setDisplayNik = document.getElementById('settingsDisplayNik');

        if (setNama) setNama.value = u.nama || '';
        if (setNik) setNik.value = u.nik || '';
        if (setEmail) setEmail.value = u.email || '';
        if (setNoHp) setNoHp.value = u.noHp || '';
        if (setAlamat) setAlamat.value = u.alamat || '';
        const setField = (id, v) => { const el = document.getElementById(id); if (el) el.value = v || ''; };
        setField('settingsTempatLahir', u.tempatLahir);
        setField('settingsTanggalLahir', u.tanggalLahir ? String(u.tanggalLahir).slice(0, 10) : '');
        setField('settingsJenisKelamin', u.jenisKelamin);
        setField('settingsAgama', u.agama);
        setField('settingsPekerjaan', u.pekerjaan);
        if (setRt) setRt.value = u.rt || '';
        if (setRw) setRw.value = u.rw || '';
        if (setDisplayName) setDisplayName.innerText = (u.nama || '').toUpperCase();
        if (setDisplayNik) setDisplayNik.innerText = `NIK ${u.nik || ''}`;

        // Login form inputs
    }

    // ---- SETTINGS: Switch Tab ----
    switchSettingsTab(tabName) {
        const tabs = ['profil', 'keamanan', 'notifikasi', 'preferensi'];
        tabs.forEach(tab => {
            const btn = document.getElementById(`settingsTab${tab.charAt(0).toUpperCase() + tab.slice(1)}`);
            const panel = document.getElementById(`settingsPanel-${tab}`);
            if (btn) btn.classList.toggle('active', tab === tabName);
            if (panel) panel.classList.toggle('hidden', tab !== tabName);
        });
    }

    // ---- SETTINGS: Save Profile ----
    async handleSaveProfile(e) {
        e.preventDefault();
        const fields = {
            nama: document.getElementById('settingsNama')?.value.trim() || '',
            email: document.getElementById('settingsEmail')?.value.trim() || '',
            noHp: document.getElementById('settingsNoHp')?.value.trim() || '',
            alamat: document.getElementById('settingsAlamat')?.value.trim() || '',
            rt: document.getElementById('settingsRt')?.value.trim() || '',
            rw: document.getElementById('settingsRw')?.value.trim() || '',
            tempatLahir: document.getElementById('settingsTempatLahir')?.value.trim() || '',
            tanggalLahir: document.getElementById('settingsTanggalLahir')?.value || '',
            jenisKelamin: document.getElementById('settingsJenisKelamin')?.value || '',
            agama: document.getElementById('settingsAgama')?.value || '',
            pekerjaan: document.getElementById('settingsPekerjaan')?.value.trim() || ''
        };
        // NIK/NIP tidak dapat diubah dari sini (server mengabaikannya).
        const btn = e.target.querySelector('button[type="submit"]');
        if (btn) { btn.disabled = true; btn.classList.add('is-loading'); }
        try {
            const res = await window.api.updateProfile(fields);
            if (res.otpRequired) this.showEmailOtp(fields, res);
            else this.finishSaveProfile(res.user);
        } catch (err) {
            this.showToast(esc(err.message || 'Gagal menyimpan profil.'), 'error');
        } finally {
            if (btn) { btn.disabled = false; btn.classList.remove('is-loading'); }
        }
    }

    finishSaveProfile(user) {
        if (user.role === 'admin') {
            store.saveAdminUser({ nama: user.nama, email: user.email || '', noHp: user.noHp || '', alamat: user.alamat || '', foto: user.foto || '' });
        } else {
            store.saveCurrentUser(user);
        }
        this.syncUserToFormInputs();
        this.updateRoleUI();
        this.showSuccess(t('ok.profil.title'));
    }

    // ---- SETTINGS: kode OTP saat mengganti email ----
    showEmailOtp(fields, res) {
        this._profilPending = fields;
        const mail = document.getElementById('emailOtpAlamat');
        if (mail) mail.textContent = fields.email.toLowerCase();
        const input = document.getElementById('emailOtp');
        if (input) input.value = '';
        this._setBox('emailOtpErr', '');
        this._setBox('emailOtpOk', res.message);
        this.openModal('emailOtpModal');
        this._startOtpCountdown('emailOtpResend', res.retryAfter);
        if (input) input.focus();
    }

    batalEmailOtp() {
        this._profilPending = null;
        this._stopOtpCountdown('emailOtpResend');
        this.closeModal('emailOtpModal');
    }

    async handleEmailOtpSubmit(e) {
        e.preventDefault();
        const pending = this._profilPending;
        if (!pending) return this.batalEmailOtp();
        const input = document.getElementById('emailOtp');
        const otp = (input?.value || '').replace(/\D/g, '');
        this._setBox('emailOtpErr', '');
        this._setBox('emailOtpOk', '');
        if (otp.length !== 6) { this._setBox('emailOtpErr', t('modal.otp.errFormat')); return; }

        const btn = e.target.querySelector('button[type="submit"]');
        if (btn) { btn.disabled = true; btn.classList.add('is-loading'); }
        try {
            const res = await window.api.updateProfile({ ...pending, otp });
            this.batalEmailOtp();
            this.finishSaveProfile(res.user);
        } catch (err) {
            this._setBox('emailOtpErr', err.message || t('modal.login.errFail'));
            if (input) { input.value = ''; input.focus(); }
        } finally {
            if (btn) { btn.disabled = false; btn.classList.remove('is-loading'); }
        }
    }

    async resendEmailOtp() {
        const pending = this._profilPending;
        if (!pending) return this.batalEmailOtp();
        const btn = document.getElementById('emailOtpResend');
        if (btn) btn.disabled = true;
        this._setBox('emailOtpErr', '');
        this._setBox('emailOtpOk', '');
        try {
            const res = await window.api.updateProfile(pending);
            this._setBox('emailOtpOk', res.message);
            this._startOtpCountdown('emailOtpResend', res.retryAfter);
        } catch (err) {
            this._setBox('emailOtpErr', err.message || t('modal.login.errFail'));
            if (btn) btn.disabled = false;
        }
    }

    // ---- SETTINGS: Foto profil ----
    pilihFoto() {
        const input = document.getElementById('fotoInput');
        if (input) input.click();
    }

    // Potong persegi dari tengah, perkecil ke 256 px, simpan sebagai JPEG kecil (latar putih untuk PNG transparan)
    async _siapkanFoto(file) {
        let bmp;
        try {
            bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
        } catch (_) {
            bmp = await new Promise((resolve, reject) => {
                const url = URL.createObjectURL(file);
                const img = new Image();
                img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
                img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('read')); };
                img.src = url;
            });
        }
        const w = bmp.width || bmp.naturalWidth, h = bmp.height || bmp.naturalHeight;
        if (!w || !h) throw new Error('read');
        const side = Math.min(w, h), SIZE = 256;
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = SIZE;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, SIZE, SIZE);
        ctx.drawImage(bmp, (w - side) / 2, (h - side) / 2, side, side, 0, 0, SIZE, SIZE);
        if (bmp.close) bmp.close();
        let q = 0.88, out = canvas.toDataURL('image/jpeg', q);
        while (out.length > 120 * 1024 && q > 0.4) { q -= 0.1; out = canvas.toDataURL('image/jpeg', q); }
        return out;
    }

    _simpanUserBaru(user) {
        if (user.role === 'admin') {
            store.saveAdminUser({ foto: user.foto || '' });
        } else {
            store.saveCurrentUser({ foto: user.foto || '' });
        }
        this.updateRoleUI();
        this._tampilkanTombolFoto();
    }

    _tampilkanTombolFoto() {
        const u = this.currentRole === 'admin' ? store.adminUser : store.currentUser;
        const del = document.getElementById('fotoHapusBtn');
        if (del) del.classList.toggle('hidden', !(u && u.foto));
    }

    async fotoDipilih(input) {
        const file = input && input.files && input.files[0];
        if (input) input.value = ''; // supaya memilih berkas yang sama lagi tetap memicu perubahan
        if (!file) return;
        if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return this.showToast(esc(t('foto.err.type')), 'warning');
        if (file.size > 8 * 1024 * 1024) return this.showToast(esc(t('foto.err.size')), 'warning');

        const btn = document.getElementById('fotoGantiBtn');
        if (btn) { btn.disabled = true; btn.classList.add('is-loading'); }
        try {
            const dataUrl = await this._siapkanFoto(file);
            const user = await window.api.setPhoto(dataUrl);
            this._simpanUserBaru(user);
            this.showSuccess(t('ok.foto.title'));
        } catch (err) {
            this.showToast(esc(err && err.message === 'read' ? t('foto.err.read') : (err && err.message) || t('foto.err.read')), 'error');
        } finally {
            if (btn) { btn.disabled = false; btn.classList.remove('is-loading'); }
        }
    }

    async hapusFoto() {
        try {
            const user = await window.api.removePhoto();
            this._simpanUserBaru(user);
            this.showSuccess(t('ok.foto.del'));
        } catch (err) {
            this.showToast(esc((err && err.message) || t('foto.err.read')), 'error');
        }
    }

    // ---- SETTINGS: Change Password ----
    async handleChangePassword(e) {
        e.preventDefault();
        const form = e.target;
        const oldEl = document.getElementById('settingsOldPassword');
        const newEl = document.getElementById('settingsNewPassword');
        const confEl = document.getElementById('settingsConfirmPassword');
        const oldPass = oldEl?.value || '';
        const newPass = newEl?.value || '';
        const confirmPass = confEl?.value || '';

        Validasi.hapusSemua(form);
        const errs = [];
        if (!oldPass) errs.push([oldEl, 'val.passOld']);
        if (newPass.length < 8) errs.push([newEl, 'val.pass8']);
        else if (newPass !== confirmPass) errs.push([confEl, 'val.passMatch']);
        if (errs.length) {
            errs.forEach(([el, key]) => Validasi.tampil(el, t(key)));
            Validasi.fokus(errs[0][0]);
            return;
        }

        try {
            await window.api.changePassword(oldPass, newPass);
            document.getElementById('settingsOldPassword').value = '';
            document.getElementById('settingsNewPassword').value = '';
            document.getElementById('settingsConfirmPassword').value = '';
            this.showSuccess(t('ok.pass.title'));
        } catch (err) {
            // "password lama salah" tampil di bawah kolomnya; kesalahan lain lewat pesan singkat
            if (err.status === 401) { Validasi.tampil(oldEl, err.message); Validasi.fokus(oldEl); }
            else this.showToast(esc(err.message || 'Gagal mengubah password.'), 'error');
        }
    }

    // ---- THEME: Toggle light / dark mode ----
    toggleTheme() {
        const current = store.theme || 'light';
        const next = current === 'dark' ? 'light' : 'dark';
        this.applyTheme(next, true);
    }

    // ---- THEME: Apply data-theme to <html> ----
    applyTheme(mode, showNotification = true) {
        const theme = mode === 'dark' ? 'dark' : 'light';
        if (theme === 'dark') {
            document.documentElement.setAttribute('data-theme', 'dark');
        } else {
            document.documentElement.removeAttribute('data-theme');
        }
        store.setTheme(theme);

        // Update quick theme toggle icon in topbar and mobile
        const themeIcon = document.getElementById('quickThemeIcon');
        const mobileThemeIcon = document.getElementById('mobileHeaderThemeIcon');
        const dropdownThemeIcon = document.getElementById('dropdownThemeIcon');
        const dropdownThemeLabel = document.getElementById('dropdownThemeLabel');

        const iconClass = theme === 'dark' ? 'fa-solid fa-sun' : 'fa-solid fa-moon';
        if (themeIcon) themeIcon.className = iconClass;
        if (mobileThemeIcon) mobileThemeIcon.className = iconClass;
        if (dropdownThemeIcon) dropdownThemeIcon.className = iconClass;
        if (dropdownThemeLabel) dropdownThemeLabel.innerText = theme === 'dark' ? 'Terang' : 'Gelap';

        // Update settings mode buttons
        const modeTerang = document.getElementById('modeTerang');
        const modeGelap = document.getElementById('modeGelap');
        if (modeTerang && modeGelap) {
            if (theme === 'dark') {
                modeTerang.style.background = 'var(--gray-100)';
                modeTerang.style.borderColor = 'var(--gray-200)';
                modeTerang.style.color = 'var(--gray-600)';
                modeGelap.style.background = 'rgba(6,182,212,0.15)';
                modeGelap.style.borderColor = 'var(--cyan-500)';
                modeGelap.style.color = 'var(--cyan-400)';
            } else {
                modeTerang.style.background = 'var(--white)';
                modeTerang.style.borderColor = 'var(--cyan-400)';
                modeTerang.style.color = 'var(--cyan-700)';
                modeGelap.style.background = 'var(--gray-100)';
                modeGelap.style.borderColor = 'var(--gray-200)';
                modeGelap.style.color = 'var(--gray-600)';
            }
        }

        if (showNotification) {
            this.showToast(t(theme === 'dark' ? 'toast.theme.dark' : 'toast.theme.light'), 'info');
        }
    }

    // ---- THEME: Legacy wrapper for HTML onclick buttons ----
    setDisplayMode(mode) {
        this.applyTheme(mode, true);
    }

    // ---- LANGUAGE: Replace all data-i18n element text ----
    applyLanguage(lang, showNotification = true) {
        const targetLang = (lang === 'en') ? 'en' : 'id';
        store.setLanguage(targetLang);

        // Translate text content
        document.querySelectorAll('[data-i18n]').forEach(el => {
            const key = el.getAttribute('data-i18n');
            el.textContent = t(key);
        });

        // Translate placeholder attributes
        document.querySelectorAll('[data-i18n-placeholder]').forEach(el => {
            el.placeholder = t(el.getAttribute('data-i18n-placeholder'));
        });

        // Translate title attributes
        document.querySelectorAll('[data-i18n-title]').forEach(el => {
            el.title = t(el.getAttribute('data-i18n-title'));
        });

        // Katalog memakai teks dari t(), jadi digambar ulang saat bahasa berubah
        if (window.catalogComponent) window.catalogComponent.render();
        if (window.notifComponent) window.notifComponent.refresh();

        // Sync topbar language toggle buttons
        const idBtn = document.getElementById('langIdBtn');
        const enBtn = document.getElementById('langEnBtn');
        if (idBtn && enBtn) {
            if (targetLang === 'en') {
                idBtn.classList.remove('active');
                enBtn.classList.add('active');
            } else {
                idBtn.classList.add('active');
                enBtn.classList.remove('active');
            }
        }

        // Sync the settings language selector
        const langSelect = document.getElementById('settingsBahasa');
        if (langSelect) langSelect.value = targetLang;

        // Update html lang for accessibility
        document.documentElement.lang = targetLang;

        // Tombol ID/EN di layar login mengikuti bahasa aktif
        document.querySelectorAll('.auth-lang-btn').forEach(b => b.classList.toggle('active', b.dataset.lang === targetLang));
        if (window.Kekuatan) Kekuatan.segarkanSemua();

        // Re-render any active components that have dynamic text
        if (window.trackingComponent && this.currentView === 'surat-saya') {
            window.trackingComponent.renderUserRequests();
        }
        if (window.adminComponent && this.currentView === 'admin-verifikasi') {
            window.adminComponent.renderAdminTable();
        }
        if (window.catalogComponent && this.currentView === 'katalog') {
            window.catalogComponent.renderCatalog();
        }

        if (showNotification) {
            this.showSuccess(t('ok.lang.title'), t(targetLang === 'en' ? 'ok.lang.en' : 'ok.lang.id'));
        }
    }

    // ---- PREFERENCES: Save language & display mode + show toast ----
    savePreferences() {
        const langSelect = document.getElementById('settingsBahasa');
        if (langSelect) {
            this.applyLanguage(langSelect.value, false);
        }
        this.showSuccess(t('ok.pref.title'));
    }
}

// Instantiate App globally
let app;
document.addEventListener('DOMContentLoaded', () => {
    app = new App();
    window.app = app;
});
