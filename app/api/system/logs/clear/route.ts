import { NextResponse } from 'next/server';
import { connectDB } from '@/lib/db';
import { LogAktivitasSiswa } from '@/models';
import { pusherServer } from '@/lib/pusher';
import { auth } from '@/lib/auth';
import { requireTenantContext } from '@/lib/tenant-context';

export async function POST(_req: Request) {
  try {
    const session = await auth();
    if (!session || session.user.role !== 'admin') {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }
    await connectDB();
    const tenant = await requireTenantContext();
    if (tenant.role !== 'admin') return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 403 });
    
    await LogAktivitasSiswa.deleteMany({ tenant_id: tenant.tenantId });
    
    // Trigger pusher ke channel admin-logs dengan event 'clear-logs'
    try {
      await pusherServer.trigger(`private-admin-logs-${tenant.tenantId}`, 'clear-logs', { success: true });
    } catch (pusherErr) {
      console.warn('[Pusher Warning] Gagal trigger clear-logs:', pusherErr);
    }
    
    return NextResponse.json({ success: true, message: 'Semua log berhasil dihapus' });
  } catch (error: any) {
    console.error('Gagal menghapus log:', error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
