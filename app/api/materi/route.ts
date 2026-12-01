import { NextResponse } from 'next/server';
import { connectDB } from '@/lib/db';
import { Member, Materi } from '@/models';
import { auth } from '@/lib/auth';
import { pusherServer } from '@/lib/pusher';
import { logAktivitasSiswa } from '@/lib/log-aktivitas';
import { sendNewItemPush } from '@/lib/push-notifications';
import { requireTenantContext } from '@/lib/tenant-context';


export async function GET(req: Request) {
  try {
    const session = await auth();
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    await connectDB();
    const tenant = await requireTenantContext();
    const { searchParams } = new URL(req.url);
    const kelas = searchParams.get('kelas');
    const query: Record<string, unknown> = { tenant_id: tenant.tenantId };
    if (tenant.role === 'siswa') {
      const member = tenant.memberId
        ? await Member.findOne({ _id: tenant.memberId, tenant_id: tenant.tenantId }).select('kelas').lean()
        : null;
      if (!member) return NextResponse.json({ error: 'Profil siswa tidak terhubung' }, { status: 403 });
      query.kelas = member.kelas;
    } else if (kelas) {
      query.kelas = kelas;
    }
    
    const materi = await Materi.find(query).sort({ tanggal_upload: -1 });
    return NextResponse.json(materi);
  } catch (error: any) {
    await logAktivitasSiswa({ aksi: `System Error (${'D:/Js/tugasku/app/api/materi/route.ts'}): ${(error as any)?.message || String(error)}`, tipe: 'error' }).catch(() => {});

    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const session = await auth();
    if (!session || (session.user.role !== 'admin' && session.user.role !== 'guru')) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    await connectDB();
    const tenant = await requireTenantContext();
    const body = await req.json();
    const { judul, deskripsi, file_url, kelas } = body;

    if (!judul || !file_url || !kelas) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
    }

    const newMateri = await Materi.create({
      judul,
      deskripsi,
      file_url,
      kelas,
      diunggah_oleh: session.user.email, // Menggunakan username/email dari session
      tanggal_upload: new Date(),
      tenant_id: tenant.tenantId,
    });

    await sendNewItemPush({
      id: newMateri._id.toString(),
      type: 'materi',
      title: newMateri.judul,
      classes: Array.isArray(kelas) ? kelas.map(String) : [String(kelas)],
      tenantId: tenant.tenantId || undefined,
    });

    // Trigger Pusher
    await pusherServer.trigger('admin-updates', 'new-materi', {
      judul,
      pengunggah: session.user.email,
      waktu: new Date()
    });

    return NextResponse.json(newMateri, { status: 201 });
  } catch (error: any) {
    await logAktivitasSiswa({ aksi: `System Error (${'D:/Js/tugasku/app/api/materi/route.ts'}): ${(error as any)?.message || String(error)}`, tipe: 'error' }).catch(() => {});

    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
