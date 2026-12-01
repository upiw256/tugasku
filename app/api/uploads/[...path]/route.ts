import { NextRequest, NextResponse } from 'next/server';
import { readFile } from 'fs/promises';
import path from 'path';
import { createApiHandler, ApiContext } from '@/lib/api/handler';
import { apiError } from '@/lib/api/response';
import { connectDB } from '@/lib/db';
import { Materi, Member, Nilai, Tugas } from '@/models';


export const GET = createApiHandler(
  async (request: NextRequest, ctx: ApiContext) => {
    const pathArray = ctx.params?.path as string[] | undefined;
    if (!pathArray || pathArray.length < 2 || pathArray[0] !== ctx.tenantId) {
      return apiError('File tidak ditemukan', 'NOT_FOUND', 404);
    }

    const fileName = pathArray.slice(1).join('/');
    const uploadRoot = path.resolve(process.cwd(), 'private_uploads', ctx.tenantId || '');
    const filePath = path.resolve(uploadRoot, fileName);
    if (!filePath.startsWith(`${uploadRoot}${path.sep}`)) {
      return apiError('File tidak ditemukan', 'NOT_FOUND', 404);
    }

    try {
      if (ctx.user?.role === 'siswa') {
        await connectDB();
        const fileUrl = `/api/uploads/${pathArray.join('/')}`;
        const materi = await Materi.findOne({ file_url: fileUrl, tenant_id: ctx.tenantId }).select('kelas').lean();
        const member = ctx.user.member_id
          ? await Member.findOne({ _id: ctx.user.member_id, tenant_id: ctx.tenantId }).select('kelas').lean()
          : null;
        const classes = Array.isArray(materi?.kelas) ? materi.kelas : [materi?.kelas];
        const ownTaskSubmission = member
          ? await Nilai.findOne({ file_url: fileUrl, tenant_id: ctx.tenantId, member_id: member._id }).select('tugas_id').lean()
          : null;
        const task = ownTaskSubmission
          ? await Tugas.findOne({ _id: ownTaskSubmission.tugas_id, tenant_id: ctx.tenantId }).select('kelas').lean()
          : null;
        const taskClasses = Array.isArray(task?.kelas) ? task.kelas : [task?.kelas];
        if (!member || (!classes.includes(member.kelas) && !taskClasses.includes(member.kelas))) {
          return apiError('Anda tidak memiliki akses ke file ini', 'FORBIDDEN', 403);
        }
      }

      const fileBuffer = await readFile(filePath);
      const ext = path.extname(filePath).toLowerCase();
      const contentType = ext === '.png' ? 'image/png'
        : ext === '.webp' ? 'image/webp'
        : ext === '.pdf' ? 'application/pdf'
        : ext === '.doc' ? 'application/msword'
        : ext === '.docx' ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
        : 'image/jpeg';

      return new NextResponse(fileBuffer, {
        headers: {
          'Content-Type': contentType,
          'Cache-Control': 'private, no-store',
          'X-Content-Type-Options': 'nosniff',
        },
      });
    } catch (error: unknown) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        return apiError('File tidak ditemukan', 'NOT_FOUND', 404);
      }
      throw error;
    }
  },
  { requireApiKey: false, authRequired: true }
);
