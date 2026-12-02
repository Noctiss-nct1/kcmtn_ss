/**
 * E-SURAT KECAMATAN - WIDGET DASHBOARD (dipindah dari <script> inline di index.html agar CSP tidak perlu 'unsafe-inline')
 */
document.addEventListener('DOMContentLoaded', function () {
    // Render recent table on dashboard
    function renderDashboardWidgets() {
        const apps = store.getApplications();

        // Recent Table (top 4)
        const tbody = document.getElementById('dashboardRecentTableBody');
        if (tbody) {
            const recent = apps.slice(0, 4);
            if (recent.length === 0) {
                tbody.innerHTML = `<tr><td colspan="4" class="text-center" style="padding:1.5rem; color:var(--gray-400);">Belum ada riwayat permohonan.</td></tr>`;
            } else {
                tbody.innerHTML = recent.map(app => {
                    let statusHTML = '';
                    if (app.status === 'approved') statusHTML = `<span class="status-can-pickup">Dapat Diambil</span>`;
                    else if (app.status === 'processing') statusHTML = `<span class="status-diproses">Diproses</span>`;
                    else if (app.status === 'revision' || app.status === 'rejected') statusHTML = `<span class="status-ditolak">Ditolak</span>`;
                    else statusHTML = `<span class="status-diproses">Menunggu</span>`;

                    const estDate = app.status === 'approved'
                        ? new Date(app.updatedAt).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })
                        : '-';

                    return `
                <tr>
                    <td style="font-weight:600;">${esc(app.applicant && app.applicant.nama)}</td>
                    <td style="color:var(--gray-600);">${esc(app.letterTitle)}</td>
                    <td>${statusHTML}</td>
                    <td style="color:var(--gray-600); font-size:0.82rem;">${estDate}</td>
                </tr>
            `;
                }).join('');
            }
        }

        // Dokumen Tersimpan
        const docsEl = document.getElementById('dashboardDocsContainer');
        if (docsEl) {
            const approvedDocs = apps.filter(a => a.status === 'approved').slice(0, 4);
            if (approvedDocs.length === 0) {
                docsEl.innerHTML = `<p style="font-size:0.78rem; color:var(--gray-400); text-align:center; padding:0.75rem 0;">Belum ada dokumen tersimpan.</p>`;
            } else {
                docsEl.innerHTML = approvedDocs.map(app => `
            <div style="display:flex; justify-content:space-between; align-items:center; padding:0.45rem 0; border-bottom:1px solid var(--gray-100);">
                <div>
                    <a href="#" style="font-size:0.8rem; color:var(--cyan-600); font-weight:600; text-decoration:underline;" data-onclick="letterTemplateComponent.showLetterModal('${esc(app.id)}'); return false;">${esc((app.letterTitle || '').replace('Surat Keterangan', 'SK'))}.pdf</a>
                    <div style="font-size:0.72rem; color:var(--gray-400);">Jenis: ${esc(app.letterTitle)}</div>
                </div>
                <button class="btn btn-sm btn-secondary" data-onclick="letterTemplateComponent.showLetterModal('${esc(app.id)}')" style="font-size:0.72rem; padding:0.25rem 0.6rem;">
                    <i class="fa-solid fa-print"></i> Lihat
                </button>
            </div>
        `).join('');
            }
        }

        // Pesan & Program Bantuan: fitur belum tersedia (sebelumnya berisi data fiktif)
        const msgEl = document.getElementById('dashboardMessagesContainer');
        if (msgEl) msgEl.innerHTML = '<p style="font-size:0.78rem; color:var(--gray-400); text-align:center; padding:0.75rem 0;">Belum ada pesan.</p>';
        const progEl = document.getElementById('dashboardProgramContainer');
        if (progEl) progEl.innerHTML = '<p style="font-size:0.78rem; color:var(--gray-400); text-align:center; padding:0.75rem 0;">Belum ada program bantuan.</p>';
    }

    // Re-render dashboard when switching back
    const originalNavigateTo = window.app && window.app.navigateTo.bind(window.app);
    const renderInterval = setInterval(() => {
        if (window.app && window.store) {
            renderDashboardWidgets();
            clearInterval(renderInterval);
            // Hook into navigateTo
            const orig = window.app.navigateTo.bind(window.app);
            window.app.navigateTo = function (viewId, params) {
                orig(viewId, params);
                if (viewId === 'dashboard') setTimeout(renderDashboardWidgets, 100);
            };
        }
    }, 300);

    setTimeout(renderDashboardWidgets, 800);
});
