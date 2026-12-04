// Penandatangan surat hanya Camat. Admin kecamatan memverifikasi dan menerbitkan, tetapi tidak ikut menandatangani.
// Camat berganti -> isi CAMAT_NAMA dan CAMAT_NIP di .env / Environment Variables.
// Nama dan NIP disalin ke setiap surat saat terbit, jadi surat lama tetap memakai pejabat pada saat itu.
const BAWAAN = Object.freeze({ nama: 'Sudarmadi, S.I.P.', nip: '19690403 199003 1 006' });

function camat(env = process.env) {
    const nama = String(env.CAMAT_NAMA || '').trim().slice(0, 100);
    // nama dan NIP satu paket: NIP bawaan tidak boleh menempel pada nama pejabat lain
    if (!nama) return BAWAAN;
    return { nama, nip: String(env.CAMAT_NIP || '').trim().slice(0, 30) };
}

module.exports = { camat };
