'use server'

import { auth } from '@/lib/auth';
import { connectDB } from '@/lib/db';
import { Materi, MateriComment, Member, User } from '@/models';
import { revalidatePath } from 'next/cache';
import { pusherServer } from '@/lib/pusher';
import { logAktivitasSiswa } from '@/lib/log-aktivitas';
import { requireTenantContext } from '@/lib/tenant-context';


// Fungsi untuk mencatat download materi
export async function trackMateriDownload(materiId: string) {
  try {
    const session = await auth();
    if (!session || session.user.role !== 'siswa') return { success: false, message: 'Akses ditolak' };

    await connectDB();
    const tenant = await requireTenantContext();
    const user = await User.findOne({ user: session.user.email, tenant_id: tenant.tenantId });
    if (!user) return { success: false, message: 'User tidak ditemukan' };
    const student = user.member_id
      ? await Member.findOne({ _id: user.member_id, tenant_id: tenant.tenantId }).lean()
      : null;
    const materi = await Materi.findOne({ _id: materiId, tenant_id: tenant.tenantId }).select('kelas').lean();
    const classes = Array.isArray(materi?.kelas) ? materi.kelas : [materi?.kelas];
    if (!student || !materi || !classes.includes(student.kelas)) {
      return { success: false, message: 'Materi tidak tersedia untuk kelas Anda' };
    }

    // Update materi jika user belum download
    const result = await Materi.updateOne(
      { _id: materiId, tenant_id: tenant.tenantId },
      { $addToSet: { downloads: user._id } }
    );
    
    // Jika dia pertama kali download, broadcast via Pusher
    if (result.modifiedCount > 0 && user.member_id) {
      await pusherServer.trigger(`materi-${materiId}`, 'new-download', {
        id: student._id.toString(),
        nama: student.nama_lengkap,
        kelas: student.kelas,
      });
    }
    
    // Server component akan butuh dikasih tau ada update
    revalidatePath(`/admin/materi`);
    return { success: true };
  } catch (error) {
    await logAktivitasSiswa({ aksi: `System Error (${'D:/Js/tugasku/actions/materi-discussion.ts'}): ${(error as any)?.message || String(error)}`, tipe: 'error' }).catch(() => {});

    console.error('Error tracking download:', error);
    return { success: false, message: 'Gagal mencatat log' };
  }
}

// Fungsi untuk ambil log realtime
export async function getLogUnduhan(materiId: string) {
  try {
    const session = await auth();
    if (!session) return { success: false, data: [] };
    await connectDB();
    const tenant = await requireTenantContext();
    if (!['admin', 'guru'].includes(tenant.role)) return { success: false, data: [] };
    const materi = await Materi.findOne({ _id: materiId, tenant_id: tenant.tenantId })
      .populate({ path: 'downloads', match: { tenant_id: tenant.tenantId }, select: 'user member_id' }).lean();
    if (!materi || !materi.downloads) return { success: true, data: [] };
    
    const memberIds = materi.downloads.map((u: any) => u.member_id).filter(Boolean);
    const members = await Member.find({ _id: { $in: memberIds }, tenant_id: tenant.tenantId }).lean();
    
    const data = members.map((m: any) => ({
      id: m._id.toString(),
      nama: m.nama_lengkap,
      kelas: m.kelas,
    }));
    
    return { success: true, data };
  } catch (error) {
    await logAktivitasSiswa({ aksi: `System Error (${'D:/Js/tugasku/actions/materi-discussion.ts'}): ${(error as any)?.message || String(error)}`, tipe: 'error' }).catch(() => {});

    console.error('Error getting download log:', error);
    return { success: false, data: [] };
  }
}

// Fungsi untuk ambil diskusi
export async function getDiskusiMateri(materiId: string, kelasSiswa?: string) {
  try {
    await connectDB();
    const tenant = await requireTenantContext();
    const materi = await Materi.findOne({ _id: materiId, tenant_id: tenant.tenantId }).select('kelas').lean();
    if (!materi) return { success: false, data: [] };
    let query: any = { materi_id: materiId, tenant_id: tenant.tenantId };
    
    // Jika auth adalah siswa, hanya ambil komentar admin dan orang di kelas yang sama
    if (tenant.role === 'siswa') {
      const member = tenant.memberId
        ? await Member.findOne({ _id: tenant.memberId, tenant_id: tenant.tenantId }).select('kelas').lean()
        : null;
      const targetClass = member?.kelas || '';
      const materiClasses = Array.isArray(materi.kelas) ? materi.kelas : [materi.kelas];
      if (!member || !materiClasses.includes(targetClass)) return { success: false, data: [] };
      query = {
        materi_id: materiId,
        tenant_id: tenant.tenantId,
        $or: [
          { role_pengirim: 'admin' },
          { role_pengirim: 'guru' },
          { kelas_siswa: targetClass }
        ]
      };
    } else if (kelasSiswa) {
      query.kelas_siswa = kelasSiswa;
    }
    
    const comments = await MateriComment.find(query).sort({ dibuat_pada: 1 }).lean();
    
    return {
      success: true,
      data: comments.map(c => ({
        id: c._id.toString(),
        nama: c.nama_pengirim,
        komentar: c.komentar,
        role: c.role_pengirim,
        kelas: c.kelas_siswa,
        waktu: c.dibuat_pada.toISOString(),
      }))
    };
  } catch (error) {
    await logAktivitasSiswa({ aksi: `System Error (${'D:/Js/tugasku/actions/materi-discussion.ts'}): ${(error as any)?.message || String(error)}`, tipe: 'error' }).catch(() => {});

    console.error('Error getting discussions:', error);
    return { success: false, data: [] };
  }
}

// Fungsi post komentar
export async function postKomentarDiskusi(materiId: string, komentar: string) {
  try {
    const session = await auth();
    if (!session) return { success: false, message: 'Harap login' };

    await connectDB();
    
    const userEmail = session.user.email;
    const role = session.user.role;
    const tenant = await requireTenantContext();
    if (role !== tenant.role) return { success: false, message: 'Akses ditolak' };
    const materi = await Materi.findOne({ _id: materiId, tenant_id: tenant.tenantId }).select('kelas').lean();
    if (!materi) return { success: false, message: 'Materi tidak ditemukan' };
    
    let namaPengirim = 'User';
    let kelasSiswa = '';
    const dbUser = await User.findOne({ user: userEmail, tenant_id: tenant.tenantId });
    const userId = dbUser?._id?.toString() || userEmail;

    if (role === 'siswa') {
      const student = tenant.memberId
        ? await Member.findOne({ _id: tenant.memberId, tenant_id: tenant.tenantId })
        : null;
      const materiClasses = Array.isArray(materi.kelas) ? materi.kelas : [materi.kelas];
      if (!dbUser || !student || !materiClasses.includes(student.kelas)) {
        return { success: false, message: 'Materi tidak tersedia untuk kelas Anda' };
      }
      namaPengirim = student.nama_lengkap;
      kelasSiswa = student.kelas;
    } else {
      namaPengirim = role === 'admin' ? 'Admin' : 'Guru';
    }

    if (!komentar.trim()) {
      return { success: false, message: 'Komentar tidak boleh kosong' };
    }

    const newComment = await MateriComment.create({
      tenant_id: tenant.tenantId,
      materi_id: materiId,
      user_id: userId,
      user_email: userEmail,
      nama_pengirim: namaPengirim,
      role_pengirim: role,
      kelas_siswa: kelasSiswa,
      komentar: komentar,
    });

    const createdAt = newComment.dibuat_pada.toISOString();
    const commentPayload = {
      id: newComment._id.toString(),
      materi_id: String(newComment.materi_id),
      user_id: userId,
      nama: newComment.nama_pengirim,
      role: newComment.role_pengirim,
      isi: newComment.komentar,
      created_at: createdAt,
      nama_pengirim: newComment.nama_pengirim,
      role_pengirim: newComment.role_pengirim,
      kelas_siswa: newComment.kelas_siswa,
      komentar: newComment.komentar,
      dibuat_pada: createdAt,
    };

    try {
      await pusherServer.trigger('materi-' + materiId, 'komentar-baru', commentPayload);
      await pusherServer.trigger('materi-' + materiId, 'new-comment', commentPayload);
    } catch {
      // Pusher broadcast is best-effort; the comment is already stored.
    }
    return { 
      success: true, 
      data: {
        id: newComment._id.toString(),
        nama: newComment.nama_pengirim,
        komentar: newComment.komentar,
        role: newComment.role_pengirim,
        kelas: newComment.kelas_siswa,
        waktu: newComment.dibuat_pada.toISOString(),
      }
    };
  } catch (error) {
    await logAktivitasSiswa({ aksi: `System Error (${'D:/Js/tugasku/actions/materi-discussion.ts'}): ${(error as any)?.message || String(error)}`, tipe: 'error' }).catch(() => {});

    console.error('Error posting comment:', error);
    return { success: false, message: 'Gagal mengirim komentar' };
  }
}

// Fungsi untuk admin menghapus satu komentar
export async function deleteKomentarDiskusi(commentId: string) {
  try {
    const session = await auth();
    if (!session || (session.user.role !== 'admin' && session.user.role !== 'guru')) {
      return { success: false, message: 'Tidak ada akses' };
    }

    await connectDB();
    const tenant = await requireTenantContext();
    const comment = await MateriComment.findOneAndDelete({ _id: commentId, tenant_id: tenant.tenantId });
    if (comment) {
      try {
        await pusherServer.trigger('materi-' + comment.materi_id, 'delete-comment', {
          id: comment._id.toString(),
        });
      } catch {
        // Pusher broadcast is best-effort.
      }
    }
    
    return { success: true };
  } catch (error) {
    await logAktivitasSiswa({ aksi: `System Error (${'D:/Js/tugasku/actions/materi-discussion.ts'}): ${(error as any)?.message || String(error)}`, tipe: 'error' }).catch(() => {});

    console.error('Error deleting comment:', error);
    return { success: false, message: 'Gagal menghapus komentar' };
  }
}

// Fungsi untuk admin membersihkan diskusi per kelas
export async function clearDiskusiMateri(materiId: string, kelas?: string) {
  try {
    const session = await auth();
    if (!session || (session.user.role !== 'admin' && session.user.role !== 'guru')) {
      return { success: false, message: 'Tidak ada akses' };
    }

    await connectDB();
    const tenant = await requireTenantContext();
    const materi = await Materi.findOne({ _id: materiId, tenant_id: tenant.tenantId }).select('_id').lean();
    if (!materi) return { success: false, message: 'Materi tidak ditemukan' };
    
    let query: any = { materi_id: materiId, tenant_id: tenant.tenantId };
    
    if (kelas) {
      // Hapus pesan dari siswa di kelas tersebut, DAN pesan admin yang ditujukan ke kelas (jika ada tracknya)
      // Agak rumit kalau pesan admin global. Kita hapus saja semua pesan di materi ini untuk kelas tersebut
      query = { materi_id: materiId, tenant_id: tenant.tenantId, kelas_siswa: kelas };
    }
    
    await MateriComment.deleteMany(query);
    
    return { success: true };
  } catch (error) {
    await logAktivitasSiswa({ aksi: `System Error (${'D:/Js/tugasku/actions/materi-discussion.ts'}): ${(error as any)?.message || String(error)}`, tipe: 'error' }).catch(() => {});

    console.error('Error clearing discussions:', error);
    return { success: false, message: 'Gagal clear chat' };
  }
}
