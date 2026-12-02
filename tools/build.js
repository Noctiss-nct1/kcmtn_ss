/**
 * Menyusun frontend/index.html dari frontend/pages/layout/shell.html + halaman-halaman di frontend/pages/*.
 * Penanda di shell.html:  <!-- INCLUDE: warga/view-dashboard.html -->  (jalur relatif terhadap frontend/pages)
 * Dijalankan otomatis oleh "npm start" (prestart) atau manual: npm run build
 */
const fs = require('fs');
const path = require('path');

const FRONTEND = path.join(__dirname, '..', 'frontend');
const PAGES = path.join(FRONTEND, 'pages');

let shell = fs.readFileSync(path.join(PAGES, 'layout', 'shell.html'), 'utf8');
const markers = shell.match(/<!-- INCLUDE: (.+?) -->/g) || [];
const missing = [];

markers.forEach(marker => {
    const rel = marker.match(/<!-- INCLUDE: (.+?) -->/)[1];
    const full = path.join(PAGES, rel);
    if (fs.existsSync(full)) {
        shell = shell.replace(marker, () => fs.readFileSync(full, 'utf8').trim());
    } else {
        missing.push(rel);
    }
});

if (missing.length) {
    console.error('Gagal membangun index.html. File halaman tidak ditemukan di frontend/pages:\n - ' + missing.join('\n - '));
    process.exit(1);
}

fs.writeFileSync(path.join(FRONTEND, 'index.html'), shell, 'utf8');
console.log('frontend/index.html berhasil dibangun (' + markers.length + ' halaman digabung).');
