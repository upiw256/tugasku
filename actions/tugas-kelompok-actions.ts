'use server'

import { connectDB } from '@/lib/db';
import { Tugas, Kelompok, Member, Nilai } from '@/models';
import { revalidatePath } from 'next/cache';
import { logAktivitasSiswa } from '@/lib/log-aktivitas';
import { auth } from '@/lib/auth';
import { requireTenantContext } from '@/lib/tenant-context';


export async function createTugasKelompokAction(formData: FormData) {
  try {
    const session = await auth();
    const tenant = await requireTenantContext();
    if (!session || tenant.role !== 'admin') return { success: false, message: 'Unauthorized' };
    await connectDB();
    
    const judul = formData.get('judul') as string;
    const deskripsi = formData.get('deskripsi') as string;
    const deadline = formData.get('deadline') as string;
    const kelas = formData.get('kelas') as string;
    const kelompokDataStr = formData.get('kelompok_data') as string;
    const tipe_pengumpulan = formData.get('tipe_pengumpulan') as string || 'online';

    if (!judul || !deadline || !kelas || !kelompokDataStr) {
      return { success: false, message: 'Semua field wajib diisi' };
    }

    const kelompokData = JSON.parse(kelompokDataStr); // Ekspektasi: [{ nama: "Kelompok 1", anggota: ["id1", "id2"] }]

    if (kelompokData.length === 0) {
      return { success: false, message: 'Kamu harus membuat minimal satu kelompok' };
    }

    const memberIds = [...new Set(kelompokData.flatMap((k: any) => [...(k.anggota || []), ...(k.ketua ? [k.ketua] : [])]))];
    const members = await Member.find({ _id: { $in: memberIds }, tenant_id: tenant.tenantId, kelas }).select('_id').lean();
    if (members.length !== memberIds.length) return { success: false, message: 'Anggota kelompok harus berasal dari tenant dan kelas tugas yang sama.' };

    // 1. Buat Tugas
    const newTugas = await Tugas.create({
      judul,
      deskripsi,
      deadline: new Date(deadline),
      kelas,
      tipe_pengumpulan,
      tipe_tugas: 'kelompok'
      , tenant_id: tenant.tenantId
    });

    // 2. Buat Kelompok & Inisialisasi Nilai default = 0 untuk tiap siswa
    const kelompokPromises = kelompokData.map(async (k: any) => {
      // Simpan record Kelompok
      const savedK = await Kelompok.create({
        nama_kelompok: k.nama,
        tugas_id: newTugas._id,
        ketua: k.ketua,
        kelas,
        anggota: k.anggota
        , tenant_id: tenant.tenantId
      });

      // Siapkan Nilai default untuk tiap anggota ke Tugas yang sama
      const nilaiPromises = k.anggota.map((memberId: string) => {
        return Nilai.create({
          member_id: memberId,
          tugas_id: newTugas._id,
          nilai: 0
          , tenant_id: tenant.tenantId
        });
      });

      await Promise.all(nilaiPromises);
      return savedK;
    });

    await Promise.all(kelompokPromises);

    revalidatePath('/admin/tugas');
    return { success: true, message: 'Tugas kelompok berhasil dibuat' };
  } catch (error: any) {
    await logAktivitasSiswa({ aksi: `System Error (${'D:/Js/tugasku/actions/tugas-kelompok-actions.ts'}): ${(error as any)?.message || String(error)}`, tipe: 'error' }).catch(() => {});

    console.error('Create Tugas Kelompok Error:', error);
    return { success: false, message: error.message || 'Gagal menyimpan tugas kelompok' };
  }
}
