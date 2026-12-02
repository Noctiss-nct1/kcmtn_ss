/**
 * E-SURAT KECAMATAN - QR CODE & DOCUMENT VALIDATOR
 * Pengecekan keaslian dokumen (publik). Data selalu dicek ke server, bukan ke cache browser.
 */

class QRValidatorComponent {
    constructor() {
        this.form = document.getElementById('qrValidateForm');
        this.inputCode = document.getElementById('qrInputCode');
        this.resultContainer = document.getElementById('qrResultContainer');

        this.init();
    }

    init() {
        if (this.form) {
            this.form.addEventListener('submit', (e) => this.handleValidate(e));
        }
    }

    handleValidate(e) {
        e.preventDefault();
        if (this.form && window.Validasi && !Validasi.cek(this.form)) return;
        this.validateCode(this.inputCode ? this.inputCode.value : '');
    }

    // Dipanggil dari form maupun dari tautan QR pada surat (#cek-keaslian?kode=...)
    async validateCode(rawCode) {
        const code = String(rawCode || '').trim();
        if (!code || !this.resultContainer) return;
        if (this.inputCode) this.inputCode.value = code;

        this.resultContainer.classList.remove('hidden');
        this.resultContainer.innerHTML = `
            <div class="mt-6 p-6 border rounded-xl text-center text-slate-500">
                <i class="fa-solid fa-spinner fa-spin"></i> Memeriksa keaslian dokumen...
            </div>`;

        let result;
        try {
            result = await window.api.verifyLetter(code);
        } catch (err) {
            this.resultContainer.innerHTML = `
                <div class="mt-6 p-6 bg-amber-50 border border-amber-300 text-amber-900 rounded-xl text-center">
                    <i class="fa-solid fa-triangle-exclamation text-amber-600 text-3xl mb-2"></i>
                    <h3 class="font-bold text-lg">Tidak dapat memeriksa dokumen</h3>
                    <p class="text-xs mt-1">${esc(err.message)}</p>
                </div>`;
            return;
        }

        if (result && result.isValid) {
            this.resultContainer.innerHTML = `
                <div class="mt-6 p-6 bg-emerald-50 border-emerald-300 text-emerald-900 border rounded-xl text-left">
                    <div class="flex items-center gap-3 mb-4">
                        <i class="fa-solid fa-circle-check text-emerald-600 text-3xl"></i>
                        <div>
                            <h3 class="font-bold text-lg">DOKUMEN ASLI &amp; TERVERIFIKASI SAH</h3>
                            <p class="text-xs text-emerald-700">Terdaftar dalam database Sistem Pelayanan Surat Online Kecamatan Sanga-sanga</p>
                        </div>
                    </div>

                    <div class="grid grid-cols-2 gap-3 text-sm border-t pt-3 border-emerald-200">
                        <div><strong>No. Registrasi / Resi:</strong> ${esc(result.trackingId)}</div>
                        <div><strong>Nomor Surat Resmi:</strong> ${esc(result.letterNumber || '-')}</div>
                        <div><strong>Jenis Surat:</strong> ${esc(result.letterTitle)}</div>
                        <div><strong>Nama Pemohon:</strong> ${esc(result.applicantName)}</div>
                        <div><strong>NIK Pemohon:</strong> ${esc(result.applicantNik)}</div>
                        <div><strong>Tanggal Terbit:</strong> ${esc(result.letterDate || '-')}</div>
                        <div><strong>Penandatangan:</strong> ${esc(result.signedBy || '-')}</div>
                    </div>
                </div>
            `;
        } else {
            this.resultContainer.innerHTML = `
                <div class="mt-6 p-6 bg-rose-50 border border-rose-300 text-rose-900 rounded-xl text-center">
                    <i class="fa-solid fa-circle-xmark text-rose-600 text-4xl mb-2"></i>
                    <h3 class="font-bold text-lg">DOKUMEN TIDAK DITEMUKAN / TIDAK VALID!</h3>
                    <p class="text-xs text-rose-700 mt-1">Nomor resi atau kode QR "${esc(code)}" tidak terdaftar sebagai surat yang sudah diterbitkan pada registri resmi Kecamatan Sanga-sanga. Harap waspada terhadap pemalsuan dokumen.</p>
                </div>
            `;
        }
    }
}

let qrValidatorComponent;
document.addEventListener('DOMContentLoaded', () => {
    qrValidatorComponent = new QRValidatorComponent();
    window.qrValidatorComponent = qrValidatorComponent;
});
