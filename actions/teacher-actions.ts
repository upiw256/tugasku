'use server';

import { auth } from '@/lib/auth';
import { connectDB } from '@/lib/db';
import { Classroom, DapodikRecord, Teacher, TeacherClassAssignment, User } from '@/models';
import { revalidatePath } from 'next/cache';
import md5 from 'md5';
import { syncDapodikTeacherAssignments } from '@/lib/dapodik-teacher-sync';

type TeacherActionResult = { success: boolean; message: string };

async function requireAdmin() {
  const session = await auth();
  if (session?.user?.role !== 'admin') throw new Error('Akses hanya untuk admin.');
  await connectDB();
}

export async function createTeacherAction(formData: FormData): Promise<TeacherActionResult> {
  try {
    await requireAdmin();
    const nama = String(formData.get('nama') || '').trim();
    const username = String(formData.get('username') || '').trim();
    const password = String(formData.get('password') || '');
    const kodeGuru = String(formData.get('kode_guru') || '').trim();

    if (!nama || !username || !password) return { success: false, message: 'Nama, username, dan password wajib diisi.' };
    if (password.length < 8) return { success: false, message: 'Password minimal 8 karakter.' };
    if (await User.exists({ user: username })) return { success: false, message: 'Username sudah digunakan. Username akun masih unik global.' };

    const user = await User.create({ user: username, password: md5(password), role: 'guru' });
    try {
      await Teacher.create({ user_id: user._id, nama, kode_guru: kodeGuru || undefined });
    } catch (error) {
      await User.deleteOne({ _id: user._id, role: 'guru' });
      throw error;
    }

    revalidatePath('/admin/guru');
    return { success: true, message: `Akun guru ${nama} berhasil dibuat.` };
  } catch (error: any) {
    return { success: false, message: error?.message || 'Gagal membuat akun guru.' };
  }
}

export async function assignTeacherClassAction(formData: FormData): Promise<TeacherActionResult> {
  try {
    await requireAdmin();
    const teacherUserId = String(formData.get('teacher_user_id') || '');
    const classroomId = String(formData.get('classroom_id') || '');
    const mataPelajaran = String(formData.get('mata_pelajaran') || '').trim();
    if (!teacherUserId || !classroomId) return { success: false, message: 'Guru dan kelas wajib dipilih.' };

    const [teacher, classroom] = await Promise.all([
      User.findOne({ _id: teacherUserId, role: 'guru' }).select('_id').lean(),
      Classroom.findById(classroomId).select('_id').lean(),
    ]);
    if (!teacher || !classroom) return { success: false, message: 'Guru atau kelas tidak ditemukan.' };

    const assignment = { teacher_user_id: teacher._id, classroom_id: classroom._id, mata_pelajaran: mataPelajaran, source: 'manual' };
    if (await TeacherClassAssignment.exists(assignment)) return { success: false, message: 'Penugasan ini sudah ada.' };

    await TeacherClassAssignment.create(assignment);
    revalidatePath('/admin/guru');
    return { success: true, message: 'Penugasan kelas berhasil ditambahkan.' };
  } catch (error: any) {
    return { success: false, message: error?.message || 'Gagal menambahkan penugasan.' };
  }
}

export async function removeTeacherAssignmentAction(assignmentId: string): Promise<TeacherActionResult> {
  try {
    await requireAdmin();
    const deleted = await TeacherClassAssignment.findByIdAndDelete(assignmentId);
    if (!deleted) return { success: false, message: 'Penugasan tidak ditemukan.' };
    revalidatePath('/admin/guru');
    return { success: true, message: 'Penugasan kelas berhasil dihapus.' };
  } catch (error: any) {
    return { success: false, message: error?.message || 'Gagal menghapus penugasan.' };
  }
}

export async function importTeachersFromDapodikAction() {
  try {
    await requireAdmin();
    const dapodikCollection = DapodikRecord.collection;
    const [ptkRecords, rombelRecords, pembelajaranRecords] = await Promise.all([
      dapodikCollection.find({ endpoint_key: 'ptk' }, { projection: { payload: 1 } }).toArray(),
      dapodikCollection.find({ endpoint_key: 'rombel' }, { projection: { payload: 1 } }).toArray(),
      dapodikCollection.find({ endpoint_key: 'pembelajaran' }, { projection: { payload: 1 } }).toArray(),
    ]);
    if (!ptkRecords.length || !rombelRecords.length || !pembelajaranRecords.length) {
      return { success: false as const, message: 'Sinkronkan Semua PTK dan Semua rombel, lalu sinkronkan pembelajaran untuk setiap rombel sebelum mengimpor akun guru.' };
    }

    const latestSemesterId = Math.max(...(rombelRecords as any[]).map((row) => Number(row.payload?.semester_id) || 0));
    const pembelajaranPtkIds = new Set((pembelajaranRecords as any[])
      .filter((row) => Number(row.payload?.semester_id) === latestSemesterId)
      .map((row) => String(row.payload?.ptk_id || ''))
      .filter(Boolean));
    const relevantPtkRecords = (ptkRecords as any[]).filter((row) => pembelajaranPtkIds.has(String(row.payload?.ptk_id || '')));
    if (!relevantPtkRecords.length) {
      return { success: false as const, message: 'Data pembelajaran semester terbaru belum cocok dengan daftar PTK. Sinkronkan ulang Semua PTK dan pembelajaran per rombel.' };
    }

    let profilesCreated = 0;
    let collisions = 0;
    let missingNip = 0;
    const credentials: { name: string; username: string; password: string }[] = [];
    for (const row of relevantPtkRecords) {
      const ptk = row.payload || {};
      const ptkId = String(ptk.ptk_id || '');
      if (!ptkId || !ptk.nama) continue;
      const nip = String(ptk.nip || '').trim();
      if (!/^\d{6,}$/.test(nip)) {
        missingNip++;
        continue;
      }
      const initialPassword = nip.slice(-6);

      const existingProfile = await Teacher.findOne({ dapodik_ptk_id: ptkId }).select('user_id').lean() as any;
      const existingAccount = existingProfile
        ? await User.findOne({ _id: existingProfile.user_id, role: 'guru' }).select('_id user').lean() as any
        : null;
      let account = existingAccount;
      if (!account) {
        const username = nip;
        const usernameAccount = await User.findOne({ user: username }).select('_id role user').lean() as any;
        if (usernameAccount && usernameAccount.role !== 'guru') {
          collisions++;
          continue;
        }
        if (!usernameAccount) {
          const created = await User.create({ user: username, password: md5(initialPassword), role: 'guru' });
          account = { _id: created._id };
          credentials.push({ name: String(ptk.nama), username, password: initialPassword });
        } else {
          account = usernameAccount;
          if (!existingProfile) {
            await User.updateOne({ _id: account._id, role: 'guru' }, { $set: { password: md5(initialPassword) } });
            credentials.push({ name: String(ptk.nama), username, password: initialPassword });
          }
        }
      } else if (account.user !== nip) {
        const usernameAccount = await User.findOne({ user: nip }).select('_id role').lean() as any;
        if (usernameAccount && String(usernameAccount._id) !== String(account._id)) {
          collisions++;
          continue;
        }
        await User.updateOne({ _id: account._id, role: 'guru' }, { $set: { user: nip, password: md5(initialPassword) } });
        credentials.push({ name: String(ptk.nama), username: nip, password: initialPassword });
      }

      await Teacher.updateOne(
        { dapodik_ptk_id: ptkId },
        { $set: { user_id: account._id, nama: String(ptk.nama), kode_guru: ptkId, dapodik_ptk_id: ptkId } },
        { upsert: true },
      );
      if (!existingProfile || !existingAccount) profilesCreated++;
    }

    const assignmentSync = await syncDapodikTeacherAssignments();
    const assignmentsSynced = assignmentSync.ready ? assignmentSync.assignmentsSynced : 0;
    const unmatched = assignmentSync.ready ? assignmentSync.unmatchedPembelajaran : 0;
    revalidatePath('/admin/guru');
    return {
      success: true as const,
      semester: assignmentSync.ready ? assignmentSync.semester : 'pembelajaran belum disinkronkan',
      matchedAssignments: assignmentsSynced,
      profilesCreated,
      assignmentsCreated: assignmentsSynced,
      unmatched,
      collisions,
      missingNip,
      credentials,
      message: assignmentSync.ready
        ? `${profilesCreated} profil PTK diproses; ${assignmentsSynced} penugasan diperbarui dari data pembelajaran. Username guru menggunakan NIP dan password awal enam digit terakhir NIP.`
        : `${profilesCreated} profil PTK diproses. Username guru menggunakan NIP dan password awal enam digit terakhir NIP. Sinkronkan pembelajaran untuk setiap rombel agar penugasan mapel dapat dibuat.`,
    };
  } catch (error: any) {
    return { success: false as const, message: error?.message || 'Gagal mengimpor profil PTK.' };
  }
}
