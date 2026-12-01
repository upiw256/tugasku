'use server'

import { connectDB } from '@/lib/db';
import { Classroom, Kelompok, Member } from '@/models';
import { revalidatePath } from 'next/cache';
import { logAktivitasSiswa } from '@/lib/log-aktivitas';
import { auth } from '@/lib/auth';
import { requireTenantContext } from '@/lib/tenant-context';
import { getTeacherClassroomIds } from '@/lib/teacher-access';

async function teacherCanAccessClass(tenantId: string, teacherUserId: string, className: string) {
  const classroomIds = await getTeacherClassroomIds(tenantId, teacherUserId);
  if (!classroomIds.size) return false;
  return Boolean(await Classroom.exists({ tenant_id: tenantId, _id: { $in: [...classroomIds] }, nama: className }));
}


export async function createKelompokAction(formData: FormData) {
  try {
    const session = await auth();
    const tenant = await requireTenantContext();
    if (!session || (tenant.role !== 'admin' && tenant.role !== 'guru')) return { success: false, message: 'Unauthorized' };
    await connectDB();
    
    const kelas = formData.get('kelas') as string;
    const kelompokDataStr = formData.get('kelompok_data') as string;

    if (!kelas || !kelompokDataStr) {
      return { success: false, message: 'Semua field wajib diisi' };
    }
    if (tenant.role === 'guru' && !(await teacherCanAccessClass(tenant.tenantId, tenant.userId, kelas))) {
      return { success: false, message: 'Anda tidak memiliki penugasan pada kelas ini.' };
    }

    const kelompokData = JSON.parse(kelompokDataStr); // Ekspektasi: [{ nama: "Kelompok 1", anggota: ["id1", "id2"] }]

    if (kelompokData.length === 0) {
      return { success: false, message: 'Kamu harus membuat minimal satu kelompok' };
    }

    const memberIds = [...new Set(kelompokData.flatMap((group: any) => [...(group.anggota || []), ...(group.ketua ? [group.ketua] : [])]))];
    const members = await Member.find({ _id: { $in: memberIds }, tenant_id: tenant.tenantId, kelas }).select('_id').lean();
    if (members.length !== memberIds.length) return { success: false, message: 'Anggota kelompok harus dari kelas dan tenant aktif.' };

    // Hindari duplikasi jika admin sengaja buat lagi? Atau kita Replace/Delete yang lama?
    // Untuk saat ini kita hapus Kelompok yang lama untuk kelas tersebut biar tidak berlipat ganda
    await Kelompok.deleteMany({ kelas, tenant_id: tenant.tenantId, tugas_id: { $exists: false } });

    // Buat Kelompok baru
    const kelompokPromises = kelompokData.map(async (k: any) => {
      // Simpan record Kelompok
      return Kelompok.create({
        nama_kelompok: k.nama,
        kelas,
        ketua: k.ketua,
        anggota: k.anggota
        , tenant_id: tenant.tenantId
      });
    });

    await Promise.all(kelompokPromises);

    revalidatePath('/admin/tugas-kelompok');
    revalidatePath('/guru');
    return { success: true, message: 'Kelompok berhasil di-generate dan disimpan!' };
  } catch (error: any) {
    await logAktivitasSiswa({ aksi: `System Error (${'D:/Js/tugasku/actions/kelompok-actions.ts'}): ${(error as any)?.message || String(error)}`, tipe: 'error' }).catch(() => {});

    console.error('Create Kelompok Error:', error);
    return { success: false, message: error.message || 'Gagal menyimpan kelompok' };
  }
}

export async function moveMemberAction(memberId: string, fromGroupId: string, toGroupId: string) {
  try {
    const session = await auth();
    const tenant = await requireTenantContext();
    if (!session || (tenant.role !== 'admin' && tenant.role !== 'guru')) return { success: false, message: 'Unauthorized' };
    await connectDB();
    
    const fromGroup = await Kelompok.findOne({ _id: fromGroupId, tenant_id: tenant.tenantId });
    if (!fromGroup) return { success: false, message: 'Kelompok asal tidak ditemukan' };
    const toGroup = await Kelompok.findOne({ _id: toGroupId, tenant_id: tenant.tenantId });
    if (!toGroup) return { success: false, message: 'Kelompok tujuan tidak ditemukan' };
    if (fromGroup.kelas !== toGroup.kelas || String(fromGroup.tugas_id || '') !== String(toGroup.tugas_id || '')) {
      return { success: false, message: 'Siswa dan kelompok tujuan tidak berada pada konteks kelas/tugas yang sama.' };
    }
    if (tenant.role === 'guru' && !(await teacherCanAccessClass(tenant.tenantId, tenant.userId, fromGroup.kelas))) {
      return { success: false, message: 'Anda tidak memiliki penugasan pada kelas ini.' };
    }
    if (!fromGroup.anggota.some((id: any) => id.toString() === memberId)) return { success: false, message: 'Siswa bukan anggota kelompok asal' };
    const member = await Member.findOne({ _id: memberId, tenant_id: tenant.tenantId, kelas: toGroup.kelas }).select('_id').lean();
    if (!member) return { success: false, message: 'Siswa tidak berada pada kelas tujuan.' };
    
    // Hapus dari grup asal setelah kelompok tujuan dan siswanya lolos validasi.
    fromGroup.anggota = fromGroup.anggota.filter((id: any) => id.toString() !== memberId);
    if (fromGroup.ketua && fromGroup.ketua.toString() === memberId) {
       fromGroup.ketua = fromGroup.anggota[0] || null;
    }
    await fromGroup.save();

    // Tambah ke grup tujuan
    if (!toGroup.anggota.some((id: any) => id.toString() === memberId)) toGroup.anggota.push(memberId);
    if (!toGroup.ketua) {
       toGroup.ketua = memberId;
    }
    await toGroup.save();

    revalidatePath('/admin/tugas-kelompok');
    revalidatePath('/guru');
    
    return { success: true, message: 'Berhasil memindahkan anggota' };
  } catch (error: any) {
    await logAktivitasSiswa({ aksi: `System Error (${'D:/Js/tugasku/actions/kelompok-actions.ts'}): ${(error as any)?.message || String(error)}`, tipe: 'error' }).catch(() => {});

    console.error('Move Member Error:', error);
    return { success: false, message: error.message || 'Gagal memindahkan anggota' };
  }
}

export async function setKetuaAction(groupId: string, memberId: string) {
  try {
    const session = await auth();
    const tenant = await requireTenantContext();
    if (!session || (tenant.role !== 'admin' && tenant.role !== 'guru')) return { success: false, message: 'Unauthorized' };
    await connectDB();
    
    const group = await Kelompok.findOne({ _id: groupId, tenant_id: tenant.tenantId });
    if (!group) return { success: false, message: 'Kelompok tidak ditemukan' };
    if (tenant.role === 'guru' && !(await teacherCanAccessClass(tenant.tenantId, tenant.userId, group.kelas))) {
      return { success: false, message: 'Anda tidak memiliki penugasan pada kelas ini.' };
    }
    const member = await Member.findOne({ _id: memberId, tenant_id: tenant.tenantId, kelas: group.kelas }).select('_id').lean();
    if (!member || !group.anggota.some((id: any) => id.toString() === memberId)) return { success: false, message: 'Ketua harus anggota kelompok pada tenant ini.' };
    
    group.ketua = memberId;
    await group.save();
    
    revalidatePath('/admin/tugas-kelompok');
    revalidatePath('/guru');
    
    return { success: true, message: 'Berhasil mengubah ketua' };
  } catch (error: any) {
    await logAktivitasSiswa({ aksi: `System Error (${'D:/Js/tugasku/actions/kelompok-actions.ts'}): ${(error as any)?.message || String(error)}`, tipe: 'error' }).catch(() => {});

    console.error('Set Ketua Error:', error);
    return { success: false, message: error.message || 'Gagal mengubah ketua' };
  }
}

