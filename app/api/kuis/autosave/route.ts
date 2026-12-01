import { NextResponse } from 'next/server';
import { connectDB } from '@/lib/db';
import { Member, PengerjaanKuis, SoalPG } from '@/models';
import { auth } from '@/lib/auth';
import { logAktivitasSiswa } from '@/lib/log-aktivitas';
import { requireTenantContext } from '@/lib/tenant-context';


export async function POST(req: Request) {
  try {
    const session = await auth();
    if (!session || session.user.role !== 'siswa') {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    await connectDB();
    const body = await req.json();
    const { kuis_id, jawaban } = body;
    const tenant = await requireTenantContext();
    const member_id = tenant.memberId;
    if (!member_id) return NextResponse.json({ error: 'Profil siswa tidak terhubung' }, { status: 403 });

    if (!kuis_id || !jawaban) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
    }

    // Cek apakah kuis masih buka
    const kuis = await SoalPG.findOne({ _id: kuis_id, tenant_id: tenant.tenantId });
    if (!kuis) {
      return NextResponse.json({ error: 'Kuis tidak ditemukan' }, { status: 404 });
    }
    const member = await Member.findOne({ _id: member_id, tenant_id: tenant.tenantId }).select('kelas').lean();
    const quizClasses = Array.isArray(kuis.kelas) ? kuis.kelas : [kuis.kelas];
    if (!member || !quizClasses.includes(member.kelas)) {
      return NextResponse.json({ error: 'Kuis tidak tersedia untuk kelas Anda' }, { status: 403 });
    }

    const now = new Date();
    if (now < new Date(kuis.waktu_mulai)) {
      return NextResponse.json({ error: 'Kuis belum dimulai' }, { status: 403 });
    }
    
    if (now > new Date(kuis.waktu_selesai)) {
      return NextResponse.json({ error: 'Kuis sudah ditutup' }, { status: 403 });
    }

    // Cari pengerjaan kuis yang ada
    let pengerjaan = await PengerjaanKuis.findOne({ kuis_id, member_id, tenant_id: tenant.tenantId });

    if (pengerjaan) {
      if (pengerjaan.status === 'SUBMITTED') {
        return NextResponse.json({ error: 'Kuis sudah dikumpulkan' }, { status: 400 });
      }
      
      // Update jawaban (merge)
      pengerjaan.jawaban = { ...pengerjaan.jawaban, ...jawaban };
      await pengerjaan.save();
    } else {
      // Buat baru
      pengerjaan = await PengerjaanKuis.create({
        kuis_id,
        member_id,
        tenant_id: tenant.tenantId,
        jawaban,
        status: 'DRAFT',
        mulai_mengerjakan: new Date()
      });
    }

    return NextResponse.json(pengerjaan);
  } catch (error: any) {
    await logAktivitasSiswa({ aksi: `System Error (${'D:/Js/tugasku/app/api/kuis/autosave/route.ts'}): ${(error as any)?.message || String(error)}`, tipe: 'error' }).catch(() => {});

    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function GET(req: Request) {
    try {
      const session = await auth();
      if (!session || session.user.role !== 'siswa') {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
      }
  
      await connectDB();
      const tenant = await requireTenantContext();
      const { searchParams } = new URL(req.url);
      const kuis_id = searchParams.get('kuis_id');
      const member_id = tenant.memberId;
      if (!member_id) return NextResponse.json({ error: 'Profil siswa tidak terhubung' }, { status: 403 });
  
      if (!kuis_id) {
        return NextResponse.json({ error: 'Missing kuis_id' }, { status: 400 });
      }
  
      const kuis = await SoalPG.findOne({ _id: kuis_id, tenant_id: tenant.tenantId }).select('kelas').lean();
      if (!kuis) return NextResponse.json({ error: 'Kuis tidak ditemukan' }, { status: 404 });
      const member = await Member.findOne({ _id: member_id, tenant_id: tenant.tenantId }).select('kelas').lean();
      const quizClasses = Array.isArray(kuis.kelas) ? kuis.kelas : [kuis.kelas];
      if (!member || !quizClasses.includes(member.kelas)) {
        return NextResponse.json({ error: 'Kuis tidak tersedia untuk kelas Anda' }, { status: 403 });
      }
      const pengerjaan = await PengerjaanKuis.findOne({ kuis_id, member_id, tenant_id: tenant.tenantId });
      return NextResponse.json(pengerjaan || { jawaban: {} });
    } catch (error: any) {
    await logAktivitasSiswa({ aksi: `System Error (${'D:/Js/tugasku/app/api/kuis/autosave/route.ts'}): ${(error as any)?.message || String(error)}`, tipe: 'error' }).catch(() => {});

      return NextResponse.json({ error: error.message }, { status: 500 });
    }
}
