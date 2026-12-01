import { NextResponse } from 'next/server';
import { connectDB } from '@/lib/db';
import { PengerjaanKuis } from '@/models';
import { auth } from '@/lib/auth';
import { logAktivitasSiswa } from '@/lib/log-aktivitas';
import { requireTenantContext } from '@/lib/tenant-context';
import { SoalPG } from '@/models';


export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await auth();
    if (!session || (session.user.role !== 'admin' && session.user.role !== 'guru')) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id } = await params;
    await connectDB();
    const tenant = await requireTenantContext();
    const kuis = await SoalPG.findOne({ _id: id, tenant_id: tenant.tenantId }).select('_id').lean();
    if (!kuis) return NextResponse.json({ error: 'Kuis tidak ditemukan' }, { status: 404 });

    const peserta = await PengerjaanKuis.find({ kuis_id: id, tenant_id: tenant.tenantId })
      .populate({ path: 'member_id', match: { tenant_id: tenant.tenantId }, select: 'nama_lengkap kelas nis' })
      .lean();

    return NextResponse.json(peserta);
  } catch (error: any) {
    await logAktivitasSiswa({ aksi: `System Error (${'D:/Js/tugasku/app/api/soal-pg/[id]/peserta/route.ts'}): ${(error as any)?.message || String(error)}`, tipe: 'error' }).catch(() => {});

    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
