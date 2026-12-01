'use server'

import { auth } from '@/lib/auth';
import { connectDB } from '@/lib/db';
import { Absensi, Member, User } from '@/models'; // Pastikan import Absensi
import { revalidatePath } from 'next/cache';
import { logAktivitasSiswa } from '@/lib/log-aktivitas';
import { requireTenantContext } from '@/lib/tenant-context';


export async function doAttendanceAction() {
  try {
    const session = await auth();
    if (!session || session.user.role !== 'siswa') {
      return { success: false, message: 'Akses ditolak' };
    }

    await connectDB();
    const tenant = await requireTenantContext();

    // 1. Cari Data Member berdasarkan User yang login
    const user = await User.findOne({ user: session.user.email, tenant_id: tenant.tenantId }); // Asumsi email = username login
    if (!user || !user.member_id) {
      return { success: false, message: 'Data siswa tidak ditemukan' };
    }

    // 2. Tentukan "Hari Ini" (Jam 00:00:00)
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    // 3. Cek apakah sudah absen hari ini?
    const existingLog = await Absensi.findOne({
      member_id: user.member_id,
      tenant_id: tenant.tenantId,
      tanggal: today
    });

    if (existingLog) {
      return { success: false, message: 'Anda sudah mengisi absensi hari ini.' };
    }

    // 4. Simpan Absensi Baru
    await Absensi.create({
      member_id: user.member_id,
      tenant_id: tenant.tenantId,
      tanggal: today,
      waktu: new Date(),
      status: 'Hadir'
    });

    revalidatePath('/siswa');
    return { success: true, message: 'Berhasil Absen Masuk!' };

  } catch (error) {
    await logAktivitasSiswa({ aksi: `System Error (${'D:/Js/tugasku/actions/attendance-actions.ts'}): ${(error as any)?.message || String(error)}`, tipe: 'error' }).catch(() => {});

    console.error("Absen Error:", error);
    return { success: false, message: 'Terjadi kesalahan sistem' };
  }
}
export async function upsertAttendanceAction(memberId: string, dateStr: string, status: string) {
  try {
    await connectDB();
    const tenant = await requireTenantContext();
    if (tenant.role !== 'admin') return { success: false, message: 'Akses ditolak' };
    const member = await Member.findOne({ _id: memberId, tenant_id: tenant.tenantId });
    if (!member) return { success: false, message: 'Siswa tidak ditemukan' };

    // Ubah string tanggal (YYYY-MM-DD) menjadi Date object (Jam 00:00)
    const dateObj = new Date(dateStr);
    dateObj.setHours(0, 0, 0, 0);

    // Cari kalau sudah ada update, kalau belum buat baru (upsert)
    await Absensi.findOneAndUpdate(
      { member_id: memberId, tanggal: dateObj, tenant_id: tenant.tenantId },
      { 
        status: status,
        waktu: new Date(), // Update waktu pencatatan
        tenant_id: tenant.tenantId,
      },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );

    revalidatePath('/admin/absensi');
    return { success: true, message: 'Status berhasil disimpan' };
  } catch (error) {
    await logAktivitasSiswa({ aksi: `System Error (${'D:/Js/tugasku/actions/attendance-actions.ts'}): ${(error as any)?.message || String(error)}`, tipe: 'error' }).catch(() => {});

    console.error(error);
    return { success: false, message: 'Gagal update absensi' };
  }
}
