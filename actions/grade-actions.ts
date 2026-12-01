'use server'

import { connectDB } from '@/lib/db';
import { Nilai, Member, Tugas, Kelompok } from '@/models';
import { revalidatePath } from 'next/cache';
import ExcelJS from 'exceljs';
import { logAktivitasSiswa } from '@/lib/log-aktivitas';
import { requireTenantContext } from '@/lib/tenant-context';
import { getTeacherClassroomIds, teacherCanAccessTask, teacherCanAccessTaskClass } from '@/lib/teacher-access';
import { recordGradeAudit } from '@/lib/grade-audit';


export async function submitGradeAction(formData: FormData) {
  try {
    await connectDB();
    const tenant = await requireTenantContext();
    if (tenant.role !== 'admin' && tenant.role !== 'guru') return { success: false, message: 'Akses ditolak' };

    const memberId = formData.get('member_id') as string;
    const tugasId = formData.get('tugas_id') as string;
    const nilaiRaw = Number(formData.get('nilai'));
    const nilaiAngka = Number(nilaiRaw.toFixed(2));

    if (!memberId || !tugasId || !Number.isFinite(nilaiAngka) || nilaiAngka < 0 || nilaiAngka > 100) {
      return { success: false, message: 'Data tidak lengkap' };
    }

    // Cari apakah nilai sudah ada, kalau ada update, kalau belum buat baru (upsert)
    const [tugas, member] = await Promise.all([
      Tugas.findOne({ _id: tugasId, tenant_id: tenant.tenantId }),
      Member.findOne({ _id: memberId, tenant_id: tenant.tenantId }),
    ]);
    if (!tugas) return { success: false, message: 'Tugas tidak ditemukan' };
    if (!member) return { success: false, message: 'Siswa tidak ditemukan' };
    const taskClasses = Array.isArray(tugas.kelas) ? tugas.kelas : [tugas.kelas];
    if (!taskClasses.includes(member.kelas)) return { success: false, message: 'Siswa bukan peserta kelas tugas ini' };
    if (tenant.role === 'guru') {
      const assigned = await getTeacherClassroomIds(tenant.tenantId, tenant.userId);
      if (!teacherCanAccessTaskClass(assigned, member, tugas)) return { success: false, message: 'Anda tidak ditugaskan mengajar kelas siswa ini.' };
    }

    let isKetua = false;
    let targetAnggotaIds = [memberId];

    if (tugas.tipe_tugas === 'kelompok') {
      const kelompok = await Kelompok.findOne({ tugas_id: tugasId, ketua: memberId, tenant_id: tenant.tenantId });
      if (kelompok) {
        isKetua = true;
        targetAnggotaIds = kelompok.anggota;
      }
    }
    const validMembers = await Member.find({ _id: { $in: targetAnggotaIds }, tenant_id: tenant.tenantId, kelas: { $in: taskClasses } }).select('_id kelas classroom_id').lean();
    if (validMembers.length !== targetAnggotaIds.length) return { success: false, message: 'Kelompok memiliki anggota di luar tenant atau kelas tugas.' };
    if (tenant.role === 'guru') {
      const assigned = await getTeacherClassroomIds(tenant.tenantId, tenant.userId);
      if (validMembers.some((item: any) => !teacherCanAccessTaskClass(assigned, item, tugas))) {
        return { success: false, message: 'Anggota kelompok berada di kelas yang tidak ditugaskan kepada Anda.' };
      }
    }
    targetAnggotaIds = validMembers.map((item) => item._id.toString());

    const previousGrades = await Nilai.find({
      tugas_id: tugasId,
      member_id: { $in: targetAnggotaIds },
      tenant_id: tenant.tenantId,
    }).select('member_id nilai').lean();
    const previousByMember = new Map(previousGrades.map((item: any) => [item.member_id.toString(), item.nilai ?? null]));

    // Jika yang dinilai adalah KETUA (pada tugas kelompok), otomatis update semua nilai anggotanya.
    // Jika BUKAN KETUA (atau tugas individu), hanya update nilai individu.
    await Nilai.updateMany(
      { tugas_id: tugasId, member_id: { $in: targetAnggotaIds }, tenant_id: tenant.tenantId },
      { $set: { nilai: nilaiAngka, tanggal_dinilai: new Date() }, $setOnInsert: { tenant_id: tenant.tenantId } },
      { upsert: true }
    );
    await Promise.all(targetAnggotaIds.map((targetMemberId) => recordGradeAudit({
      tenantId: tenant.tenantId,
      actorUserId: tenant.userId,
      actorRole: tenant.role as 'admin' | 'guru',
      taskId: tugasId,
      memberId: targetMemberId,
      before: previousByMember.get(targetMemberId) ?? null,
      after: nilaiAngka,
      source: 'server_action',
    })));

    // Refresh halaman agar tabel nilai terupdate
    revalidatePath(`/admin/siswa/${memberId}/nilai`);
    
    return { success: true, message: 'Nilai berhasil disimpan!' };
  } catch (error) {
    await logAktivitasSiswa({ aksi: `System Error (${'D:/Js/tugasku/actions/grade-actions.ts'}): ${(error as any)?.message || String(error)}`, tipe: 'error' }).catch(() => {});

    console.error("Grade error:", error);
    return { success: false, message: 'Gagal menyimpan nilai.' };
  }
}
export async function deleteGradeAction(gradeId: string, memberId: string) {
  try {
    await connectDB();
    const tenant = await requireTenantContext();
    if (tenant.role !== 'admin' && tenant.role !== 'guru') return { success: false, message: 'Akses ditolak' };

    const grade = await Nilai.findOne({ _id: gradeId, tenant_id: tenant.tenantId }).select('member_id tugas_id nilai').lean();
    if (!grade) return { success: false, message: 'Nilai tidak ditemukan' };
    if (String(grade.member_id) !== memberId) return { success: false, message: 'Data siswa tidak sesuai dengan nilai.' };
    if (tenant.role === 'guru') {
      const [member, task] = await Promise.all([
        Member.findOne({ _id: grade.member_id, tenant_id: tenant.tenantId }).select('kelas classroom_id').lean(),
        Tugas.findOne({ _id: grade.tugas_id, tenant_id: tenant.tenantId }).select('kelas classroom_ids').lean(),
      ]);
      if (!member || !task || !(await teacherCanAccessTaskClass(await getTeacherClassroomIds(tenant.tenantId, tenant.userId), member, task))) {
        return { success: false, message: 'Anda tidak ditugaskan mengajar kelas siswa ini.' };
      }
    }
    await Nilai.deleteOne({ _id: gradeId, tenant_id: tenant.tenantId });
    await recordGradeAudit({
      tenantId: tenant.tenantId,
      actorUserId: tenant.userId,
      actorRole: tenant.role as 'admin' | 'guru',
      taskId: String(grade.tugas_id),
      memberId,
      before: grade.nilai ?? null,
      after: null,
      source: 'server_action',
    });

    revalidatePath(`/admin/siswa/${memberId}/nilai`);
    return { success: true, message: 'Nilai berhasil dihapus' };
  } catch (error) {
    await logAktivitasSiswa({ aksi: `System Error (${'D:/Js/tugasku/actions/grade-actions.ts'}): ${(error as any)?.message || String(error)}`, tipe: 'error' }).catch(() => {});

    return { success: false, message: 'Gagal menghapus nilai' };
  }
}

export async function importOfflineGradesAction(tugasId: string, formData: FormData) {
  try {
    await connectDB();
    const tenant = await requireTenantContext();
    if (tenant.role !== 'admin' && tenant.role !== 'guru') return { success: false, message: 'Akses ditolak' };

    const task = await Tugas.findOne({ _id: tugasId, tenant_id: tenant.tenantId });
    if (!task) return { success: false, message: 'Tugas tidak ditemukan' };
    if (tenant.role === 'guru' && !(await teacherCanAccessTask(tenant.tenantId, tenant.userId, task))) {
      return { success: false, message: 'Anda tidak ditugaskan mengajar kelas tugas ini.' };
    }
    
    const file = formData.get('file') as File;
    if (!file) return { success: false, message: 'File tidak ditemukan' };

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer as any);

    const worksheet = workbook.getWorksheet(1);
    if (!worksheet) return { success: false, message: 'Sheet excel kosong' };

    let count = 0;
    const promises: Promise<any>[] = [];
    const assigned = tenant.role === 'guru'
      ? await getTeacherClassroomIds(tenant.tenantId, tenant.userId)
      : null;

    worksheet.eachRow((row, rowNumber) => {
      if (rowNumber === 1) return; // Skip Header

      const nis = row.getCell(1).value?.toString() || '';
      const nilaiRaw = row.getCell(3).value;
      const nilaiNum = Number(Number(nilaiRaw).toFixed(2));

      if (nis && !isNaN(nilaiNum)) {
        const processRow = async () => {
          // Cari member_id berdasarkan NIS
          const member = await Member.findOne({ nis, tenant_id: tenant.tenantId });
          const taskClasses = Array.isArray(task.kelas) ? task.kelas : [task.kelas];
          const authorized = member && taskClasses.includes(member.kelas) && (tenant.role !== 'guru' || teacherCanAccessTaskClass(assigned!, member, task));
          if (authorized && nilaiNum >= 0 && nilaiNum <= 100) {
            const previous = await Nilai.findOne({ member_id: member._id, tugas_id: tugasId, tenant_id: tenant.tenantId }).select('nilai').lean();
            await Nilai.findOneAndUpdate(
              { member_id: member._id, tugas_id: tugasId, tenant_id: tenant.tenantId },
              { nilai: nilaiNum, tanggal_dinilai: new Date(), tenant_id: tenant.tenantId },
              { upsert: true }
            );
            await recordGradeAudit({
              tenantId: tenant.tenantId,
              actorUserId: tenant.userId,
              actorRole: tenant.role as 'admin' | 'guru',
              taskId: tugasId,
              memberId: member._id.toString(),
              before: previous?.nilai ?? null,
              after: nilaiNum,
              source: 'offline_import',
            });
            count++;
          }
        };
        promises.push(processRow());
      }
    });

    await Promise.all(promises);

    revalidatePath(`/admin/tugas/${tugasId}/pengumpulan`);
    return { success: true, message: `Sukses! Berhasil mengimpor ${count} nilai.` };
  } catch (error) {
    await logAktivitasSiswa({ aksi: `System Error (${'D:/Js/tugasku/actions/grade-actions.ts'}): ${(error as any)?.message || String(error)}`, tipe: 'error' }).catch(() => {});

    console.error("Error import nilai:", error);
    return { success: false, message: 'Gagal mengimpor nilai. Cek format file.' };
  }
}
