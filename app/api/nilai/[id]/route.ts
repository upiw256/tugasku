import { connectDB } from '@/lib/db';
import { Member, Nilai, Tugas, Kelompok } from '@/models';
import { NextResponse } from 'next/server';
import { auth } from '@/lib/auth';
import { logAktivitasSiswa } from '@/lib/log-aktivitas';
import { requireTenantContext } from '@/lib/tenant-context';
import { getTeacherClassroomIds, teacherCanAccessTaskClass } from '@/lib/teacher-access';
import { recordGradeAudit } from '@/lib/grade-audit';


export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    // 1. Cek sesi
    const session = await auth();
    if (!session || (session.user.role !== 'admin' && session.user.role !== 'guru')) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    await connectDB();
    const tenant = await requireTenantContext();
    const { id } = await params;
    const body = await request.json();
    const { nilai, memberId, tugasId } = body;
    const numericGrade = Number(nilai);
    if (!Number.isFinite(numericGrade) || numericGrade < 0 || numericGrade > 100) {
      return NextResponse.json({ error: 'Nilai harus berada di antara 0 dan 100' }, { status: 400 });
    }

    let targetTugasId = tugasId;
    let targetMemberId = memberId;

    if (id.startsWith('temp-')) {
      // Jika record baru, kita butuh memberId dan tugasId dari body
      if (!memberId || !tugasId) {
        return NextResponse.json({ error: 'Missing data for new record' }, { status: 400 });
      }
    } else {
      // Ambil dokumen asli untuk referensi
      const documentNilaiAsli = await Nilai.findOne({ _id: id, tenant_id: tenant.tenantId });
      if (!documentNilaiAsli) {
        return NextResponse.json({ error: 'Data tidak ditemukan' }, { status: 404 });
      }
      targetTugasId = documentNilaiAsli.tugas_id;
      targetMemberId = documentNilaiAsli.member_id;
    }

    // 3. Cek apakah ini tugas kelompok
    const tugas = await Tugas.findOne({ _id: targetTugasId, tenant_id: tenant.tenantId });
    if (!tugas) return NextResponse.json({ error: 'Tugas tidak ditemukan' }, { status: 404 });
    const targetMember = await Member.findOne({ _id: targetMemberId, tenant_id: tenant.tenantId }).select('kelas classroom_id').lean();
    const taskClasses = Array.isArray(tugas.kelas) ? tugas.kelas : [tugas.kelas];
    if (!targetMember || !taskClasses.includes(targetMember.kelas)) return NextResponse.json({ error: 'Siswa bukan peserta kelas tugas ini' }, { status: 403 });
    const assignedClassroomIds = session.user.role === 'guru'
      ? await getTeacherClassroomIds(tenant.tenantId, tenant.userId)
      : null;
    if (assignedClassroomIds && !teacherCanAccessTaskClass(assignedClassroomIds, targetMember, tugas)) {
      return NextResponse.json({ error: 'Anda tidak ditugaskan mengajar kelas siswa ini' }, { status: 403 });
    }
    let targetAnggotaIds: any[] = [targetMemberId];

    if (tugas && tugas.tipe_tugas === 'kelompok') {
      const kelompok = await Kelompok.findOne({ tugas_id: targetTugasId, tenant_id: tenant.tenantId, anggota: targetMemberId });
      if (kelompok) {
        targetAnggotaIds = kelompok.anggota; // Target seluruh anggota kelompok
      }
    }
    const validMembers = await Member.find({ _id: { $in: targetAnggotaIds }, tenant_id: tenant.tenantId, kelas: { $in: taskClasses } }).select('_id kelas classroom_id').lean();
    if (validMembers.length !== targetAnggotaIds.length) return NextResponse.json({ error: 'Kelompok memiliki anggota di luar tenant' }, { status: 403 });
    if (assignedClassroomIds && validMembers.some((member: any) => !teacherCanAccessTaskClass(assignedClassroomIds, member, tugas))) {
      return NextResponse.json({ error: 'Anggota kelompok berada di kelas yang tidak ditugaskan kepada Anda' }, { status: 403 });
    }
    targetAnggotaIds = validMembers.map((member: any) => member._id);

    const previousGrades = await Nilai.find({
      tugas_id: targetTugasId,
      tenant_id: tenant.tenantId,
      member_id: { $in: targetAnggotaIds },
    }).select('member_id nilai').lean();
    const previousByMember = new Map(previousGrades.map((grade: any) => [grade.member_id.toString(), grade.nilai ?? null]));

    // 4. Update Nilai ke seluruh target anggota (bisa individu bisa rombongan)
    // Gunakan updateMany dengan upsert: true agar record baru tercipta jika belum ada
    await Nilai.updateMany(
      { tugas_id: targetTugasId, tenant_id: tenant.tenantId, member_id: { $in: targetAnggotaIds } },
      { $set: { nilai: Number(numericGrade.toFixed(2)), tenant_id: tenant.tenantId, tanggal_dinilai: new Date() } },
      { upsert: true }
    );
    await Promise.all(targetAnggotaIds.map((memberId: any) => recordGradeAudit({
      tenantId: tenant.tenantId,
      actorUserId: tenant.userId,
      actorRole: tenant.role as 'admin' | 'guru',
      taskId: String(targetTugasId),
      memberId: String(memberId),
      before: previousByMember.get(String(memberId)) ?? null,
      after: Number(numericGrade.toFixed(2)),
      source: 'api',
    })));

    // Kirim feedback sukses (bisa kembalikan salah satu data saja sebagai representasi frontend)
    const updatedNilai = await Nilai.findOne({ 
      tugas_id: targetTugasId,
      tenant_id: tenant.tenantId,
      member_id: targetMemberId 
    });

    return NextResponse.json({ success: true, data: updatedNilai });
  } catch (error) {
    await logAktivitasSiswa({ aksi: `System Error (${'D:/Js/tugasku/app/api/nilai/[id]/route.ts'}): ${(error as any)?.message || String(error)}`, tipe: 'error' }).catch(() => {});

    console.error("API Error:", error);
    return NextResponse.json({ error: 'Gagal update nilai' }, { status: 500 });
  }
}
