/**
 * E-SURAT KECAMATAN - API CLIENT
 * Semua data lewat backend Express (/api). TIDAK ada kunci database di sini.
 * Token login (JWT) disimpan lewat store.setToken() dan dikirim sebagai Authorization: Bearer.
 */

class ApiError extends Error {
    constructor(message, status = 0) {
        super(message);
        this.name = 'ApiError';
        this.status = status;
    }
}

class ESuratAPI {
    constructor() {
        this.base = ((typeof window !== 'undefined' && window.ESURAT_API_BASE) || '').replace(/\/+$/, '') + '/api';
    }

    // rawBody: kirim isi mentah (mis. File) dengan Content-Type & header tambahan sendiri; selain itu JSON.
    async request(path, { method = 'GET', body, rawBody, headers: extraHeaders } = {}) {
        const headers = rawBody !== undefined ? { ...extraHeaders } : { 'Content-Type': 'application/json' };
        const token = store.getToken();
        if (token) headers['Authorization'] = `Bearer ${token}`;

        let res;
        try {
            res = await fetch(this.base + path, {
                method,
                headers,
                body: rawBody !== undefined ? rawBody : (body !== undefined ? JSON.stringify(body) : undefined)
            });
        } catch (_) {
            throw new ApiError('Tidak dapat terhubung ke server. Periksa koneksi internet Anda.', 0);
        }

        let data = null;
        try { data = await res.json(); } catch (_) { /* respons bukan JSON */ }

        if (!res.ok) {
            // Token kadaluarsa / tidak valid (kecuali saat memang sedang mencoba login)
            // (401 pada login / ganti password / reset berarti isian salah, bukan sesi habis)
            if (res.status === 401 && token && !/^\/auth\/(login|password|reset|forgot)/.test(path)) {
                if (window.app && typeof window.app.handleSessionExpired === 'function') window.app.handleSessionExpired();
            }
            if ((res.status === 404 || res.status === 405) && (!data || /Endpoint tidak ditemukan/.test(data.error || ''))) {
                throw new ApiError('Layanan ini belum tersedia di server. Jika Anda pengelola, jalankan ulang server (npm start) lalu muat ulang halaman.', res.status);
            }
            const error = new ApiError((data && data.error) || `Permintaan gagal (${res.status}).`, res.status);
            error.captchaRequired = !!(data && data.captchaRequired);
            throw error;
        }
        return data;
    }

    // Map respons server -> format yang dipakai komponen frontend
    mapAppOut(a) {
        if (!a) return null;
        const timeline = a.timeline || [];
        return {
            id: a.id,
            letterTypeId: a.letterTypeCode || a.letterTypeId || '',
            letterTitle: a.letterTitle || '',
            letterNumber: a.letterNumber || '',
            letterDate: a.letterDate || '',
            createdAt: a.createdAt || new Date().toISOString(),
            updatedAt: a.updatedAt || a.createdAt || new Date().toISOString(),
            status: a.status || 'pending',
            rejectionNote: a.rejectionNote || '',
            applicant: a.applicant || {},
            formData: a.formData || {},
            uploadedDocs: (a.uploadedDocs || a.attachments || []).map(d => ({
                type: d.type || d.reqName || '',
                fileName: d.fileName || '',
                fileSize: d.fileSize || '',
                path: d.path || d.storagePath || '',
                url: d.url || d.fileUrl || ''
            })),
            timeline,
            verificationLogs: timeline.map(t => ({ time: t.time || '', at: t.at || '', status: t.status || '', note: t.note || '' })),
            signedBy: a.signedBy || '',
            signerNip: a.signerNip || '',
            qrCodeHash: a.qrCodeHash || '',
            officialSignatory: a.signedBy ? { nama: a.signedBy, qrHash: a.qrCodeHash || '' } : null
        };
    }

    // ---------- AUTH ----------
    async login(identifier, password, role, remember = true, captchaToken = '') {
        const data = await this.request('/auth/login', { method: 'POST', body: { identifier, password, role, remember, captchaToken } });
        store.setToken(data.token, remember);
        return data.user;
    }

    // Dengan email tetapi tanpa payload.otp: server hanya mengirim kode (otpRequired), akun belum dibuat
    async register(payload) {
        const data = await this.request('/auth/register', { method: 'POST', body: payload });
        if (!data.otpRequired) store.setToken(data.token);
        return data;
    }

    // Perpanjang sesi "Ingat saya" agar pengguna tidak diminta login lagi selama web masih dibuka berkala
    async refreshSession() {
        const payload = store.tokenPayload();
        if (!payload || !payload.ing) return;
        const lama = store.getToken();
        const data = await this.request('/auth/refresh', { method: 'POST' });
        // jangan menghidupkan lagi sesi bila pengguna sudah logout / ganti akun selagi menunggu
        if (data && data.token && store.getToken() === lama) store.setToken(data.token, store.keepsSession());
    }

    async logoutAll() {
        return this.request('/auth/logout-all', { method: 'POST' });
    }

    async me() {
        const data = await this.request('/auth/me');
        return data.user;
    }

    // Email baru tanpa fields.otp: server hanya mengirim kode (otpRequired), belum ada yang disimpan
    async updateProfile(fields) {
        return this.request('/users/me', { method: 'PATCH', body: fields });
    }

    async setPhoto(dataUrl) {
        const data = await this.request('/users/me/foto', { method: 'PUT', body: { foto: dataUrl } });
        return data.user;
    }

    async removePhoto() {
        const data = await this.request('/users/me/foto', { method: 'DELETE' });
        return data.user;
    }

    async forgotPassword(identifier, captchaToken = '') {
        return this.request('/auth/forgot', { method: 'POST', body: { identifier, captchaToken } });
    }

    async resetPassword(token, newPassword) {
        return this.request('/auth/reset', { method: 'POST', body: { token, newPassword } });
    }

    async changePassword(oldPassword, newPassword) {
        const data = await this.request('/auth/password', { method: 'PATCH', body: { oldPassword, newPassword } });
        // sesi lama dicabut di server; token baru menjaga perangkat ini tetap masuk
        if (data && data.token) store.setToken(data.token, store.keepsSession());
        return data;
    }

    // ---------- PENGAJUAN ----------
    // Server menentukan hasilnya dari token: warga -> hanya miliknya, admin -> semua.
    async getApplications() {
        if (!store.getToken()) return [];
        const list = await this.request('/applications');
        const mapped = (Array.isArray(list) ? list : []).map(a => this.mapAppOut(a));
        store.saveApplications(mapped);
        if (window.notifComponent) window.notifComponent.refresh(true); // lonceng & daftar notifikasi ikut diperbarui
        return mapped;
    }

    async createApplication(payload) {
        const result = await this.request('/applications', { method: 'POST', body: payload });
        const created = this.mapAppOut(result.application);
        store.upsertApplication(created);
        return created;
    }

    async updateApplicationStatus(appId, status, rejectionNote = '', letterNumber = '') {
        const result = await this.request(`/applications/${encodeURIComponent(appId)}/status`, {
            method: 'PATCH',
            body: { status, rejectionNote, letterNumber }
        });
        const updated = this.mapAppOut(result.application);
        store.upsertApplication(updated);
        return updated;
    }

    // ---------- BERKAS ----------
    // Unggah berkas persyaratan ke storage privat. Mengembalikan {path, fileName, fileType, fileSize}.
    async uploadFile(file) {
        return this.request('/uploads', {
            method: 'POST',
            rawBody: file,
            headers: { 'Content-Type': file.type || 'application/octet-stream', 'X-File-Name': encodeURIComponent(file.name) }
        });
    }

    // Tautan sementara (kedaluwarsa 2 menit) untuk melihat berkas.
    async getFileUrl(path) {
        const data = await this.request(`/files?path=${encodeURIComponent(path)}`);
        return data.url;
    }

    // ---------- PUBLIK ----------
    async verifyLetter(code) {
        return this.request(`/verify?code=${encodeURIComponent(code)}`);
    }

    // Alamat situs resmi (PUBLIC_URL di server) untuk QR pada surat. Kosong jika belum diatur.
    async getPublicConfig() {
        return this.request('/public-config');
    }

    async trackByResi(resi) {
        return this.request(`/applications/${encodeURIComponent(resi)}`);
    }

    // Kompatibilitas: komponen lama memanggil ini. Sinkronisasi memakai polling (lihat app.js).
    subscribeToApplications() {
        return null;
    }
}

window.api = new ESuratAPI();
