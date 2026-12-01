import { NextResponse } from 'next/server';
import { connectDB } from '@/lib/db';
import { Classroom, Member } from '@/models';
import { logAktivitasSiswa } from '@/lib/log-aktivitas';
import { auth } from '@/lib/auth';
import { requireTenantContext } from '@/lib/tenant-context';
import { getTeacherClassroomIds } from '@/lib/teacher-access';


export async function GET(request: Request, { params }: { params: Promise<{ kelas: string }> }) {
  try {
    const session = await auth();
    if (!session || !['admin', 'guru'].includes(String(session.user.role))) return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
    await connectDB();
    const tenant = await requireTenantContext();
    const p = await params;
    const kelas = decodeURIComponent(p.kelas);
    if (tenant.role === 'guru') {
      const assignedClassroomIds = await getTeacherClassroomIds(tenant.tenantId, tenant.userId);
      const canAccessClass = assignedClassroomIds.size
        ? await Classroom.exists({ tenant_id: tenant.tenantId, _id: { $in: [...assignedClassroomIds] }, nama: kelas })
        : false;
      if (!canAccessClass) return NextResponse.json({ success: false, message: 'Kelas ini bukan kelas ajar Anda.' }, { status: 403 });
    }
    
    // Fetch members of the class, sort them alphabetically
    const siswa = await Member.find({ kelas, tenant_id: tenant.tenantId }).sort({ nama_lengkap: 1 }).select('_id nis nama_lengkap kelas');
    
    return NextResponse.json({ success: true, count: siswa.length, data: siswa });
  } catch (error: any) {
    await logAktivitasSiswa({ aksi: `System Error (${'D:/Js/tugasku/app/api/siswa/[kelas]/route.ts'}): ${(error as any)?.message || String(error)}`, tipe: 'error' }).catch(() => {});

    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
