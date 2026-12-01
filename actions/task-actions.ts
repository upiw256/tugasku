'use server'

import { connectDB } from '@/lib/db';
import { Tugas, Nilai } from '@/models';
import ExcelJS from 'exceljs';
import { revalidatePath } from 'next/cache';
import { logAktivitasSiswa } from '@/lib/log-aktivitas';
import { sendNewItemPush } from '@/lib/push-notifications';
import { requireTenantContext } from '@/lib/tenant-context';
import { findTenantClassrooms } from '@/lib/tenant-data';
import { getTeacherTaskManagementScope, teacherCanCreateTask, teacherCanManageTask } from '@/lib/teacher-access';


export async function importTasksAction(formData: FormData) {
  await connectDB();
  const tenant = await requireTenantContext();
  if (tenant.role !== 'admin') return { success: false, message: 'Akses ditolak' };
  const file = formData.get('file') as File;

  if (!file) return { success: false, message: 'File tidak ditemukan' };

  try {
    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer as any);

    const worksheet = workbook.getWorksheet(1);
    if (!worksheet) return { success: false, message: 'Sheet excel kosong' };

    let count = 0;
    const promises: Promise<any>[] = [];

    worksheet.eachRow((row, rowNumber) => {
      if (rowNumber === 1) return; // Skip Header

      // Urutan Kolom: Judul, Deskripsi, Deadline, Kelas
      const judul = row.getCell(1).text;
      const deskripsi = row.getCell(2).text;
      const deadlineRaw = row.getCell(3).value;
      const kelasRaw = row.getCell(4).text;

      if (judul && kelasRaw) {
        // Proses Data
        const processRow = async () => {
          // 1. Format Tanggal
          let deadline = new Date();
          if (deadlineRaw instanceof Date) {
            deadline = deadlineRaw;
          } else if (typeof deadlineRaw === 'string') {
            deadline = new Date(deadlineRaw);
          }

          // 2. Format Kelas (Pisahkan koma jika banyak kelas. Contoh: "X 1, X 2")
          // Hasilnya jadi array: ["X 1", "X 2"]
          const listKelas = kelasRaw.includes(',') 
            ? kelasRaw.split(',').map(k => k.trim()) 
            : kelasRaw.trim();

          // 3. Simpan ke DB
          await Tugas.create({
            tenant_id: tenant.tenantId,
            judul,
            deskripsi,
            deadline,
            kelas: listKelas
          });
        };
        promises.push(processRow());
        count++;
      }
    });

    await Promise.all(promises);

    revalidatePath('/admin/tugas');
    return { success: true, message: `Berhasil import ${count} tugas!` };

  } catch (error) {
    await logAktivitasSiswa({ aksi: `System Error (${'D:/Js/tugasku/actions/task-actions.ts'}): ${(error as any)?.message || String(error)}`, tipe: 'error' }).catch(() => {});

    console.error("Error import tugas:", error);
    return { success: false, message: 'Gagal import. Cek format tanggal/kolom excel.' };
  }
}
export async function deleteTaskAction(tugasId: string) {
  try {
    await connectDB();
    const tenant = await requireTenantContext();
    if (tenant.role !== 'admin' && tenant.role !== 'guru') return { success: false, message: 'Akses ditolak' };

    // 1. Hapus Tugasnya
    const task = await Tugas.findOne({ _id: tugasId, tenant_id: tenant.tenantId }).lean();
    if (!task) return { success: false, message: 'Tugas tidak ditemukan' };
    if (tenant.role === 'guru') {
      const scope = await getTeacherTaskManagementScope(tenant.tenantId!, tenant.userId!);
      if (!teacherCanManageTask(scope, task)) return { success: false, message: 'Anda tidak memiliki akses ke tugas ini' };
    }
    await Tugas.findOneAndDelete({ _id: tugasId, tenant_id: tenant.tenantId });

    // 2. Hapus semua nilai siswa yang terkait tugas ini (Biar database bersih)
    await Nilai.deleteMany({ tugas_id: tugasId, tenant_id: tenant.tenantId });

    revalidatePath('/admin/tugas');
    revalidatePath('/guru');
    return { success: true, message: 'Tugas berhasil dihapus' };
  } catch (error) {
    await logAktivitasSiswa({ aksi: `System Error (${'D:/Js/tugasku/actions/task-actions.ts'}): ${(error as any)?.message || String(error)}`, tipe: 'error' }).catch(() => {});

    return { success: false, message: 'Gagal menghapus tugas' };
  }
}
export async function createTaskAction(formData: FormData) {
  try {
    await connectDB();
    const tenant = await requireTenantContext();
    if (tenant.role !== 'admin' && tenant.role !== 'guru') return { success: false, message: 'Akses ditolak' };

    const judul = formData.get('judul') as string;
    const mata_pelajaran = String(formData.get('mata_pelajaran') || '').trim();
    const deskripsi = formData.get('deskripsi') as string;
    const deadlineString = formData.get('deadline') as string;
    const kelasRaw = formData.get('kelas') as string;

    // Validasi sederhana
    if (!judul || !deadlineString || !kelasRaw) {
      return { success: false, message: 'Judul, Deadline, dan Kelas wajib diisi!' };
    }

    const listKelas = kelasRaw.includes(',')
      ? kelasRaw.split(',').map((kelas) => kelas.trim()).filter(Boolean)
      : [kelasRaw.trim()];
    const classrooms = await findTenantClassrooms(tenant.tenantId!, listKelas);
    if (!classrooms?.length || classrooms.length !== listKelas.length) return { success: false, message: 'Pilih kelas yang terdaftar di tenant ini.' };
    if (tenant.role === 'guru') {
      const scope = await getTeacherTaskManagementScope(tenant.tenantId!, tenant.userId!);
      if (!teacherCanCreateTask(scope, listKelas, mata_pelajaran)) return { success: false, message: 'Mapel dan kelas harus sesuai penugasan mengajar Anda.' };
    }

    // 2. Simpan ke Database
    const newTask = await Tugas.create({
      tenant_id: tenant.tenantId,
      judul,
      mata_pelajaran,
      deskripsi,
      deadline: new Date(deadlineString),
      kelas: listKelas,
      classroom_ids: classrooms.map((classroom) => classroom._id),
    });

    await sendNewItemPush({ id: newTask._id.toString(), type: 'tugas', title: newTask.judul, classes: listKelas, tenantId: tenant.tenantId ?? undefined });

    revalidatePath('/admin/tugas');
    revalidatePath('/guru');
    return { success: true, message: 'Berhasil membuat tugas baru!' };

  } catch (error) {
    await logAktivitasSiswa({ aksi: `System Error (${'D:/Js/tugasku/actions/task-actions.ts'}): ${(error as any)?.message || String(error)}`, tipe: 'error' }).catch(() => {});

    console.error("Create task error:", error);
    return { success: false, message: 'Gagal membuat tugas. Cek koneksi server.' };
  }
}

export async function createTaskKelompokAction(formData: FormData) {
  try {
    await connectDB();
    const tenant = await requireTenantContext();
    if (tenant.role !== 'admin') return { success: false, message: 'Akses ditolak' };

    const judul = formData.get('judul') as string;
    const deskripsi = formData.get('deskripsi') as string;
    const deadlineString = formData.get('deadline') as string;
    const kelasRaw = formData.get('kelas') as string;
    const tipe_pengumpulan = formData.get('tipe_pengumpulan') as string || 'online';

    if (!judul || !deadlineString || !kelasRaw) {
      return { success: false, message: 'Judul, Deadline, dan Kelas wajib diisi!' };
    }

    const listKelas = kelasRaw.includes(',') 
      ? kelasRaw.split(',').map(k => k.trim()) 
      : [kelasRaw.trim()];

    const newTugas = await Tugas.create({
      tenant_id: tenant.tenantId,
      judul,
      deskripsi,
      deadline: new Date(deadlineString),
      kelas: listKelas,
      tipe_pengumpulan,
      tipe_tugas: 'kelompok'
    });

    await sendNewItemPush({ id: newTugas._id.toString(), type: 'tugas', title: newTugas.judul, classes: listKelas, tenantId: tenant.tenantId ?? undefined });

    // Ambil semua kelompok yang ada di kelas-kelas tersebut
    // Kita anggap Kelompok sudah direfactor importnya jika butuh.
    // Karena kita tidak impor Kelompok di atas, kita perlu pastikan modelnya jalan.
    const { Kelompok } = await import('@/models');
    
    const groups = await Kelompok.find({ tenant_id: tenant.tenantId, kelas: { $in: listKelas } });
    
    // Siapkan nilai untuk semua anggota grup yang eksis
    if (groups.length > 0) {
      const nilaiPromises: any[] = [];
      groups.forEach((g: any) => {
        g.anggota.forEach((memberId: string) => {
          nilaiPromises.push(
            Nilai.create({
              member_id: memberId,
              tugas_id: newTugas._id,
              tenant_id: tenant.tenantId,
              nilai: 0
            })
          );
        });
      });
      await Promise.all(nilaiPromises);
    }

    revalidatePath('/admin/tugas');
    return { success: true, message: 'Berhasil membuat tugas kelompok!' };
  } catch (error: any) {
    await logAktivitasSiswa({ aksi: `System Error (${'D:/Js/tugasku/actions/task-actions.ts'}): ${(error as any)?.message || String(error)}`, tipe: 'error' }).catch(() => {});

    console.error("Create task kelompok error:", error);
    return { success: false, message: error.message || 'Gagal membuat tugas kelompok.' };
  }
}
