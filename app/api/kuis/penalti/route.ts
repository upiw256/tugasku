import { NextResponse } from 'next/server';
import { connectDB } from '@/lib/db';
import { PengerjaanKuis, SoalPG } from '@/models';
import { auth } from '@/lib/auth';
import { logAktivitasSiswa } from '@/lib/log-aktivitas';
import { requireTenantContext } from '@/lib/tenant-context';


export async function POST(req: Request) {
  try {
    const session = await auth();
    if (!session || session.user.role !== 'siswa') {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { kuis_id } = await req.json();
    const penalti_detik = 20;
    const tenant = await requireTenantContext();
    const member_id = tenant.memberId;
    if (!member_id) return NextResponse.json({ error: 'Profil siswa tidak terhubung' }, { status: 403 });

    await connectDB();

    // Cari pengerjaan
    const pengerjaan = await PengerjaanKuis.findOne({ kuis_id, member_id, tenant_id: tenant.tenantId, status: 'DRAFT' });
    if (!pengerjaan) {
      return NextResponse.json({ error: 'Data pengerjaan tidak ditemukan' }, { status: 404 });
    }
    const kuis = await SoalPG.findOne({ _id: kuis_id, tenant_id: tenant.tenantId }).select('_id').lean();
    if (!kuis) return NextResponse.json({ error: 'Kuis tidak ditemukan' }, { status: 404 });

    // Geser waktu mulai ke belakang (seolah-olah sudah mulai lebih awal)
    // Ini akan mengurangi sisa waktu pengerjaan
    const currentMulai = pengerjaan.mulai_mengerjakan ? new Date(pengerjaan.mulai_mengerjakan) : new Date();
    pengerjaan.mulai_mengerjakan = new Date(currentMulai.getTime() - (penalti_detik * 1000));
    
    await pengerjaan.save();

    return NextResponse.json({ 
      success: true, 
      message: `Penalti ${penalti_detik} detik diterapkan` 
    });
  } catch (error: any) {
    await logAktivitasSiswa({ aksi: `System Error (${'D:/Js/tugasku/app/api/kuis/penalti/route.ts'}): ${(error as any)?.message || String(error)}`, tipe: 'error' }).catch(() => {});

    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
