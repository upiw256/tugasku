import { NextRequest } from 'next/server';
import { createApiHandler, ApiContext } from '@/lib/api/handler';
import { apiSuccess, apiError } from '@/lib/api/response';
import { connectDB } from '@/lib/db';
import { Member, Nilai, Tugas } from '@/models';
import { getTeacherClassroomIds, teacherCanAccessTaskClass } from '@/lib/teacher-access';
import { recordGradeAudit } from '@/lib/grade-audit';

// GET /api/v1/nilai/[id]
export const GET = createApiHandler(
  async (_req: NextRequest, ctx: ApiContext) => {
    const { id } = ctx.params;
    await connectDB();

    const submission = await Nilai.findOne({ _id: id, tenant_id: ctx.tenantId })
      .populate({ path: 'member_id', match: { tenant_id: ctx.tenantId }, select: 'nis nama_lengkap kelas classroom_id' })
      .populate({ path: 'tugas_id', match: { tenant_id: ctx.tenantId }, select: 'judul deadline kelas classroom_ids' })
      .lean();

    if (!submission) {
      return apiError('Data pengumpulan nilai tidak ditemukan', 'NOT_FOUND', 404);
    }

    if (ctx.user?.role === 'siswa') {
      const studentMemberId = (submission as any).member_id?._id?.toString() || (submission as any).member_id?.toString();
      if (studentMemberId !== ctx.user.member_id) {
        return apiError('Anda tidak memiliki akses ke pengumpulan ini', 'FORBIDDEN', 403);
      }
    }
    if (ctx.user?.role === 'guru') {
      const member = (submission as any).member_id;
      const task = (submission as any).tugas_id;
      if (!member || !task || !teacherCanAccessTaskClass(await getTeacherClassroomIds(ctx.tenantId!, ctx.user.sub), member, task)) {
        return apiError('Anda tidak ditugaskan mengajar kelas ini', 'FORBIDDEN', 403);
      }
    }

    return apiSuccess({
      id: (submission as any)._id.toString(),
      member: (submission as any).member_id,
      tugas: (submission as any).tugas_id,
      nilai: (submission as any).nilai,
      file_url: (submission as any).file_url || null,
      catatan_siswa: (submission as any).catatan_siswa || null,
      tanggal_mengumpulkan: (submission as any).tanggal_mengumpulkan,
      tanggal_dinilai: (submission as any).tanggal_dinilai || null,
    }, 'Detail pengumpulan berhasil diambil');
  },
  {
    requireApiKey: true,
    authRequired: true,
  }
);

// PUT /api/v1/nilai/[id] (Admin only)
export const PUT = createApiHandler(
  async (req: NextRequest, ctx: ApiContext) => {
    const { id } = ctx.params;
    const body = await req.json();

    await connectDB();
    const updateData: any = {};
    if (typeof body.nilai === 'number') {
      if (!Number.isFinite(body.nilai) || body.nilai < 0 || body.nilai > 100) {
        return apiError('Nilai harus berada di antara 0 dan 100', 'VALIDATION_ERROR', 400);
      }
      updateData.nilai = body.nilai;
    }
    if (body.catatan_siswa !== undefined) updateData.catatan_siswa = body.catatan_siswa;
    if (body.file_url !== undefined) updateData.file_url = body.file_url;
    if (body.nilai !== undefined) updateData.tanggal_dinilai = new Date();

    const current = await Nilai.findOne({ _id: id, tenant_id: ctx.tenantId }).select('member_id tugas_id nilai').lean();
    if (!current) return apiError('Data nilai tidak ditemukan', 'NOT_FOUND', 404);
    if (ctx.user?.role === 'guru') {
      const [member, task] = await Promise.all([
        Member.findOne({ _id: current.member_id, tenant_id: ctx.tenantId }).select('kelas classroom_id').lean(),
        Tugas.findOne({ _id: current.tugas_id, tenant_id: ctx.tenantId }).select('kelas classroom_ids').lean(),
      ]);
      if (!member || !task || !teacherCanAccessTaskClass(await getTeacherClassroomIds(ctx.tenantId!, ctx.user.sub), member, task)) {
        return apiError('Anda tidak ditugaskan mengajar kelas siswa ini', 'FORBIDDEN', 403);
      }
    }
    const updated = await Nilai.findOneAndUpdate({ _id: id, tenant_id: ctx.tenantId }, { $set: updateData }, { new: true });
    if (!updated) {
      return apiError('Data nilai tidak ditemukan', 'NOT_FOUND', 404);
    }
    if (typeof body.nilai === 'number') {
      await recordGradeAudit({
        tenantId: ctx.tenantId!, actorUserId: ctx.user!.sub,
        actorRole: ctx.user!.role as 'admin' | 'guru',
        taskId: String(current.tugas_id), memberId: String(current.member_id),
        before: (current as any).nilai ?? null, after: body.nilai, source: 'api',
      });
    }

    return apiSuccess({
      id: updated._id.toString(),
      nilai: updated.nilai,
      tanggal_dinilai: updated.tanggal_dinilai,
    }, 'Data nilai berhasil diperbarui');
  },
  {
    requireApiKey: true,
    authRequired: true,
    roles: ['admin', 'guru'],
  }
);

// DELETE /api/v1/nilai/[id] (Admin only)
export const DELETE = createApiHandler(
  async (_req: NextRequest, ctx: ApiContext) => {
    const { id } = ctx.params;
    await connectDB();

    const grade = await Nilai.findOne({ _id: id, tenant_id: ctx.tenantId }).select('member_id tugas_id nilai').lean();
    if (!grade) return apiError('Data nilai tidak ditemukan', 'NOT_FOUND', 404);
    if (ctx.user?.role === 'guru') {
      const [member, task] = await Promise.all([
        Member.findOne({ _id: grade.member_id, tenant_id: ctx.tenantId }).select('kelas classroom_id').lean(),
        Tugas.findOne({ _id: grade.tugas_id, tenant_id: ctx.tenantId }).select('kelas classroom_ids').lean(),
      ]);
      if (!member || !task || !teacherCanAccessTaskClass(await getTeacherClassroomIds(ctx.tenantId!, ctx.user.sub), member, task)) {
        return apiError('Anda tidak ditugaskan mengajar kelas siswa ini', 'FORBIDDEN', 403);
      }
    }

    const deleted = await Nilai.findOneAndDelete({ _id: id, tenant_id: ctx.tenantId });
    if (!deleted) {
      return apiError('Data nilai tidak ditemukan', 'NOT_FOUND', 404);
    }
    await recordGradeAudit({
      tenantId: ctx.tenantId!, actorUserId: ctx.user!.sub,
      actorRole: ctx.user!.role as 'admin' | 'guru',
      taskId: String(grade.tugas_id), memberId: String(grade.member_id),
      before: (grade as any).nilai ?? null, after: null, source: 'api',
    });

    return apiSuccess({ id }, 'Data pengumpulan/nilai berhasil dihapus');
  },
  {
    requireApiKey: true,
    authRequired: true,
    roles: ['admin', 'guru'],
  }
);
