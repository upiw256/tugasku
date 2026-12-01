// actions/academic-actions.ts
'use server'

import { connectDB } from '@/lib/db';
import { Tugas, Nilai, Kelompok } from '@/models';
import { revalidatePath } from 'next/cache';
import { LogTugas } from '@/models';
import { logAktivitasSiswa } from '@/lib/log-aktivitas';
import { sendNewItemPush } from '@/lib/push-notifications';
import { requireTenantContext } from '@/lib/tenant-context';
import { findTenantClassrooms, extractClassroomNames } from '@/lib/tenant-data';
import { getTeacherClassroomIds, teacherCanAccessTaskClass, getTeacherTaskManagementScope, teacherCanCreateTask, teacherCanManageTask } from '@/lib/teacher-access';
import { recordGradeAudit } from '@/lib/grade-audit';


export async function createTugasAction(formData: FormData) {
  try {
    const tenant = await requireTenantContext();
    if (tenant.role !== 'admin') return { success: false, message: 'Unauthorized' };

    const judul = formData.get('judul');
    const mata_pelajaran = String(formData.get('mata_pelajaran') || '').trim();
    const deskripsi = formData.get('deskripsi');
    const deadline = formData.get('deadline');
    const kelas = formData.get('kelas');
    
    // AMBIL DATA TIPE
    const tipe_pengumpulan = formData.get('tipe_pengumpulan') || 'online';

    await connectDB();
    const classrooms = await findTenantClassrooms(tenant.tenantId!, kelas);
    if (!classrooms?.length) return { success: false, message: 'Pilih kelas yang terdaftar di tenant ini.' };

    const newTask = await Tugas.create({
      tenant_id: tenant.tenantId,
      judul,
      mata_pelajaran,
      deskripsi,
      deadline: new Date(deadline as string),
      kelas,
      classroom_ids: classrooms.map((classroom) => classroom._id),
      tipe_pengumpulan // Simpan ke DB
    });

    await sendNewItemPush({ id: newTask._id.toString(), type: 'tugas', title: String(judul), classes: extractClassroomNames(kelas), tenantId: tenant.tenantId! });

    revalidatePath('/admin/tugas');
    revalidatePath('/siswa/tugas');
    return { success: true, message: 'Tugas berhasil dibuat!' };

  } catch (error) {
    await logAktivitasSiswa({ aksi: `System Error (${'D:/Js/tugasku/actions/academic-actions.ts'}): ${(error as any)?.message || String(error)}`, tipe: 'error' }).catch(() => {});

    return { success: false, message: 'Gagal membuat tugas.' };
  }
}
// --- ACTION BARU: UPDATE TUGAS ---
export async function updateTugasAction(formData: FormData) {
  try {
    const tenant = await requireTenantContext();
    if (tenant.role !== 'admin' && tenant.role !== 'guru') {
      return { success: false, message: 'Unauthorized: Akses ditolak.' };
    }

    const id = formData.get('id');
    const judul = formData.get('judul');
    const mata_pelajaran = String(formData.get('mata_pelajaran') || '').trim();
    const deskripsi = formData.get('deskripsi');
    const deadline = formData.get('deadline');
    const tipe_pengumpulan = formData.get('tipe_pengumpulan');
    
    // Ambil array kelas
    const kelas = formData.getAll('kelas'); 

    if (!id || !judul || !deadline) {
        return { success: false, message: 'Judul dan Deadline wajib diisi.' };
    }

    if (kelas.length === 0) {
        return { success: false, message: 'Pilih minimal satu kelas target.' };
    }

    await connectDB();
    const classrooms = await findTenantClassrooms(tenant.tenantId!, kelas);
    if (!classrooms?.length) return { success: false, message: 'Pilih kelas yang terdaftar di tenant ini.' };

    if (tenant.role === 'guru') {
      const scope = await getTeacherTaskManagementScope(tenant.tenantId!, tenant.userId!);
      const existingTask = await Tugas.findOne({ _id: id, tenant_id: tenant.tenantId }).lean();
      if (!existingTask || !teacherCanManageTask(scope, existingTask)) return { success: false, message: 'Anda tidak memiliki akses ke tugas ini.' };
      if (!teacherCanCreateTask(scope, classrooms.map((classroom) => classroom.nama), mata_pelajaran)) {
        return { success: false, message: 'Mapel dan kelas harus sesuai penugasan mengajar Anda.' };
      }
    }

    // Gunakan strict: false agar update tipe_pengumpulan pasti masuk
    const updated = await Tugas.findOneAndUpdate(
        { _id: id, tenant_id: tenant.tenantId },
        {
          judul,
          mata_pelajaran,
          deskripsi,
          deadline: new Date(deadline as string),
          kelas: kelas,
          classroom_ids: classrooms.map((classroom) => classroom._id),
          tipe_pengumpulan: tipe_pengumpulan 
        },
        { 
            new: true, 
            strict: false // 🔥 Penyelamat: Memaksa simpan data meskipun Schema cache bermasalah
        } 
    );
    if (!updated) return { success: false, message: 'Tugas tidak ditemukan.' };

    revalidatePath('/admin/tugas');         
    revalidatePath('/guru');
    revalidatePath(`/admin/tugas/${id}`);   
    revalidatePath('/siswa/tugas');         

    return { success: true, message: 'Tugas berhasil diperbarui!' };

  } catch (error) {
    await logAktivitasSiswa({ aksi: `System Error (${'D:/Js/tugasku/actions/academic-actions.ts'}): ${(error as any)?.message || String(error)}`, tipe: 'error' }).catch(() => {});

    console.error("Error updateTugas:", error);
    return { success: false, message: 'Terjadi kesalahan saat mengupdate tugas.' };
  }
}

export async function deleteTugasAction(tugasId: string) {
  try {
    const tenant = await requireTenantContext();
    if (tenant.role !== 'admin') {
      return { success: false, message: 'Unauthorized' };
    }

    if (!tugasId) return { success: false, message: 'ID tugas wajib diisi.' };

    await connectDB();
    const deletedTask = await Tugas.findOneAndDelete({ _id: tugasId, tenant_id: tenant.tenantId });
    if (!deletedTask) return { success: false, message: 'Tugas tidak ditemukan.' };

    await Promise.all([
      Nilai.deleteMany({ tugas_id: tugasId, tenant_id: tenant.tenantId }),
      Kelompok.deleteMany({ tugas_id: tugasId, tenant_id: tenant.tenantId }),
    ]);
    revalidatePath('/admin/tugas');
    revalidatePath('/siswa/tugas');
    return { success: true, message: 'Tugas berhasil dihapus.' };
  } catch (error) {
    await logAktivitasSiswa({ aksi: `System Error (academic-actions.deleteTugasAction): ${(error as any)?.message || String(error)}`, tipe: 'error' }).catch(() => {});
    return { success: false, message: 'Gagal menghapus tugas.' };
  }
}

export async function inputNilaiAction(memberId: string, tugasId: string, nilai: number) {
  try {
    const tenant = await requireTenantContext();
    if (tenant.role !== 'admin' && tenant.role !== 'guru') {
      return { success: false, message: 'Unauthorized' };
    }

    if (!memberId || !tugasId || !Number.isFinite(nilai) || nilai < 0 || nilai > 100) {
      return { success: false, message: 'Data nilai tidak valid.' };
    }

    await connectDB();
    const { Member } = await import('@/models');
    const [member, tugas] = await Promise.all([
      Member.findOne({ _id: memberId, tenant_id: tenant.tenantId }),
      Tugas.findOne({ _id: tugasId, tenant_id: tenant.tenantId }),
    ]);
    if (!member || !tugas) {
      return { success: false, message: 'Siswa atau tugas tidak ditemukan.' };
    }
    if (!member.classroom_id || !tugas.classroom_ids?.some((id: any) => id.toString() === member.classroom_id.toString())) {
      return { success: false, message: 'Siswa bukan anggota kelas tujuan tugas.' };
    }
    if (tenant.role === 'guru') {
      const assigned = await getTeacherClassroomIds(tenant.tenantId, tenant.userId);
      if (!teacherCanAccessTaskClass(assigned, member, tugas)) {
        return { success: false, message: 'Anda tidak ditugaskan mengajar kelas siswa ini.' };
      }
    }

    const previous = await Nilai.findOne({ member_id: memberId, tugas_id: tugasId, tenant_id: tenant.tenantId })
      .select('nilai').lean();

    await Nilai.findOneAndUpdate(
      { member_id: memberId, tugas_id: tugasId, tenant_id: tenant.tenantId },
      { $set: { nilai, tanggal_dinilai: new Date() }, $setOnInsert: { tenant_id: tenant.tenantId } },
      { upsert: true, new: true, setDefaultsOnInsert: true },
    );
    await recordGradeAudit({
      tenantId: tenant.tenantId,
      actorUserId: tenant.userId,
      actorRole: tenant.role as 'admin' | 'guru',
      taskId: tugasId,
      memberId,
      before: previous?.nilai ?? null,
      after: nilai,
      source: 'server_action',
    });

    revalidatePath(`/admin/siswa/${memberId}/nilai`);
    revalidatePath(`/admin/tugas/${tugasId}/pengumpulan`);
    revalidatePath('/siswa/tugas');
    return { success: true, message: 'Nilai berhasil disimpan.' };
  } catch (error) {
    await logAktivitasSiswa({ aksi: `System Error (academic-actions.inputNilaiAction): ${(error as any)?.message || String(error)}`, tipe: 'error' }).catch(() => {});
    return { success: false, message: 'Gagal menyimpan nilai.' };
  }
}
