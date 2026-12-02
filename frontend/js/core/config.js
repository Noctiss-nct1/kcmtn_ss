/**
 * E-SURAT KECAMATAN - KONFIGURASI FRONTEND
 *
 * ESURAT_API_BASE:
 *   ''                              -> API berada di domain yang sama dengan website (node server.js). DEFAULT.
 *   'https://api-esurat.contoh.com' -> jika frontend di-host terpisah (mis. Netlify) dan backend di server lain.
 *                                      Jangan lupa isi ALLOWED_ORIGINS di .env backend.
 *
 * JANGAN PERNAH menaruh kunci rahasia (secret key Supabase, JWT secret) di file ini
 * atau di file JS frontend lain — semua file di sini dapat dilihat siapa saja.
 */
window.ESURAT_API_BASE = '';
