'use server'

import { connectDB } from '@/lib/db';
import { Classroom, Member, User, Nilai } from '@/models';
import ExcelJS from 'exceljs';
import md5 from 'md5';
import { revalidatePath } from 'next/cache';
import { logAktivitasSiswa } from '@/lib/log-aktivitas';
import { requireTenantContext } from '@/lib/tenant-context';
import { findTenantClassroom } from '@/lib/tenant-data';
import { getTeacherClassroomIds } from '@/lib/teacher-access';

const STUDENTS_PAGE_SIZE = 10;

async function teacherCanManageMember(tenantId: string, teacherUserId: string, memberId: string) {
  const assignedClassroomIds = await getTeacherClassroomIds(tenantId, teacherUserId);
  if (!assignedClassroomIds.size) return false;

  const member = await Member.findOne({ _id: memberId, tenant_id: tenantId }).select('classroom_id kelas').lean();
  if (!member) return false;
  if (member.classroom_id) return assignedClassroomIds.has(member.classroom_id.toString());

  const assignedClassrooms = await Classroom.find({ tenant_id: tenantId, _id: { $in: [...assignedClassroomIds] } }).select('nama').lean();
  return assignedClassrooms.some((classroom) => classroom.nama === member.kelas);
}

export async function getStudentsPageAction(query: string, kelas: string, page: number) {
  const tenant = await requireTenantContext();
  if (tenant.role !== 'admin') {
    return { success: false as const, students: [], totalPages: 0 };
  }

  await connectDB();
  const filter: Record<string, any> = { tenant_id: tenant.tenantId };
  if (query) filter.nama_lengkap = { $regex: query, $options: 'i' };
  if (kelas) filter.kelas = kelas;

  const safePage = Math.max(1, Math.floor(page));
  const [students, totalStudents] = await Promise.all([
    Member.find(filter)
      .sort({ kelas: 1, nama_lengkap: 1 })
      .skip((safePage - 1) * STUDENTS_PAGE_SIZE)
      .limit(STUDENTS_PAGE_SIZE)
      .lean(),
    Member.countDocuments(filter),
  ]);

  return {
    success: true as const,
    students: students.map((student: any) => ({
      _id: student._id.toString(),
      nis: student.nis,
      nama_lengkap: student.nama_lengkap,
      kelas: student.kelas,
      jenis_kelamin: student.jenis_kelamin,
      poin_keaktifan: student.poin_keaktifan || 0,
    })),
    totalPages: Math.ceil(totalStudents / STUDENTS_PAGE_SIZE),
  };
}


// Interface untuk tipe data kembalian
type ActionState = {
  success: boolean;
  message: string;
};

export async function importStudentsAction(formData: FormData): Promise<ActionState> {
  const tenant = await requireTenantContext();
  if (tenant.role !== 'admin') return { success: false, message: 'Akses ditolak.' };
  await connectDB();
  
  const file = formData.get('file') as File;
  if (!file) return { success: false, message: 'File tidak ditemukan' };

  try {
    // Ubah file jadi buffer agar bisa dibaca ExcelJS
    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer as any);

    const worksheet = workbook.getWorksheet(1); // Ambil sheet pertama
    if (!worksheet) return { success: false, message: 'Sheet excel kosong atau rusak' };

    let count = 0;
    const promises: Promise<any>[] = [];

    // Baca baris per baris (mulai baris 2, karena baris 1 itu Header)
    worksheet.eachRow((row, rowNumber) => {
      if (rowNumber === 1) return; 

      // Ambil data kolom (Pastikan urutannya di Excel nanti: NIS, Nama, Kelas, Jenis Kelamin, Email, Password)
      // getCell(1) artinya kolom A, getCell(2) kolom B, dst.
      const nisRaw = row.getCell(1).value; 
      const namaRaw = row.getCell(2).value;
      const kelasRaw = row.getCell(3).value;
      const jenisKelaminRaw = row.getCell(4).value;
      const emailRaw = row.getCell(5).value;
      const passRaw = row.getCell(6).value;

      // Konversi ke string aman
      const nis = nisRaw?.toString() || '';
      const nama = namaRaw?.toString() || '';
      const kelas = kelasRaw?.toString() || '';
      const jenis_kelamin = jenisKelaminRaw?.toString() || '';
      const email = emailRaw?.toString() || '';
      const pass = passRaw?.toString() || '';

      if (nis && nama) {
        const processRow = async () => {
          const classroom = await findTenantClassroom(tenant.tenantId!, kelas);
          if (!classroom) throw new Error(`Kelas '${kelas}' belum terdaftar di tenant ini.`);

          // 1. Simpan/Update Data Siswa (Member)
          const newMember = await Member.findOneAndUpdate(
            { nis, tenant_id: tenant.tenantId },
            { $set: { nama_lengkap: nama, kelas, classroom_id: classroom._id, jenis_kelamin }, $setOnInsert: { tenant_id: tenant.tenantId } },
            { upsert: true, new: true } // Buat baru jika belum ada
          );

          // 2. Simpan/Update Akun Login (User)
          await User.findOneAndUpdate(
            { user: email || `${nis}@siswa.com`, tenant_id: tenant.tenantId }, // Username global tetap dicegah indeks unik bila sudah dipakai tenant lain.
            { 
              $set: { password: md5(pass || '123456'), role: 'siswa', member_id: newMember._id },
              $setOnInsert: { tenant_id: tenant.tenantId },
            },
            { upsert: true }
          );
        };
        promises.push(processRow());
        count++;
      }
    });

    // Tunggu semua proses selesai
    await Promise.all(promises);

    // Refresh halaman agar data terbaru muncul
    revalidatePath('/admin/siswa');
    return { success: true, message: `Sukses! Berhasil memproses ${count} data siswa.` };

  } catch (error) {
    await logAktivitasSiswa({ aksi: `System Error (${'D:/Js/tugasku/actions/admin-actions.ts'}): ${(error as any)?.message || String(error)}`, tipe: 'error' }).catch(() => {});

    console.error("Error import:", error);
    return { success: false, message: 'Gagal import data. Cek format excel Anda.' };
  }
}
export async function resetPasswordAction(memberId: string) {
  try {
    const tenant = await requireTenantContext();
    if (tenant.role !== 'admin' && tenant.role !== 'guru') return { success: false, message: 'Akses ditolak.' };
    await connectDB();
    if (tenant.role === 'guru' && !(await teacherCanManageMember(tenant.tenantId, tenant.userId, memberId))) {
      return { success: false, message: 'Siswa ini bukan siswa yang Anda ajar.' };
    }

    // 1. Reset password user yang terhubung dengan member_id ini
    const defaultPassword = md5('123456');

    const updatedUser = await User.findOneAndUpdate(
      { member_id: memberId, tenant_id: tenant.tenantId },
      { password: defaultPassword },
      { new: true }
    );

    if (!updatedUser) {
      return { success: false, message: 'Akun user tidak ditemukan untuk siswa ini.' };
    }

    // 2. Refresh halaman agar UI update (opsional, tapi bagus untuk konsistensi)
    revalidatePath('/admin/siswa');
    revalidatePath('/guru');

    return { success: true, message: 'Password berhasil direset menjadi: 123456' };
  } catch (error) {
    await logAktivitasSiswa({ aksi: `System Error (${'D:/Js/tugasku/actions/admin-actions.ts'}): ${(error as any)?.message || String(error)}`, tipe: 'error' }).catch(() => {});

    console.error("Reset error:", error);
    return { success: false, message: 'Gagal mereset password.' };
  }
}
export async function deleteStudentAction(memberId: string) {
  try {
    const tenant = await requireTenantContext();
    if (tenant.role !== 'admin') return { success: false, message: 'Akses ditolak.' };
    await connectDB();
    
    // Hapus data member
    const member = await Member.findOneAndDelete({ _id: memberId, tenant_id: tenant.tenantId });
    if (!member) return { success: false, message: 'Siswa tidak ditemukan.' };
    
    // Hapus user login terkait
    await User.findOneAndDelete({ member_id: memberId, tenant_id: tenant.tenantId });
    
    // Opsional: Hapus nilai-nilai siswa tersebut agar database bersih
    await Nilai.deleteMany({ member_id: memberId, tenant_id: tenant.tenantId });

    revalidatePath('/admin/siswa');
    return { success: true, message: 'Data siswa berhasil dihapus' };
  } catch (error) {
    await logAktivitasSiswa({ aksi: `System Error (${'D:/Js/tugasku/actions/admin-actions.ts'}): ${(error as any)?.message || String(error)}`, tipe: 'error' }).catch(() => {});

    return { success: false, message: 'Gagal menghapus siswa' };
  }
}
export async function updateStudentAction(memberId: string, formData: FormData) {
  try {
    const tenant = await requireTenantContext();
    if (tenant.role !== 'admin') return { success: false, message: 'Akses ditolak.' };
    await connectDB();
    
    const nama = formData.get('nama') as string;
    const nis = formData.get('nis') as string;
    const kelas = formData.get('kelas') as string;
    const jenis_kelamin = formData.get('jenis_kelamin') as string;

    const classroom = await findTenantClassroom(tenant.tenantId!, kelas);
    if (!classroom) return { success: false, message: `Kelas '${kelas}' belum terdaftar.` };

    // Update Member
    const updated = await Member.findOneAndUpdate({ _id: memberId, tenant_id: tenant.tenantId }, {
      nama_lengkap: nama,
      nis: nis,
      kelas: kelas,
      classroom_id: classroom._id,
      jenis_kelamin: jenis_kelamin
    });
    if (!updated) return { success: false, message: 'Siswa tidak ditemukan.' };

    // Update User (Jika NIS berubah, username login juga bisa diupdate jika mau, tapi opsional)
    // Di sini kita update member saja cukup.

    revalidatePath('/admin/siswa');
    return { success: true, message: 'Data siswa berhasil diupdate' };
  } catch (error) {
    await logAktivitasSiswa({ aksi: `System Error (${'D:/Js/tugasku/actions/admin-actions.ts'}): ${(error as any)?.message || String(error)}`, tipe: 'error' }).catch(() => {});

    return { success: false, message: 'Gagal mengupdate data' };
  }
}
export async function createStudentAction(formData: FormData) {
  try {
    const tenant = await requireTenantContext();
    if (tenant.role !== 'admin') return { success: false, message: 'Akses ditolak.' };
    await connectDB();
    
    const nis = formData.get('nis') as string;
    const nama = formData.get('nama') as string;
    const kelas = formData.get('kelas') as string;
    const jenis_kelamin = formData.get('jenis_kelamin') as string;

    // Cek apakah NIS sudah terdaftar
    const existingMember = await Member.findOne({ nis, tenant_id: tenant.tenantId });
    if (existingMember) {
      return { success: false, message: 'Gagal: NIS sudah terdaftar.' };
    }

    const classroom = await findTenantClassroom(tenant.tenantId!, kelas);
    if (!classroom) return { success: false, message: `Kelas '${kelas}' belum terdaftar.` };

    // 1. Buat Member Baru
    const newMember = await Member.create({
      tenant_id: tenant.tenantId,
      nis,
      nama_lengkap: nama,
      kelas,
      classroom_id: classroom._id,
      jenis_kelamin
    });

    // 2. Buat User Login Otomatis
    // Default email: nis@siswa.com
    // Default password: 123456
    await User.create({
      user: `${nis}@siswa.com`,
      password: md5('123456'), 
      role: 'siswa',
      tenant_id: tenant.tenantId,
      member_id: newMember._id
    });

    revalidatePath('/admin/siswa');
    return { success: true, message: 'Berhasil menambah siswa baru!' };
  } catch (error) {
    await logAktivitasSiswa({ aksi: `System Error (${'D:/Js/tugasku/actions/admin-actions.ts'}): ${(error as any)?.message || String(error)}`, tipe: 'error' }).catch(() => {});

    console.error(error);
    return { success: false, message: 'Terjadi kesalahan server.' };
  }
}

export async function addActivityPoint(memberId: string, points: number = 5): Promise<ActionState> {
  try {
    const tenant = await requireTenantContext();
    if (tenant.role !== 'admin' && tenant.role !== 'guru') return { success: false, message: 'Akses ditolak.' };
    if (tenant.role === 'guru' && ![5, 10, -5, -10].includes(points)) return { success: false, message: 'Pilihan poin tidak valid.' };
    await connectDB();
    if (tenant.role === 'guru' && !(await teacherCanManageMember(tenant.tenantId, tenant.userId, memberId))) {
      return { success: false, message: 'Siswa ini bukan siswa yang Anda ajar.' };
    }
    const updated = await Member.findOneAndUpdate({ _id: memberId, tenant_id: tenant.tenantId }, {
      $inc: { poin_keaktifan: points }
    });
    if (!updated) return { success: false, message: 'Siswa tidak ditemukan.' };
    revalidatePath('/admin/siswa');
    revalidatePath('/admin/leaderboard');
    revalidatePath('/guru');
    return { success: true, message: `Berhasil menambah ${points} poin keaktifan!` };
  } catch (error) {
    await logAktivitasSiswa({ aksi: `System Error (${'D:/Js/tugasku/actions/admin-actions.ts'}): ${(error as any)?.message || String(error)}`, tipe: 'error' }).catch(() => {});

    return { success: false, message: 'Gagal menambah poin keaktifan.' };
  }
}
