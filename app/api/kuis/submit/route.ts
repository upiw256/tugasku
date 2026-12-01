import { NextResponse } from 'next/server';
import { connectDB } from '@/lib/db';
import { PengerjaanKuis, SoalPG, Member } from '@/models';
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
    const { kuis_id, jawaban } = await req.json();
    const tenant = await requireTenantContext();
    if (!tenant.memberId) return NextResponse.json({ error: 'Profil siswa tidak terhubung' }, { status: 403 });

    const [kuis, member] = await Promise.all([
      SoalPG.findOne({ _id: kuis_id, tenant_id: tenant.tenantId }).lean(),
      Member.findOne({ _id: tenant.memberId, tenant_id: tenant.tenantId }).lean(),
    ]);
    if (!kuis) {
      return NextResponse.json({ error: 'Kuis tidak ditemukan' }, { status: 404 });
    }
    if (!member) return NextResponse.json({ error: 'Data siswa tidak ditemukan' }, { status: 404 });
    const kelasKuis = Array.isArray(kuis.kelas) ? kuis.kelas : [kuis.kelas];
    if (!kelasKuis.includes(member.kelas)) return NextResponse.json({ error: 'Kuis bukan untuk kelas Anda' }, { status: 403 });
    const existing = await PengerjaanKuis.findOne({
      kuis_id,
      member_id: tenant.memberId,
      tenant_id: tenant.tenantId,
    }).select('status').lean();
    if (existing?.status === 'SUBMITTED') {
      return NextResponse.json({ error: 'Kuis sudah dikumpulkan' }, { status: 403 });
    }

    // CEK STATUS MANUAL & WAKTU (Keamanan Tambahan)
    const now = new Date();
    const startTime = new Date(kuis.waktu_mulai);
    const endTime = new Date(kuis.waktu_selesai);
    
    let isAvailable = false;
    if (kuis.status_manual === 'OPEN') isAvailable = true;
    else if (kuis.status_manual === 'CLOSED') isAvailable = false;
    else {
      isAvailable = now >= startTime && now <= endTime;
    }

    if (!isAvailable) {
      return NextResponse.json({ 
        error: 'Maaf, kuis ini sudah ditutup oleh admin atau waktu pengerjaan telah habis.' 
      }, { status: 403 });
    }

    // HITUNG NILAI
    let benar = 0;
    const daftarSoal = kuis.daftar_soal;
    
    daftarSoal.forEach((soal: any) => {
      const jawabanSiswa = jawaban[soal.id] || jawaban[soal._id?.toString()];
      if (jawabanSiswa === soal.jawaban_benar) {
        benar++;
      }
    });

    const totalSoal = daftarSoal.length;
    const nilai = Math.round((benar / totalSoal) * 100);

    // Update pengerjaan kuis ke status SUBMITTED
    await PengerjaanKuis.findOneAndUpdate(
      { kuis_id, member_id: tenant.memberId, tenant_id: tenant.tenantId },
      { 
        jawaban, 
        tenant_id: tenant.tenantId,
        nilai,
        benar,
        salah: totalSoal - benar,
        status: 'SUBMITTED',
        selesai_mengerjakan: new Date()
      },
      { upsert: true, new: true }
    );

    // KETIKA BERHASIL SUBMIT:
    await logAktivitasSiswa({
      nama_siswa: member.nama_lengkap,
      kelas: member.kelas,
      aksi: `Menyelesaikan kuis: ${kuis.judul} (Nilai: ${nilai})`,
      tipe: 'success'
    });

    return NextResponse.json({ success: true, nilai, benar, status: 'SUBMITTED' });
  } catch (error: any) {
    console.error('Submit kuis error:', error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
