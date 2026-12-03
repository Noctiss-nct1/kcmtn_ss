/**
 * Dijalankan di <head>, sebelum halaman digambar: pengunjung yang belum login di HP langsung melihat
 * layar login (Beranda tidak sempat berkedip). Setelah app.js siap, tanda ini dilepas lagi.
 */
(function () {
    try {
        if (/^#cek-keaslian/.test(location.hash)) return; // halaman publik
        const token = sessionStorage.getItem('esurat_token_v1') || localStorage.getItem('esurat_token_v1') || '';
        const bagian = token.split('.')[1];
        if (bagian && JSON.parse(atob(bagian.replace(/-/g, '+').replace(/_/g, '/'))).exp * 1000 > Date.now()) return;
    } catch (_) { /* token rusak / penyimpanan diblokir: anggap belum login */ }
    document.documentElement.classList.add('tamu-awal');
})();
