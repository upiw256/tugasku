import { NextRequest } from 'next/server';
import { createApiHandler, ApiContext } from '@/lib/api/handler';
import { apiPaginated, apiSuccess, apiError } from '@/lib/api/response';
import { CreateKelompokSchema } from '@/lib/api/validation';
import { connectDB } from '@/lib/db';
import { Kelompok, Member, Tugas } from '@/models';

// GET /api/v1/kelompok
export const GET = createApiHandler(
  async (req: NextRequest, ctx: ApiContext) => {
    await connectDB();
    const searchParams = req.nextUrl.searchParams;

    const page = Math.max(1, parseInt(searchParams.get('page') || '1'));
    const limit = Math.min(100, Math.max(1, parseInt(searchParams.get('limit') || '30')));
    const kelasParam = searchParams.get('kelas');
    const tugasId = searchParams.get('tugas_id');

    const query: any = { tenant_id: ctx.tenantId };

    let targetKelas = kelasParam;
    if (ctx.user?.role === 'siswa') {
      if (!ctx.user.member_id) return apiError('Profil siswa tidak terhubung', 'FORBIDDEN', 403);
      const member = await Member.findOne({ _id: ctx.user.member_id, tenant_id: ctx.tenantId }).select('kelas').lean();
      if (!member) return apiError('Profil siswa tidak ditemukan', 'FORBIDDEN', 403);
      targetKelas = member.kelas;
    }
    if (targetKelas && targetKelas !== '-') {
      query.kelas = targetKelas;
    }

    if (tugasId) {
      query.tugas_id = tugasId;
    }

    const total = await Kelompok.countDocuments(query);
    const groups = await Kelompok.find(query)
      .populate({ path: 'ketua', match: { tenant_id: ctx.tenantId }, select: 'nis nama_lengkap kelas' })
      .populate({ path: 'anggota', match: { tenant_id: ctx.tenantId }, select: 'nis nama_lengkap kelas' })
      .sort({ nama_kelompok: 1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean();

    const formatted = groups.map((g: any) => ({
      id: g._id.toString(),
      tugas_id: g.tugas_id ? g.tugas_id.toString() : null,
      nama_kelompok: g.nama_kelompok,
      kelas: g.kelas,
      ketua: g.ketua ? {
        id: g.ketua._id.toString(),
        nis: g.ketua.nis,
        nama_lengkap: g.ketua.nama_lengkap,
      } : null,
      total_anggota: (g.anggota || []).length,
      anggota: (g.anggota || []).map((m: any) => ({
        id: m._id.toString(),
        nis: m.nis,
        nama_lengkap: m.nama_lengkap,
      })),
    }));

    return apiPaginated(formatted, page, limit, total, 'Daftar kelompok berhasil diambil');
  },
  {
    requireApiKey: true,
    authRequired: true,
  }
);

// POST /api/v1/kelompok (Admin only)
export const POST = createApiHandler(
  async (req: NextRequest, ctx: ApiContext) => {
    const body = await req.json();
    const data = CreateKelompokSchema.parse(body);

    await connectDB();
    const task = data.tugas_id ? await Tugas.findOne({ _id: data.tugas_id, tenant_id: ctx.tenantId }).select('_id').lean() : null;
    if (data.tugas_id && !task) return apiError('Tugas tidak ditemukan', 'NOT_FOUND', 404);
    const memberIds = [...new Set([...(data.anggota_ids || []), ...(data.ketua_id ? [data.ketua_id] : [])])];
    const members = await Member.find({ _id: { $in: memberIds }, tenant_id: ctx.tenantId, kelas: data.kelas.trim() }).select('_id').lean();
    if (members.length !== memberIds.length) return apiError('Anggota kelompok tidak valid untuk tenant ini', 'VALIDATION_ERROR', 400);

    const newGroup = await Kelompok.create({
      tugas_id: data.tugas_id,
      nama_kelompok: data.nama_kelompok.trim(),
      kelas: data.kelas.trim(),
      ketua: data.ketua_id || undefined,
      anggota: data.anggota_ids || [],
      tenant_id: ctx.tenantId,
    });

    return apiSuccess({
      id: newGroup._id.toString(),
      tugas_id: newGroup.tugas_id,
      nama_kelompok: newGroup.nama_kelompok,
      kelas: newGroup.kelas,
      ketua_id: newGroup.ketua,
      total_anggota: newGroup.anggota.length,
    }, 'Kelompok berhasil dibuat', 201);
  },
  {
    requireApiKey: true,
    authRequired: true,
    roles: ['admin'],
  }
);
