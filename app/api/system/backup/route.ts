import { auth } from '@/lib/auth';
import { connectDB } from '@/lib/db';
import { Absensi, GradeAudit, Member, Nilai, Tugas, User } from '@/models';
import { NextResponse } from 'next/server';
import { encryptData } from '@/lib/crypto'; // Import helper
import { requireTenantContext } from '@/lib/tenant-context';

export async function GET() {
  const session = await auth();
  if (session?.user?.role !== 'admin') {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  await connectDB();
  const tenant = await requireTenantContext();

  const backupData = {
    timestamp: new Date().toISOString(),
    tenant_id: tenant.tenantId,
    members: await Member.find({ tenant_id: tenant.tenantId }).lean(),
    tugas: await Tugas.find({ tenant_id: tenant.tenantId }).lean(),
    nilai: await Nilai.find({ tenant_id: tenant.tenantId }).lean(),
    grade_audit: await GradeAudit.find({ tenant_id: tenant.tenantId }).lean(),
    absensi: await Absensi.find({ tenant_id: tenant.tenantId }).lean(),
    users: await User.find({ tenant_id: tenant.tenantId }).lean(),
  };

  // 1. Ubah JSON Object jadi String
  const jsonString = JSON.stringify(backupData);

  // 2. ENKRIPSI String tersebut
  const encryptedBuffer = encryptData(jsonString);

  // 3. Return sebagai file download dengan ekstensi .school
  // Kita kirim sebagai 'application/octet-stream' (binary file)
  return new NextResponse(encryptedBuffer as any, {
    status: 200,
    headers: {
      'Content-Type': 'application/octet-stream',
      'Content-Disposition': `attachment; filename="backup_data_${Date.now()}.school"`,
    },
  });
}
