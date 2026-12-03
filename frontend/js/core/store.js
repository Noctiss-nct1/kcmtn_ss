/**
 * E-SURAT KECAMATAN - STORE & DATA PERSISTENCE
 * Handles state management, pre-loaded mock applications, letter types, and localStorage syncing.
 */

const STORAGE_KEY_APPLICATIONS = 'esurat_applications_v1';
const STORAGE_KEY_ROLE = 'esurat_current_role_v1';
const STORAGE_KEY_USER_DATA = 'esurat_user_data_v1';
const STORAGE_KEY_REGISTERED_USERS = 'esurat_registered_users_v1';
const STORAGE_KEY_IS_LOGGED_IN = 'esurat_is_logged_in_v1';
const STORAGE_KEY_THEME = 'esurat_theme_v1';
const STORAGE_KEY_LANG = 'esurat_lang_v1';
const STORAGE_KEY_TOKEN = 'esurat_token_v1';

const DEFAULT_LETTER_TYPES = [
    {
        id: 'pengantar_skck',
        title: 'Legalisasi Pengantar SKCK',
        category: 'Pelayanan Umum',
        icon: 'fa-file-shield',
        badgeColor: 'blue',
        description: 'Standar Pelayanan Publik untuk Legalisasi Pengantar SKCK.',
        estTime: '1 Hari Kerja',
        requirements: ['Scan/Foto SKCK dari Kelurahan', 'Scan/Foto KTP', 'File Digital Pas Foto'],
        fields: [
            { name: 'tujuanPengantar', label: 'Tujuan', type: 'select', options: ['Permohonan SKCK Polres/Polsek', 'Persyaratan Melamar Pekerjaan', 'Persyaratan Lainnya'], required: true },
            { name: 'keteranganTambahan', label: 'Keterangan Tambahan', type: 'textarea', placeholder: 'Tuliskan rincian keperluan tambahan jika ada', required: false }
        ]
    },
    {
        id: 'rekomendasi_nelayan',
        title: 'Rekomendasi Nelayan, Petani dan Ternak',
        category: 'Ekonomi & Usaha',
        icon: 'fa-wheat-awn',
        badgeColor: 'green',
        description: 'Pelayanan Rekomendasi Nelayan, Petani dan Ternak.',
        estTime: '1 - 2 Hari Kerja',
        requirements: ['Scan Rekomendasi dari Kelurahan', 'File Permohonan Kelompok', 'Scan RAB', 'File Susunan Pengurus', 'Scan Berita Acara (BA) Pembentukan', 'Scan KTP Ketua, Sekretaris, Bendahara', 'File Sketsa Lahan'],
        fields: [
            { name: 'namaKelompok', label: 'Nama Kelompok', type: 'text', placeholder: 'Contoh: Kelompok Tani Makmur', required: true },
            { name: 'tujuanRekomendasi', label: 'Tujuan Rekomendasi', type: 'textarea', placeholder: 'Tuliskan tujuan', required: true }
        ]
    },
    {
        id: 'rekomendasi_bansos',
        title: 'Rekomendasi Bansos dan Hibah',
        category: 'Bantuan Sosial',
        icon: 'fa-hand-holding-dollar',
        badgeColor: 'amber',
        description: 'Pelayanan Rekomendasi Bantuan Sosial dan Hibah.',
        estTime: '1 - 3 Hari Kerja',
        requirements: ['Scan Permohonan Ke Bupati', 'Scan Susunan Pengurus (Tertanda tangan)', 'File RAB', 'Scan Keterangan Domisili', 'Scan Akte Notaris/Pendirian', 'Scan/Foto NPWP', 'Scan/Foto KTP Pengurus', 'Scan Keterangan Lahan', 'File Denah Lokasi', 'Foto Plang Sekretariat', 'Scan Buku Rekening Bank'],
        fields: [
            { name: 'namaLembaga', label: 'Nama Yayasan / Lembaga', type: 'text', placeholder: 'Nama yayasan', required: true },
            { name: 'tujuanRekomendasi', label: 'Tujuan Rekomendasi', type: 'textarea', placeholder: 'Tuliskan tujuan', required: true }
        ]
    },
    {
        id: 'rekomendasi_bantuan',
        title: 'Rekomendasi Permohonan Bantuan',
        category: 'Bantuan Sosial',
        icon: 'fa-gift',
        badgeColor: 'amber',
        description: 'Pelayanan Rekomendasi Permohonan Bantuan umum.',
        estTime: '1 - 2 Hari Kerja',
        requirements: ['Scan Rekomendasi dari Kelurahan', 'Scan Permohonan kepada Camat', 'File/Scan Proposal'],
        fields: [
            { name: 'namaPemohon', label: 'Nama Pemohon / Organisasi', type: 'text', placeholder: 'Nama pemohon', required: true },
            { name: 'tujuanBantuan', label: 'Tujuan Permohonan Bantuan', type: 'textarea', placeholder: 'Rincian bantuan', required: true }
        ]
    },
    {
        id: 'pembuatan_kk',
        title: 'Pembuatan Kartu Keluarga (KK)',
        category: 'Kependudukan',
        icon: 'fa-users',
        badgeColor: 'purple',
        description: 'Pelayanan Pembuatan / Perubahan Kartu Keluarga.',
        estTime: '1 - 2 Hari Kerja',
        requirements: ['Scan Pengantar RT', 'Scan Pengantar Formulir F-1.01 (Kelurahan)', 'Scan Kartu Keluarga (KK) Lama', 'Scan Akta Kelahiran', 'Scan Buku Nikah', 'Scan Keterangan Lahir (Bila anak baru lahir)'],
        fields: [
            { name: 'jenisPermohonan', label: 'Jenis Permohonan', type: 'select', options: ['Pembuatan KK Baru', 'Penambahan Anggota (Anak Baru Lahir)', 'Pengurangan Anggota', 'Perubahan Data'], required: true },
            { name: 'keteranganTambahan', label: 'Keterangan Tambahan', type: 'textarea', required: false }
        ]
    },
    {
        id: 'keterangan_kematian',
        title: 'Legalisasi Surat Kematian',
        category: 'Kependudukan',
        icon: 'fa-heart-crack',
        badgeColor: 'slate',
        description: 'Pelayanan Legalisasi Surat Keterangan Kematian.',
        estTime: '1 Hari Kerja',
        requirements: ['Scan Surat Keterangan Kematian dari Kelurahan'],
        fields: [
            { name: 'namaAlmarhum', label: 'Nama Almarhum/Almarhumah', type: 'text', required: true },
            { name: 'nikAlmarhum', label: 'NIK Almarhum/Almarhumah', type: 'text', required: true },
            { name: 'tanggalKematian', label: 'Tanggal Meninggal', type: 'date', required: true }
        ]
    },
    {
        id: 'cetak_kia',
        title: 'Cetak Kartu Identitas Anak (KIA)',
        category: 'Kependudukan',
        icon: 'fa-child',
        badgeColor: 'rose',
        description: 'Pelayanan Cetak Kartu Identitas Anak (KIA).',
        estTime: '1 - 2 Hari Kerja',
        requirements: ['Scan Kutipan Akta Kelahiran', 'Scan Kartu Keluarga (KK)', 'File Digital Pas Foto (Khusus usia 5-17 tahun)'],
        fields: [
            { name: 'namaAnak', label: 'Nama Anak', type: 'text', required: true },
            { name: 'usiaAnak', label: 'Usia Anak', type: 'select', options: ['0 - 5 Tahun (Tanpa Foto)', '5 - 17 Tahun (Pakai Foto)'], required: true }
        ]
    },
    {
        id: 'ahli_waris',
        title: 'Legalisasi Keterangan Ahli Waris',
        category: 'Administrasi',
        icon: 'fa-people-arrows',
        badgeColor: 'teal',
        description: 'Pelayanan Legalisasi Surat Keterangan Ahli Waris.',
        estTime: '1 - 2 Hari Kerja',
        requirements: ['Scan Keterangan Ahli Waris (Kelurahan)', 'Scan Akte Kematian', 'Scan KTP Almarhum', 'Scan KK Almarhum', 'Scan KTP Ahli Waris', 'Scan KK Ahli Waris', 'Scan Surat Kuasa Waris'],
        fields: [
            { name: 'namaAlmarhum', label: 'Nama Almarhum/Almarhumah', type: 'text', required: true },
            { name: 'namaAhliWaris', label: 'Nama Perwakilan Ahli Waris', type: 'text', required: true }
        ]
    },
    {
        id: 'aktivasi_ikd',
        title: 'Aktivasi IKD',
        category: 'Kependudukan',
        icon: 'fa-mobile-screen-button',
        badgeColor: 'indigo',
        description: 'Pelayanan Aktivasi Identitas Kependudukan Digital (IKD).',
        estTime: '1 Hari Kerja',
        requirements: ['Scan Kartu Keluarga (KK)', 'Scan E-KTP'],
        fields: [
            { name: 'email', label: 'Email Aktif', type: 'text', required: true },
            { name: 'hp', label: 'No. HP Aktif', type: 'text', required: true }
        ]
    },
    {
        id: 'dispensasi_nikah',
        title: 'Dispensasi Nikah',
        category: 'Administrasi',
        icon: 'fa-ring',
        badgeColor: 'pink',
        description: 'Pelayanan Dispensasi Nikah.',
        estTime: '1 Hari Kerja',
        requirements: ['Scan Surat Pengantar Nikah (Kelurahan)', 'Scan Dispensasi Nikah (KUA)'],
        fields: [
            { name: 'namaCalon', label: 'Nama Calon Suami / Istri', type: 'text', required: true },
            { name: 'tanggalRencana', label: 'Tanggal Rencana Pernikahan', type: 'date', required: true }
        ]
    },
    {
        id: 'keterangan_pindah',
        title: 'Surat Keterangan Pindah',
        category: 'Kependudukan',
        icon: 'fa-truck-fast',
        badgeColor: 'orange',
        description: 'Pelayanan Surat Keterangan Pindah.',
        estTime: '1 - 2 Hari Kerja',
        requirements: ['Scan Surat Pengantar Pindah (Kelurahan)', 'Scan Formulir F-1.01', 'Scan KTP', 'Scan Kartu Keluarga (KK)'],
        fields: [
            { name: 'alamatTujuan', label: 'Alamat Tujuan Pindah Lengkap', type: 'textarea', required: true },
            { name: 'alasanPindah', label: 'Alasan Pindah', type: 'text', required: true }
        ]
    },
    {
        id: 'pengantar_kerja',
        title: 'Penerbitan AK. 1 (Kartu Kuning)',
        category: 'Umum',
        icon: 'fa-briefcase',
        badgeColor: 'yellow',
        description: 'Penerbitan AK. 1 (Kartu Pengantar Kerja / Kartu Kuning).',
        estTime: '1 Hari Kerja',
        requirements: ['Scan Ijazah SD s/d Terakhir', 'Scan KTP', 'File Digital Pas Foto', 'Scan Sertifikat Pelatihan (Jika ada)', 'Scan Surat Pengalaman Kerja (Jika ada)'],
        fields: [
            { name: 'pendidikanTerakhir', label: 'Pendidikan Terakhir', type: 'select', options: ['SD', 'SMP', 'SMA/SMK', 'D3', 'S1', 'S2'], required: true },
            { name: 'keterampilan', label: 'Keterampilan Utama', type: 'text', required: false }
        ]
    },
    {
        id: 'penerbitan_skpt',
        title: 'Penerbitan SKPT',
        category: 'Administrasi',
        icon: 'fa-map-location-dot',
        badgeColor: 'lime',
        description: 'Penerbitan SKPT (Surat Keterangan Penguasaan Tanah).',
        estTime: '3 - 5 Hari Kerja',
        requirements: ['Scan Surat Pengantar Lurah', 'Scan Berkas Pendukung (Surat Tanah Lama / Surat Jual Beli)'],
        fields: [
            { name: 'lokasiTanah', label: 'Lokasi / Alamat Tanah', type: 'textarea', required: true },
            { name: 'luasTanah', label: 'Perkiraan Luas Tanah (m2)', type: 'text', required: true }
        ]
    },
    {
        id: 'sktm',
        title: 'Legalisasi SKTM',
        category: 'Bantuan Sosial',
        icon: 'fa-hand-holding-medical',
        badgeColor: 'red',
        description: 'Legalisasi Surat Keterangan Tidak Mampu (SKTM).',
        estTime: '1 Hari Kerja',
        requirements: ['Scan SKTM dari Kelurahan', 'Scan Kartu Keluarga (KK)', 'Scan KTP'],
        fields: [
            { name: 'tujuanSKTM', label: 'Tujuan SKTM', type: 'text', placeholder: 'Contoh: Keringanan Biaya RS / Beasiswa', required: true }
        ]
    }
];

// Helper global: escape HTML untuk semua data yang berasal dari pengguna sebelum masuk ke innerHTML.
function esc(value) {
    return String(value === null || value === undefined ? '' : value)
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
// Hanya izinkan URL http(s) untuk src/href yang berasal dari data pengguna.
function safeUrl(url) {
    return /^https?:\/\//i.test(String(url || '')) ? String(url) : '';
}

class AppStore {
    constructor() {
        this.letterTypes = DEFAULT_LETTER_TYPES;

        // Bersihkan sisa data lama yang tidak aman (password plaintext & akun demo di browser)
        try { localStorage.removeItem(STORAGE_KEY_REGISTERED_USERS); } catch (_) { }

        // Status login hanya sah jika token masih valid (tidak kadaluarsa)
        const tokenOk = !!this.tokenPayload();
        // Tanpa token sah (sesi tanpa "ingat saya" sudah berakhir / token kedaluwarsa): buang sisa data akun di browser
        if (!tokenOk) {
            [STORAGE_KEY_APPLICATIONS, STORAGE_KEY_ROLE, STORAGE_KEY_USER_DATA, STORAGE_KEY_IS_LOGGED_IN, 'esurat_admin_data']
                .forEach(k => { try { localStorage.removeItem(k); } catch (_) { } });
        }
        this.isLoggedIn = tokenOk && localStorage.getItem(STORAGE_KEY_IS_LOGGED_IN) === 'true';
        const authRole = tokenOk ? this.tokenPayload().role : null;
        // Peran ditentukan oleh akun yang login, bukan oleh localStorage yang bisa diubah siapa pun
        this.currentRole = this.isLoggedIn && authRole === 'admin' ? 'admin' : 'citizen';

        const blankUser = { nik: '', nama: '', email: '', noHp: '', tempatLahir: '', tanggalLahir: '', jenisKelamin: '', agama: '', pekerjaan: '', alamat: '', rt: '', rw: '' };
        const savedUser = this.isLoggedIn ? this.loadCurrentUser() : null;
        this.currentUser = savedUser ? { ...blankUser, ...savedUser } : blankUser;
        delete this.currentUser.password;
        const savedAdmin = this.isLoggedIn ? this.loadAdminUser() : null;
        this.adminUser = savedAdmin || { nama: '', nip: '', jabatan: '', email: '', noHp: '', alamat: '' };

        this.theme = localStorage.getItem(STORAGE_KEY_THEME) || 'light';
        this.language = localStorage.getItem(STORAGE_KEY_LANG) || 'id';

    }

    setTheme(theme) {
        this.theme = theme;
        localStorage.setItem(STORAGE_KEY_THEME, theme);
    }

    setLanguage(lang) {
        this.language = lang;
        localStorage.setItem(STORAGE_KEY_LANG, lang);
    }

    setLoggedIn(status) {
        this.isLoggedIn = !!status;
        localStorage.setItem(STORAGE_KEY_IS_LOGGED_IN, status ? 'true' : 'false');
    }

    // Save current logged-in user data to localStorage
    saveCurrentUser(userData) {
        this.currentUser = { ...this.currentUser, ...userData };
        localStorage.setItem(STORAGE_KEY_USER_DATA, JSON.stringify(this.currentUser));
    }

    // Load current user data from localStorage
    loadCurrentUser() {
        try {
            const raw = localStorage.getItem(STORAGE_KEY_USER_DATA);
            return raw ? JSON.parse(raw) : null;
        } catch (e) {
            return null;
        }
    }

    // Save admin user data to localStorage
    saveAdminUser(adminData) {
        this.adminUser = { ...this.adminUser, ...adminData };
        localStorage.setItem('esurat_admin_data', JSON.stringify(this.adminUser));
    }

    // Load admin user data from localStorage
    loadAdminUser() {
        try {
            const raw = localStorage.getItem('esurat_admin_data');
            return raw ? JSON.parse(raw) : null;
        } catch (e) {
            return null;
        }
    }

    // ---- TOKEN (JWT) ----
    // Token "ingat saya" disimpan di localStorage (diperpanjang tiap web dibuka; lihat api.refreshSession);
    // tanpa "ingat saya" disimpan di sessionStorage (hilang saat tab/browser ditutup).
    // (tiap penyimpanan dicoba terpisah: salah satunya bisa saja diblokir browser)
    getToken() {
        let v = '';
        try { v = sessionStorage.getItem(STORAGE_KEY_TOKEN) || ''; } catch (_) { }
        if (v) return v;
        try { return localStorage.getItem(STORAGE_KEY_TOKEN) || ''; } catch (_) { return ''; }
    }

    // true jika sesi disimpan permanen ("Ingat saya"), false jika hanya untuk tab/browser ini
    keepsSession() {
        try { return !sessionStorage.getItem(STORAGE_KEY_TOKEN); } catch (_) { return true; }
    }

    setToken(token, remember = true) {
        try { sessionStorage.removeItem(STORAGE_KEY_TOKEN); } catch (_) { }
        try { localStorage.removeItem(STORAGE_KEY_TOKEN); } catch (_) { }
        if (!token) return;
        try { (remember ? localStorage : sessionStorage).setItem(STORAGE_KEY_TOKEN, token); } catch (_) { }
    }

    // Decode payload JWT (hanya untuk membaca role/exp di UI; keamanan sebenarnya dicek server)
    tokenPayload() {
        try {
            const token = this.getToken();
            if (!token) return null;
            const part = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
            const payload = JSON.parse(decodeURIComponent(escape(atob(part))));
            return payload.exp && payload.exp * 1000 > Date.now() ? payload : null;
        } catch (_) {
            return null;
        }
    }

    // Hapus semua data sesi di browser (dipanggil saat logout / sesi habis)
    clearSessionData() {
        [STORAGE_KEY_APPLICATIONS, STORAGE_KEY_ROLE, STORAGE_KEY_USER_DATA, STORAGE_KEY_IS_LOGGED_IN, STORAGE_KEY_TOKEN, 'esurat_admin_data']
            .forEach(k => { try { localStorage.removeItem(k); } catch (_) { } });
        try { sessionStorage.removeItem(STORAGE_KEY_TOKEN); } catch (_) { }
        this.isLoggedIn = false;
        this.currentRole = 'citizen';
        this.currentUser = { nik: '', nama: '', email: '', noHp: '', tempatLahir: '', tanggalLahir: '', jenisKelamin: '', agama: '', pekerjaan: '', alamat: '', rt: '', rw: '' };
        this.adminUser = { nama: '', nip: '', jabatan: '', email: '', noHp: '', alamat: '' };
    }

    // Cache daftar pengajuan terakhir dari server (hanya untuk tampilan cepat / saat offline)
    getApplications() {
        try {
            const data = JSON.parse(localStorage.getItem(STORAGE_KEY_APPLICATIONS));
            return Array.isArray(data) ? data : [];
        } catch (e) {
            return [];
        }
    }

    upsertApplication(appData) {
        if (!appData || !appData.id) return;
        const apps = this.getApplications().filter(a => a.id !== appData.id);
        apps.unshift(appData);
        this.saveApplications(apps);
    }

    saveApplications(apps) {
        localStorage.setItem(STORAGE_KEY_APPLICATIONS, JSON.stringify(apps));
    }

    getApplicationById(id) {
        const apps = this.getApplications();
        return apps.find(app => app.id.toLowerCase() === id.toLowerCase() || (app.letterNumber && app.letterNumber.toLowerCase() === id.toLowerCase()));
    }

    setRole(role) {
        this.currentRole = role;
        localStorage.setItem(STORAGE_KEY_ROLE, role);
    }

    // Get applications specifically belonging to the given citizen NIK
    getUserApplications(nik = null) {
        const targetNik = nik || (this.currentUser ? this.currentUser.nik : null);
        const apps = this.getApplications();
        if (!targetNik) return apps;
        return apps.filter(app => app.applicant && String(app.applicant.nik).trim() === String(targetNik).trim());
    }

    getStats(role = 'citizen', nik = null) {
        if (role === 'admin') {
            const apps = this.getApplications();
            return {
                total: apps.length,
                pending: apps.filter(a => a.status === 'pending' || a.status === 'processing').length,
                approved: apps.filter(a => a.status === 'approved').length,
                rejected: apps.filter(a => a.status === 'rejected' || a.status === 'revision').length
            };
        } else {
            const userApps = this.getUserApplications(nik);
            return {
                total: userApps.length,
                pending: userApps.filter(a => a.status === 'pending' || a.status === 'processing').length,
                approved: userApps.filter(a => a.status === 'approved').length,
                rejected: userApps.filter(a => a.status === 'rejected' || a.status === 'revision').length
            };
        }
    }
}

// Global store instance
const store = new AppStore();
