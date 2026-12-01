import { NextRequest } from 'next/server';
import { createApiHandler } from '@/lib/api/handler';
import { apiSuccess, apiError } from '@/lib/api/response';
import { GradeNilaiSchema } from '@/lib/api/validation';
import { connectDB } from '@/lib/db';
import { Nilai, Member, Tugas } from '@/models';
import { getTeacherClassroomIds, teacherCanAccessTaskClass } from '@/lib/teacher-access';
import { recordGradeAudit } from '@/lib/grade-audit';

// POST /api/v1/nilai/grade (Admin only)
export const POST = createApiHandler(
  async (req: NextRequest, ctx) => {
    const body = await req.json();
    const data = GradeNilaiSchema.parse(body);

    await connectDB();

    const [member, task] = await Promise.all([
      Member.findOne({ _id: data.member_id, tenant_id: ctx.tenantId }),
      Tugas.findOne({ _id: data.tugas_id, tenant_id: ctx.tenantId }),
    ]);

    if (!member) {
      return apiError('Data siswa tidak ditemukan', 'NOT_FOUND', 404);
    }
    if (!task) {
      return apiError('Data tugas tidak ditemukan', 'NOT_FOUND', 404);
    }
    const taskClasses = Array.isArray(task.kelas) ? task.kelas : [task.kelas];
    if (!taskClasses.includes(member.kelas)) return apiError('Siswa bukan peserta kelas tugas ini', 'FORBIDDEN', 403);
    if (ctx.user?.role === 'guru') {
      const assigned = await getTeacherClassroomIds(ctx.tenantId!, ctx.user.sub);
      if (!teacherCanAccessTaskClass(assigned, member, task)) {
        return apiError('Anda tidak ditugaskan mengajar kelas siswa ini', 'FORBIDDEN', 403);
      }
    }

    const previous = await Nilai.findOne({ member_id: data.member_id, tugas_id: data.tugas_id, tenant_id: ctx.tenantId }).select('nilai').lean();
    const updated = await Nilai.findOneAndUpdate(
      { member_id: data.member_id, tugas_id: data.tugas_id, tenant_id: ctx.tenantId },
      {
        nilai: data.nilai,
        catatan_guru: data.catatan,
        tenant_id: ctx.tenantId,
        tanggal_dinilai: new Date(),
      },
      { upsert: true, new: true }
    );
    await recordGradeAudit({
      tenantId: ctx.tenantId!,
      actorUserId: ctx.user!.sub,
      actorRole: ctx.user!.role as 'admin' | 'guru',
      taskId: data.tugas_id,
      memberId: data.member_id,
      before: previous?.nilai ?? null,
      after: data.nilai,
      source: 'api',
    });

    return apiSuccess({
      id: updated._id.toString(),
      member_id: data.member_id,
      tugas_id: data.tugas_id,
      nilai: updated.nilai,
      tanggal_dinilai: updated.tanggal_dinilai,
    }, 'Nilai berhasil disimpan');
  },
  {
    requireApiKey: true,
    authRequired: true,
    roles: ['admin', 'guru'],
  }
);
