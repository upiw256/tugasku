'use server'

import { auth } from '@/lib/auth';
import { connectDB } from '@/lib/db';
import { Pengumuman } from '@/models';
import { revalidatePath } from 'next/cache';
import { pusherServer } from '@/lib/pusher';
import { logAktivitasSiswa } from '@/lib/log-aktivitas';
import { sendNewItemPush } from '@/lib/push-notifications';
import { requireTenantContext } from '@/lib/tenant-context';

export async function deleteAnnouncementAction(id: string) {
    try {
        const session = await auth();
        if (session?.user?.role !== 'admin') return { success: false, message: 'Unauthorized' };

        await connectDB();
        const tenant = await requireTenantContext();
        if (tenant.role !== 'admin') return { success: false, message: 'Unauthorized' };
        await Pengumuman.findOneAndDelete({ _id: id, tenant_id: tenant.tenantId });
        
        // --- REALTIME TRIGGER DELETE ---
        try {
          await pusherServer.trigger(`private-sekolah-${tenant.tenantId}`, 'hapus-info', { id });
        } catch (pusherErr) {
          console.warn('[Pusher Warning] Gagal trigger hapus-info:', pusherErr);
        }

        revalidatePath('/admin');
        revalidatePath('/siswa');
        return { success: true, message: 'Pengumuman dihapus.' };
    } catch (error) {
        await logAktivitasSiswa({ aksi: `System Error (actions/announcement-actions.ts): ${(error as any)?.message || String(error)}`, tipe: 'error' }).catch(() => {});
        return { success: false, message: 'Gagal menghapus.' };
    }
}

export async function createAnnouncementAction(formData: FormData) {
  try {
    const session = await auth();
    if (session?.user?.role !== 'admin') return { success: false, message: 'Unauthorized' };

    const judul = formData.get('judul');
    const konten = formData.get('konten');
    const prioritas = formData.get('prioritas');

    if (!judul || !konten) return { success: false, message: 'Lengkapi data.' };

    await connectDB();
    const tenant = await requireTenantContext();
    if (tenant.role !== 'admin') return { success: false, message: 'Unauthorized' };

    const newInfo = await Pengumuman.create({
      judul: String(judul).trim(),
      konten: String(konten).trim(),
      prioritas: prioritas ? String(prioritas) : 'Info',
      dibuat_oleh: session.user.email,
      tenant_id: tenant.tenantId,
      tanggal: new Date()
    });

    await sendNewItemPush({ id: newInfo._id.toString(), type: 'pengumuman', title: newInfo.judul, tenantId: tenant.tenantId });

    const isoDate = newInfo.tanggal instanceof Date ? newInfo.tanggal.toISOString() : new Date().toISOString();

    // --- REALTIME TRIGGER ---
    // Kirim sinyal ke channel 'sekolah-channel' dengan event 'info-baru'
    try {
      await pusherServer.trigger(`private-sekolah-${tenant.tenantId}`, 'info-baru', {
        _id: newInfo._id.toString(),
        id: newInfo._id.toString(),
        judul: newInfo.judul,
        konten: newInfo.konten,
        prioritas: newInfo.prioritas,
        dibuat_oleh: newInfo.dibuat_oleh,
        tanggal: isoDate
      });
    } catch (pusherErr) {
      console.warn('[Pusher Warning] Gagal trigger info-baru:', pusherErr);
    }

    revalidatePath('/admin');
    revalidatePath('/siswa');
    return { success: true, message: 'Terposting!' };

  } catch (error) {
    await logAktivitasSiswa({ aksi: `System Error (actions/announcement-actions.ts): ${(error as any)?.message || String(error)}`, tipe: 'error' }).catch(() => {});
    return { success: false, message: 'Gagal.' };
  }
}
