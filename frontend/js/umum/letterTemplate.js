/**
 * E-SURAT KECAMATAN - OFFICIAL LETTER TEMPLATE RENDERER
 * Generates printable official government document with Kop Surat, QR code verification, and stamp.
 */

class LetterTemplateComponent {
    constructor() {
        this.paperContainer = document.getElementById('officialLetterPaper');
    }

    showLetterModal(appId) {
        let appData = store.getApplicationById(appId);
        if (!appData && window.adminComponent && window.adminComponent.allAppsFromDB) {
            appData = window.adminComponent.allAppsFromDB.find(a => a.id === appId);
        }
        if (!appData || !this.paperContainer) {
            app.showToast('Dokumen surat tidak ditemukan!', 'error');
            return;
        }

        this.renderPaper(appData);
        app.openModal('letterPrintModal');
        requestAnimationFrame(() => this.fitPaperToScreen());

        // QR yang mengarah ke "localhost" tidak bisa dipindai warga.
        if (!window.ESURAT_PUBLIC_URL && /^(localhost|127\.|\[?::1)/.test(window.location.hostname)) {
            app.showToast('QR pada surat ini mengarah ke "localhost" sehingga tidak bisa dipindai warga. Isi PUBLIC_URL di file .env server.', 'warning');
        }
    }

    // Ponsel: kertas A4 (794px) diperkecil agar pas lebar layar. Cetak/PDF tetap ukuran penuh (lihat CSS @media print).
    fitPaperToScreen() {
        const paper = this.paperContainer;
        if (!paper) return;
        paper.style.transform = '';
        paper.style.marginBottom = '';
        if (window.innerWidth > 768) return;
        const body = paper.closest('.modal-body');
        const avail = (body ? body.clientWidth : window.innerWidth) - 16;
        const scale = Math.min(1, avail / 794);
        paper.style.transform = `scale(${scale})`;
        paper.style.marginBottom = `${-(paper.offsetHeight * (1 - scale))}px`;
    }

    // QR dibuat langsung di browser (js/vendor/qrcode.min.js) — tautan verifikasi tidak dikirim ke layanan pihak ketiga.
    // Level koreksi 'H' karena ada logo kecil di tengah QR.
    makeQrDataUrl(text) {
        try {
            const qr = qrcode(0, 'H');
            qr.addData(text);
            qr.make();
            const svg = qr.createSvgTag({ cellSize: 4, margin: 0, scalable: true });
            return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
        } catch (err) {
            console.error('Gagal membuat QR:', err);
            return '';
        }
    }

    renderPaper(appData) {
        const u = { ...(appData.applicant || {}) };
        // 'YYYY-MM-DD' -> '14 Mei 1992'
        const dm = /^(\d{4})-(\d{2})-(\d{2})/.exec(u.tanggalLahir || '');
        if (dm) u.tanggalLahir = new Date(Date.UTC(+dm[1], +dm[2] - 1, +dm[3])).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
        const _appDate = new Date(appData.updatedAt || appData.createdAt);
        const _mm = String(_appDate.getMonth() + 1).padStart(2, '0');
        const _yyyy = _appDate.getFullYear();
        const _seq = appData.id ? String(parseInt(appData.id.split('-').pop(), 10) || 1).padStart(0, '') : '1';
        const letterNum = appData.letterNumber || `B-${_seq}/KC.SS/000/${_mm}/${_yyyy}`;
        const qrHash = (appData.officialSignatory && appData.officialSignatory.qrHash) || appData.qrCodeHash || appData.id;
        const siteBase = (window.ESURAT_PUBLIC_URL || window.location.origin).replace(/\/+$/, '');
        const verifyUrl = `${siteBase}/#cek-keaslian?kode=${encodeURIComponent(qrHash)}`;
        // Penandatangan = Camat; nama ditulis apa adanya agar gelar (mis. S.I.P.) tidak berubah
        const signatoryName = appData.signedBy || (appData.officialSignatory && appData.officialSignatory.nama) || '';
        const signatoryNip = appData.signerNip || '';
        const dateNowStr = new Date(appData.updatedAt || appData.createdAt).toLocaleDateString('id-ID', {
            day: 'numeric', month: 'long', year: 'numeric'
        });

        // Dynamic Body Content Generator per Letter Type
        let letterBodyHTML = '';
        const fd = appData.formData || {};

        if (appData.letterTypeId === 'sku') {
            letterBodyHTML = `
                <p>Yang bertanda tangan di bawah ini Camat Sanga-sanga, Kabupaten Kutai Kartanegara, Provinsi Kalimantan Timur, dengan ini menerangkan bahwa:</p>
                <table class="letter-data-table">
                    <tr><td width="220">Nama Lengkap</td><td width="15">:</td><td><strong>${esc((u.nama || '').toUpperCase())}</strong></td></tr>
                    <tr><td>NIK</td><td>:</td><td>${esc(u.nik || '-')}</td></tr>
                    <tr><td>Tempat/Tgl Lahir</td><td>:</td><td>${esc([u.tempatLahir, u.tanggalLahir].filter(Boolean).join(', ') || '-')}</td></tr>
                    <tr><td>Jenis Kelamin</td><td>:</td><td>${esc(u.jenisKelamin || '-')}</td></tr>
                    <tr><td>Pekerjaan</td><td>:</td><td>${esc(u.pekerjaan || '-')}</td></tr>
                    <tr><td>Alamat KTP</td><td>:</td><td>${esc(u.alamat || '-')}</td></tr>
                </table>
                <p>Bahwa nama tersebut di atas benar-benar penduduk berdomisili di Kecamatan Sanga-sanga dan berdasarkan pengamatan kami yang bersangkutan benar memiliki Usaha:</p>
                <table class="letter-data-table">
                    <tr><td width="220">Nama Usaha / Toko</td><td width="15">:</td><td><strong>${esc(fd.namaUsaha || '-')}</strong></td></tr>
                    <tr><td>Jenis / Bidang Usaha</td><td>:</td><td>${esc(fd.jenisUsaha || '-')}</td></tr>
                    <tr><td>Alamat Usaha</td><td>:</td><td>${esc(fd.alamatUsaha || u.alamat || '-')}</td></tr>
                    <tr><td>Lama Berdiri Usaha</td><td>:</td><td>${esc(fd.lamaUsaha || '-')}</td></tr>
                </table>
                <p>Surat Keterangan Usaha (SKU) ini diberikan kepada yang bersangkutan untuk keperluan: <strong>${esc(fd.keperluanSurat || '-')}</strong>.</p>
                <p>Demikian Surat Keterangan Usaha ini dibuat dengan sebenarnya untuk dapat dipergunakan sebagaimana mestinya.</p>
            `;
        } else if (appData.letterTypeId === 'domisili') {
            letterBodyHTML = `
                <p>Yang bertanda tangan di bawah ini Camat Sanga-sanga, Kabupaten Kutai Kartanegara, dengan ini menerangkan bahwa:</p>
                <table class="letter-data-table">
                    <tr><td width="220">Nama Lengkap</td><td width="15">:</td><td><strong>${esc((u.nama || '').toUpperCase())}</strong></td></tr>
                    <tr><td>NIK</td><td>:</td><td>${esc(u.nik || '-')}</td></tr>
                    <tr><td>Tempat/Tgl Lahir</td><td>:</td><td>${esc([u.tempatLahir, u.tanggalLahir].filter(Boolean).join(', ') || '-')}</td></tr>
                    <tr><td>Agama / Jenis Kelamin</td><td>:</td><td>${esc(u.agama || '-')} / ${esc(u.jenisKelamin || '-')}</td></tr>
                    <tr><td>Alamat Domisili</td><td>:</td><td>${esc(fd.alamatDomisili || u.alamat || '-')}</td></tr>
                </table>
                <p>Bahwa nama yang tersebut di atas adalah BENAR-BENAR bertempat tinggal / berdomisili di alamat tersebut di atas di wilayah Kecamatan Sanga-sanga sejak tanggal <strong>${esc(fd.sejakTanggal || '-')}</strong>.</p>
                <p>Surat Keterangan Domisili ini dibuat untuk keperluan: <strong>${esc(fd.keperluanSurat || '-')}</strong>.</p>
                <p>Demikian Surat Keterangan Domisili ini diterbitkan agar dapat dipergunakan sesuai kebutuhan.</p>
            `;
        } else if (appData.letterTypeId === 'sktm') {
            letterBodyHTML = `
                <p>Yang bertanda tangan di bawah ini Camat Sanga-sanga, menerangkan bahwa:</p>
                <table class="letter-data-table">
                    <tr><td width="220">Nama Pemohon (Ortu)</td><td width="15">:</td><td><strong>${esc((u.nama || '').toUpperCase())}</strong></td></tr>
                    <tr><td>NIK</td><td>:</td><td>${esc(u.nik || '-')}</td></tr>
                    <tr><td>Pekerjaan</td><td>:</td><td>${esc(u.pekerjaan || '-')}</td></tr>
                    <tr><td>Alamat</td><td>:</td><td>${esc(u.alamat || '-')}</td></tr>
                    <tr><td>Nama Tanggungan</td><td>:</td><td><strong>${esc(fd.namaTanggungan || '-')}</strong></td></tr>
                </table>
                <p>Bahwa keluarga tersebut di atas tergolong dalam keluarga Ekonomi Lemah / Tidak Mampu di wilayah kami.</p>
                <p>Surat Keterangan ini dipergunakan untuk keperluan: <strong>${esc(fd.keperluanSurat || '-')}</strong>.</p>
                <p>Demikian Surat Keterangan Tidak Mampu ini dibuat untuk dipergunakan sebagaimana mestinya.</p>
            `;
        } else if (appData.letterTypeId === 'pelajar') {
            letterBodyHTML = `
                <p>Yang bertanda tangan di bawah ini Camat Sanga-sanga, menerangkan dengan sebenarnya bahwa:</p>
                <table class="letter-data-table">
                    <tr><td width="220">Nama Lengkap</td><td width="15">:</td><td><strong>${esc((u.nama || '').toUpperCase())}</strong></td></tr>
                    <tr><td>NIK</td><td>:</td><td>${esc(u.nik || '-')}</td></tr>
                    <tr><td>Alamat</td><td>:</td><td>${esc(u.alamat || '-')}</td></tr>
                    ${fd.namaSekolahKampus ? `<tr><td width="220">Nama Sekolah / Kampus</td><td width="15">:</td><td><strong>${esc(fd.namaSekolahKampus)}</strong></td></tr>` : ''}
                    ${fd.nisNIM ? `<tr><td>NISN / NIM</td><td>:</td><td>${esc(fd.nisNIM)}</td></tr>` : ''}
                    ${fd.tingkatSemester ? `<tr><td>Kelas / Tingkat / Semester</td><td>:</td><td>${esc(fd.tingkatSemester)}</td></tr>` : ''}
                </table>
                <p>Bahwa yang bersangkutan adalah benar Pelajar / Mahasiswa aktif dan berdomisili di wilayah Kecamatan Sanga-sanga.</p>
                <p>Surat Keterangan ini dibuat untuk keperluan: <strong>${esc(fd.keperluanSurat || '-')}</strong>.</p>
                <p>Demikian surat keterangan ini dibuat untuk dipergunakan sebagaimana mestinya.</p>
            `;
        } else {
            const keperluan = fd.keperluanSurat || fd.tujuanPengantar || fd.keteranganTambahan || '';
            letterBodyHTML = `
                <p>Yang bertanda tangan di bawah ini Camat Sanga-sanga, menerangkan dengan sebenarnya bahwa:</p>
                <table class="letter-data-table">
                    <tr><td width="220">Nama Lengkap</td><td width="15">:</td><td><strong>${esc((u.nama || '').toUpperCase())}</strong></td></tr>
                    <tr><td>NIK</td><td>:</td><td>${esc(u.nik || '-')}</td></tr>
                    <tr><td>Alamat</td><td>:</td><td>${esc(u.alamat || '-')}</td></tr>
                    ${fd.namaSekolahKampus ? `<tr><td width="220">Nama Sekolah / Kampus</td><td width="15">:</td><td><strong>${esc(fd.namaSekolahKampus)}</strong></td></tr>` : ''}
                    ${fd.nisNIM ? `<tr><td>NISN / NIM</td><td>:</td><td>${esc(fd.nisNIM)}</td></tr>` : ''}
                    ${fd.tingkatSemester ? `<tr><td>Kelas / Tingkat / Semester</td><td>:</td><td>${esc(fd.tingkatSemester)}</td></tr>` : ''}
                    ${fd.jenisLayanan ? `<tr><td>Jenis Layanan</td><td>:</td><td>${esc(fd.jenisLayanan)}</td></tr>` : ''}
                </table>
                <p>Bahwa yang bersangkutan adalah warga resmi Kecamatan Sanga-sanga dan mengajukan permohonan administrasi secara sah.</p>
                ${keperluan ? `<p>Surat keterangan ini dibuat untuk keperluan: <strong>${esc(keperluan)}</strong>.</p>` : ''}
                <p>Demikian surat keterangan ini dibuat untuk dipergunakan sebagaimana mestinya.</p>
            `;
        }

        // Render Paper HTML
        this.paperContainer.innerHTML = `
            <!-- Kop Surat Header -->
            <div class="kop-surat" style="display:flex; align-items:center; justify-content:flex-start; gap:1.25rem; border-bottom:3.5px solid #000; padding-bottom:12px; margin-bottom:1.5rem; font-family:Arial, Helvetica, sans-serif;">
                <img src="assets/logo-kukar.png" alt="Logo Kutai Kartanegara" style="width:90px; height:auto; max-height:105px; object-fit:contain;" data-fallback-src="https://upload.wikimedia.org/wikipedia/commons/7/7d/Lambang_Kab._Kutai_Kertanegara.png">
                <div style="flex:1; text-align:center; color:#000;">
                    <div style="font-size:1.15rem; font-weight:700; letter-spacing:0.5px; text-transform:uppercase; margin-bottom:2px; line-height:1.25;">PEMERINTAH KABUPATEN KUTAI KARTANEGARA</div>
                    <div style="font-size:1.55rem; font-weight:800; letter-spacing:1px; text-transform:uppercase; margin-bottom:4px; line-height:1.2;">KECAMATAN SANGASANGA</div>
                    <div style="font-size:0.88rem; font-weight:400; line-height:1.35; margin-bottom:2px;">Jalan Mada Rt 15 Sangasanga Dalam, Sangasanga</div>
                    <div style="font-size:0.88rem; font-weight:400; line-height:1.35; margin-bottom:2px;">Kalimantan Timur 75254</div>
                    <div style="font-size:0.85rem; font-weight:400; line-height:1.35;">Laman : sangasanga.kukarkab.go.id &nbsp; Pos-el : sangasangakecamatan@gmail.com</div>
                </div>
            </div>

            <!-- Letter Title & Number -->
            <div class="letter-title-section">
                <h2>${esc((appData.letterTitle || '').toUpperCase())}</h2>
                <p>Nomor: ${esc(letterNum)}</p>
            </div>

            <!-- Body Content -->
            <div class="letter-body">
                ${letterBodyHTML}
            </div>

            <!-- Signature & QR Section -->
            <div class="letter-signature-section" style="display:flex; justify-content:flex-end; align-items:center; gap:16px; margin-top:2.5rem; margin-bottom:1rem;">
                <!-- QR Code with center logo -->
                <div style="position:relative; width:92px; height:92px; flex-shrink:0; display:flex; align-items:center; justify-content:center;">
                    <img src="${this.makeQrDataUrl(verifyUrl)}" alt="QR Verifikasi" style="width:92px; height:92px; display:block;">
                    <div style="position:absolute; width:22px; height:22px; background:#ffffff; border-radius:50%; display:flex; align-items:center; justify-content:center; box-shadow:0 0 2px rgba(0,0,0,0.3); border:1px solid #16a34a; overflow:hidden; padding:1px;">
                        <img src="assets/logo-kukar.png" alt="Logo" style="width:17px; height:17px; object-fit:contain;" data-fallback-src="https://upload.wikimedia.org/wikipedia/commons/7/7d/Lambang_Kab._Kutai_Kertanegara.png">
                    </div>
                </div>

                <!-- Electronic Signature Box -->
                <div style="border:2px solid #000; background:#fff; padding:10px 14px; display:flex; align-items:center; gap:12px; position:relative; min-width:320px;">
                    <img src="assets/logo-kukar.png" alt="Logo Kutai Kartanegara" style="width:48px; height:58px; object-fit:contain; flex-shrink:0;" data-fallback-src="https://upload.wikimedia.org/wikipedia/commons/7/7d/Lambang_Kab._Kutai_Kertanegara.png">
                    <div style="flex:1; font-family:Arial, Helvetica, sans-serif; text-align:left; color:#000;">
                        <div style="font-size:10.5px; line-height:1.25; color:#111; margin-bottom:2px;">Ditandatangani Secara Elektronik Oleh :</div>
                        <div style="font-size:12.5px; font-weight:700; line-height:1.25; margin-bottom:14px; color:#000;">CAMAT SANGASANGA</div>
                        <div style="font-size:12.5px; font-weight:700; line-height:1.25; color:#000;">${esc(signatoryName)}</div>
                        ${signatoryNip ? `<div style="font-size:11px; line-height:1.35; color:#000;">NIP. ${esc(signatoryNip)}</div>` : ''}
                    </div>
                    <!-- Verified Badge Bottom Right -->
                    <div style="position:absolute; bottom:8px; right:8px; display:flex; align-items:center; justify-content:center;">
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="#3b82f6"><circle cx="12" cy="12" r="10" fill="#3b82f6"/><path d="M9 12l2 2 4-4" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" fill="none"/></svg>
                    </div>
                </div>
            </div>
        `;
    }
}

let letterTemplateComponent;
document.addEventListener('DOMContentLoaded', () => {
    letterTemplateComponent = new LetterTemplateComponent();
    window.addEventListener('resize', () => {
        const modal = document.getElementById('letterPrintModal');
        if (modal && modal.classList.contains('active')) letterTemplateComponent.fitPaperToScreen();
    });
    window.letterTemplateComponent = letterTemplateComponent;
});
