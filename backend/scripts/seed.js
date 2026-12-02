/**
 * E-SURAT ONLINE KECAMATAN - SUPABASE SEED SCRIPT (NON-DESTRUKTIF)
 *
 * - Mengisi/memperbarui katalog jenis surat (upsert berdasarkan "kode"). Sumber katalog = frontend/js/core/store.js
 *   (DEFAULT_LETTER_TYPES) sehingga tampilan web dan database selalu sama.
 * - Membuat 1 akun petugas HANYA jika belum ada petugas sama sekali (tidak menimpa / menghapus data apa pun).
 * - TIDAK membuat data warga atau pengajuan contoh.
 *
 * Usage: npm run seed
 * Opsional di .env (untuk akun petugas pertama):
 *   SEED_ADMIN_NIP, SEED_ADMIN_NAMA, SEED_ADMIN_JABATAN, SEED_ADMIN_EMAIL, SEED_ADMIN_PASSWORD
 * Jika SEED_ADMIN_PASSWORD kosong, password acak dibuat dan ditampilkan SEKALI di terminal.
 * Prasyarat: database/schema.sql sudah dijalankan.
 */

const fs = require('fs');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '..', '.env') });
const vm = require('vm');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const { createClient } = require('@supabase/supabase-js');

// Muat katalog dari js/store.js tanpa browser (sandbox kosong).
function loadCatalog() {
    const sandbox = {
        localStorage: { getItem: () => null, setItem() { }, removeItem() { } },
        atob: s => Buffer.from(s, 'base64').toString('binary'),
        escape, console, Date
    };
    vm.createContext(sandbox);
    const code = fs.readFileSync(path.join(__dirname, '..', '..', 'frontend', 'js', 'core', 'store.js'), 'utf8') + '\n;DEFAULT_LETTER_TYPES;';
    return vm.runInContext(code, sandbox);
}

async function seedDB() {
    console.log('\n🌱 E-SURAT SUPABASE SEED SCRIPT');
    console.log('================================');
    console.log(`🔗 Supabase URL: ${process.env.SUPABASE_URL || '(tidak ditemukan di .env)'}`);

    const supabaseKey = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!process.env.SUPABASE_URL || !supabaseKey || !process.env.SUPABASE_URL.startsWith('http')) {
        console.error('\n❌ ERROR: SUPABASE_URL atau SUPABASE_SECRET_KEY belum diisi dengan benar di .env!');
        process.exitCode = 1;
        return;
    }

    const supabase = createClient(process.env.SUPABASE_URL, supabaseKey, { auth: { persistSession: false } });

    try {
        // 1. Katalog jenis surat (upsert: aman dijalankan berulang kali)
        console.log('\n📄 Menyimpan katalog jenis surat...');
        const rows = loadCatalog().map(t => ({
            kode: t.id,
            judul: t.title,
            kategori: t.category || null,
            deskripsi: t.description || null,
            estimasi_waktu: t.estTime || null,
            ikon: t.icon || null,
            warna: t.badgeColor || null,
            persyaratan: t.requirements || [],
            isian_form: t.fields || [],
            aktif: true,
            diubah_pada: new Date().toISOString()
        }));
        const { data: saved, error: jsErr } = await supabase.from('jenis_surat').upsert(rows, { onConflict: 'kode' }).select('kode');
        if (jsErr) throw new Error(`jenis_surat: ${jsErr.message}`);
        console.log(`   ✅ ${saved.length} jenis surat tersimpan.`);

        // 2. Akun petugas pertama (hanya jika belum ada petugas)
        const { count, error: cErr } = await supabase.from('petugas').select('*', { count: 'exact', head: true });
        if (cErr) throw new Error(`petugas: ${cErr.message}`);

        if (count > 0) {
            console.log('\n👤 Akun petugas sudah ada -> dilewati.');
        } else {
            const nip = (process.env.SEED_ADMIN_NIP || '000000000000000001').replace(/\s+/g, ''); // disimpan tanpa spasi
            const nama = process.env.SEED_ADMIN_NAMA || 'Admin Kecamatan';
            const jabatan = process.env.SEED_ADMIN_JABATAN || 'Admin Kecamatan';
            const email = (process.env.SEED_ADMIN_EMAIL || '').trim().toLowerCase() || null;
            const generated = !process.env.SEED_ADMIN_PASSWORD;
            const password = process.env.SEED_ADMIN_PASSWORD || crypto.randomBytes(9).toString('base64url');

            const { data: akun, error: aErr } = await supabase.from('akun')
                .insert({ peran: 'petugas', email, password_hash: await bcrypt.hash(password, 10) })
                .select('id').single();
            if (aErr) throw new Error(`akun: ${aErr.message}`);

            const { error: pErr } = await supabase.from('petugas').insert({ akun_id: akun.id, nip, nama, jabatan });
            if (pErr) {
                await supabase.from('akun').delete().eq('id', akun.id); // batalkan akun yang setengah jadi
                throw new Error(`petugas: ${pErr.message}`);
            }

            console.log('\n👤 Akun petugas dibuat:');
            console.log(`   NIP      : ${nip}`);
            console.log(`   Nama     : ${nama}`);
            if (generated) console.log(`   Password : ${password}   <-- catat sekarang, tidak akan ditampilkan lagi. Segera ganti lewat menu Profil.`);
            else console.log('   Password : (sesuai SEED_ADMIN_PASSWORD)');
        }

        console.log('\n🎉 SEED SELESAI (tidak ada data yang dihapus).');
    } catch (err) {
        console.error(`\n❌ Seed Error: ${err.message}`);
        console.error('   Pastikan SUPABASE_URL & SUPABASE_SECRET_KEY di .env benar, dan database/schema.sql sudah dijalankan.');
        process.exitCode = 1;
    }
}

seedDB();
