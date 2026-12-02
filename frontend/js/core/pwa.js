/**
 * E-SURAT KECAMATAN - PENDAFTARAN SERVICE WORKER (PWA)
 * Service worker hanya boleh berjalan di HTTPS (atau localhost saat pengembangan).
 */
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    window.addEventListener('load', () => {
        navigator.serviceWorker.register('sw.js').catch(err => console.warn('Service worker gagal didaftarkan:', err.message));
    });
}
