import { NextResponse } from 'next/server';
import { connectDB } from '@/lib/db';
import { PengerjaanKuis } from '@/models';
import { auth } from '@/lib/auth';
import { logAktivitasSiswa } from '@/lib/log-aktivitas';
import { requireTenantContext } from '@/lib/tenant-context';
import { Member, SoalPG } from '@/models';


export async function POST(req: Request) {
  try {
    const session = await auth();
    if (!session || session.user.role !== 'siswa') {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    await connectDB();
    const { kuis_id, jawaban } = await req.json();
    const tenant = await requireTenantContext();
    const member_id = tenant.memberId;

    if (!kuis_id || !member_id) {
      return NextResponse.json({ error: 'Missing data' }, { status: 400 });
    }

    // CEK STATUS KUIS
    const kuis = await SoalPG.findOne({ _id: kuis_id, tenant_id: tenant.tenantId }).lean();
    if (!kuis) return NextResponse.json({ error: 'Kuis tidak ditemukan' }, { status: 404 });
    const member = await Member.findOne({ _id: member_id, tenant_id: tenant.tenantId }).select('kelas').lean();
    const quizClasses = Array.isArray(kuis.kelas) ? kuis.kelas : [kuis.kelas];
    if (!member || !quizClasses.includes(member.kelas)) {
      return NextResponse.json({ error: 'Kuis tidak tersedia untuk kelas Anda' }, { status: 403 });
    }
    if (kuis?.status_manual === 'CLOSED') {
       return NextResponse.json({ error: 'Closed' }, { status: 403 });
    }

    const existing = await PengerjaanKuis.findOne({ kuis_id, member_id, tenant_id: tenant.tenantId });
    if (existing?.status === 'SUBMITTED') {
      return NextResponse.json({ error: 'Kuis sudah dikumpulkan' }, { status: 403 });
    }

    // Upsert pengerjaan kuis
    const updated = await PengerjaanKuis.findOneAndUpdate(
      { kuis_id, member_id, tenant_id: tenant.tenantId },
      { 
        tenant_id: tenant.tenantId,
        jawaban, 
        last_updated: new Date(),
        status: 'DRAFT' 
      },
      { upsert: true, new: true }
    );

    return NextResponse.json({ success: true, data: updated });
  } catch (error: any) {
    await logAktivitasSiswa({ aksi: `System Error (${'D:/Js/tugasku/app/api/kuis/save-progress/route.ts'}): ${(error as any)?.message || String(error)}`, tipe: 'error' }).catch(() => {});

    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
