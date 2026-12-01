'use server'

import { auth } from '@/lib/auth';
import { connectDB } from '@/lib/db';
import { Absensi, DapodikSyncLog, GradeAudit, Member, Nilai, Tugas, User, SystemSetting } from '@/models';
import { revalidatePath } from 'next/cache';
import { decryptData } from '@/lib/crypto';
import crypto from 'crypto';
import { logAktivitasSiswa } from '@/lib/log-aktivitas';
import { requireTenantContext } from '@/lib/tenant-context';


// --- HELPER: Membuat Hash dari Object Data ---
// Digunakan untuk membandingkan apakah dua kumpulan data identik
function createDataHash(data: any) {
  // 1. Urutkan array agar urutan data tidak mempengaruhi hash
  // Kita urutkan berdasarkan _id
  const sortedData = Array.isArray(data) 
    ? data.sort((a: any, b: any) => (a._id?.toString() > b._id?.toString() ? 1 : -1)) 
    : data;

  // 2. Ubah ke JSON String
  const jsonString = JSON.stringify(sortedData);
  
  // 3. Buat MD5 Hash
  return crypto.createHash('md5').update(jsonString).digest('hex');
}

// ... (resetDatabaseAction TETAP SAMA seperti sebelumnya) ...
export async function resetDatabaseAction() {
    try {
      const session = await auth();
      if (!session || session.user.role !== 'admin') {
        return { success: false, message: 'Akses ditolak!' };
      }
  
      await connectDB();
      const tenant = await requireTenantContext();

      const adminCount = await User.countDocuments({ role: 'admin', tenant_id: tenant.tenantId });
      if (adminCount === 0) {
        return { success: false, message: 'Reset dibatalkan karena akun admin tidak ditemukan.' };
      }

      // Reset hanya data tenant aktif. Koleksi tanpa tenant_id dipertahankan.
      const tenantCollections = [Absensi, DapodikSyncLog, GradeAudit, Nilai, Tugas, Member];
      await Promise.all(tenantCollections.map((model) => model.deleteMany({ tenant_id: tenant.tenantId })));
      await User.deleteMany({ role: { $ne: 'admin' }, tenant_id: tenant.tenantId });

      revalidatePath('/', 'layout');
      return { success: true, message: 'Semua data berhasil dihapus. Akun admin tetap dipertahankan.' };
  
    } catch (error) {
    await logAktivitasSiswa({ aksi: `System Error (${'D:/Js/tugasku/actions/system-actions.ts'}): ${(error as any)?.message || String(error)}`, tipe: 'error' }).catch(() => {});


      console.error(error);
      return { success: false, message: 'Gagal melakukan reset.' };
    }
}


// --- UPDATE: RESTORE DENGAN VALIDASI DUPLIKASI ---
export async function restoreDatabaseAction(formData: FormData) {
  try {
    const session = await auth();
    if (!session || session.user.role !== 'admin') {
      return { success: false, message: 'Akses ditolak!' };
    }

    const file = formData.get('backupFile') as File;
    if (!file) return { success: false, message: 'File backup tidak ditemukan.' };

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    let backupData;
    try {
      const decryptedString = decryptData(buffer);
      backupData = JSON.parse(decryptedString);
    } catch (err) {
      await logAktivitasSiswa({ aksi: `System Error (${'D:/Js/tugasku/actions/system-actions.ts'}): ${(err as any)?.message || String(err)}`, tipe: 'error' }).catch(() => {});
      return { success: false, message: 'Gagal membuka file. File rusak atau kunci enkripsi salah.' };
    }

    if (!backupData.members || !backupData.users) {
        return { success: false, message: 'Format data backup tidak valid.' };
    }

    await connectDB();
    const tenant = await requireTenantContext();
    if (backupData.tenant_id && backupData.tenant_id !== tenant.tenantId) {
      return { success: false, message: 'Backup berasal dari tenant yang berbeda.' };
    }

    const scopeBackupRows = (rows: any[]) => rows.map((row) => ({ ...row, tenant_id: tenant.tenantId }));
    const backupMembers = scopeBackupRows(backupData.members || []);
    const backupTasks = scopeBackupRows(backupData.tugas || []);
    const backupGrades = scopeBackupRows(backupData.nilai || []);
    const backupGradeAudit = scopeBackupRows(backupData.grade_audit || []);
    const backupAttendance = scopeBackupRows(backupData.absensi || []);
    const backupSiswaUsers = (backupData.users || []).filter((u: any) => u.role !== 'admin').map((row: any) => ({ ...row, tenant_id: tenant.tenantId }));

    const currentMembers = await Member.find({ tenant_id: tenant.tenantId }).lean();
    const currentTugas = await Tugas.find({ tenant_id: tenant.tenantId }).lean();
    const currentNilai = await Nilai.find({ tenant_id: tenant.tenantId }).lean();
    const currentGradeAudit = await GradeAudit.find({ tenant_id: tenant.tenantId }).lean();
    const currentAbsensi = await Absensi.find({ tenant_id: tenant.tenantId }).lean();
    const currentSiswaUsers = await User.find({ role: { $ne: 'admin' }, tenant_id: tenant.tenantId }).lean();

    const currentHash = createDataHash({
        m: currentMembers,
        t: currentTugas,
        n: currentNilai,
        ga: currentGradeAudit,
        a: currentAbsensi,
        u: currentSiswaUsers
    });

    const backupHash = createDataHash({
        m: backupMembers,
        t: backupTasks,
        n: backupGrades,
        ga: backupGradeAudit,
        a: backupAttendance,
        u: backupSiswaUsers
    });

    if (currentHash === backupHash) {
        return { 
            success: false,
            message: '⚠️ Data backup SAMA PERSIS dengan database saat ini. Tidak ada perubahan yang dilakukan.' 
        };
    }

    await Absensi.deleteMany({ tenant_id: tenant.tenantId });
    await Nilai.deleteMany({ tenant_id: tenant.tenantId });
    await GradeAudit.deleteMany({ tenant_id: tenant.tenantId });
    await Tugas.deleteMany({ tenant_id: tenant.tenantId });
    await Member.deleteMany({ tenant_id: tenant.tenantId });
    await User.deleteMany({ role: { $ne: 'admin' }, tenant_id: tenant.tenantId });

    if (backupMembers.length) await Member.insertMany(backupMembers);
    if (backupTasks.length) await Tugas.insertMany(backupTasks);
    if (backupGrades.length) await Nilai.insertMany(backupGrades);
    if (backupGradeAudit.length) await GradeAudit.insertMany(backupGradeAudit);
    if (backupAttendance.length) await Absensi.insertMany(backupAttendance);
    if (backupSiswaUsers.length) await User.insertMany(backupSiswaUsers);

    revalidatePath('/');
    return { success: true, message: 'Data berhasil dipulihkan dari file backup!' };

  } catch (error) {
    await logAktivitasSiswa({ aksi: `System Error (${'D:/Js/tugasku/actions/system-actions.ts'}): ${(error as any)?.message || String(error)}`, tipe: 'error' }).catch(() => {});
    return { success: false, message: 'Terjadi kesalahan sistem saat restore.' };
  }
}

// --- AI MODEL SETTINGS ---
export async function getAIModelSettings() {
  try {
    await connectDB();
    const textModelSetting = await SystemSetting.findOne({ key: 'ai_text_model' }).lean() as any;
    const visionModelSetting = await SystemSetting.findOne({ key: 'ai_vision_model' }).lean() as any;
    
    return {
      success: true,
      data: {
        ai_text_model: textModelSetting?.value || 'groq/compound',
        ai_vision_model: visionModelSetting?.value || 'llama-3.2-11b-vision-preview'
      }
    };
  } catch (error) {
    console.error("Error getting AI model settings:", error);
    return { success: false, data: { ai_text_model: 'groq/compound', ai_vision_model: 'llama-3.2-11b-vision-preview' } };
  }
}

export async function updateAIModelSettings(textModel: string, visionModel: string) {
  try {
    const session = await auth();
    if (!session || session.user.role !== 'admin') {
      return { success: false, message: 'Akses ditolak!' };
    }

    await connectDB();
    
    await SystemSetting.findOneAndUpdate(
      { key: 'ai_text_model' },
      { value: textModel || 'groq/compound', updated_at: new Date() },
      { upsert: true, new: true }
    );

    await SystemSetting.findOneAndUpdate(
      { key: 'ai_vision_model' },
      { value: visionModel || 'llama-3.2-11b-vision-preview', updated_at: new Date() },
      { upsert: true, new: true }
    );

    revalidatePath('/admin/settings'); // Or wherever settings is
    return { success: true, message: 'Pengaturan Model AI berhasil disimpan!' };
  } catch (error) {
    console.error("Error updating AI model settings:", error);
    return { success: false, message: 'Gagal menyimpan pengaturan Model AI.' };
  }
}
