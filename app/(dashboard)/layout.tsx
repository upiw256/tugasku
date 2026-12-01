// app/(dashboard)/layout.tsx
import { auth } from '@/lib/auth';
import { redirect } from 'next/navigation';
import AdminRealtimeNotifier from '@/components/admin/AdminRealtimeNotifier';
import Sidebar from '@/components/ui/Sidebar';
import PageTransition from '@/components/ui/PageTransition';
import { connectDB } from '@/lib/db';
import { User, Kelompok } from '@/models';
import { requireTenantContext } from '@/lib/tenant-context';

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await auth();

  if (!session) {
    redirect('/login');
  }

  let isKetua = false;
  const tenant = await requireTenantContext();

  // Cek apakah siswa ini adalah ketua kelompok manapun
  if (session.user.role === 'siswa') {
    await connectDB();
    const userDoc = await User.findOne({ _id: tenant.userId, tenant_id: tenant.tenantId });
    if (userDoc?.member_id) {
      const ketuaGroup = await Kelompok.findOne({ ketua: userDoc.member_id, tenant_id: tenant.tenantId });
      isKetua = !!ketuaGroup;
    }
  }

  // Siapkan data user sederhana untuk Sidebar
  const userForSidebar = {
    name: session.user.name || 'Pengguna',
    role: session.user.role || 'siswa',
    isKetua,
  };

  const isStaff = session.user.role === 'admin' || session.user.role === 'guru';

  return (
    <div className="flex min-h-screen bg-background font-sans w-full max-w-full overflow-x-hidden">
      {/* Notifikasi Real-time untuk Admin/Guru */}
      {isStaff && <AdminRealtimeNotifier />}
      
      {/* 1. SIDEBAR (Client Component) */}
      <Sidebar user={userForSidebar} />

      {/* 2. MAIN CONTENT AREA */}
      <div className="flex-1 flex flex-col min-h-screen min-w-0 w-full max-w-full overflow-x-hidden">
        
        {/* Konten Utama */}
        {/* pt-16 ditambahkan agar konten tidak tertutup header di tampilan mobile */}
        <main className="p-3 sm:p-4 md:p-6 pt-16 sm:pt-20 md:pt-6 bg-background w-full min-w-0 max-w-full">
          <PageTransition>
            {children}
          </PageTransition>
        </main>
      </div>

    </div>
  );
}
