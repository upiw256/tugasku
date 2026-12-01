import { auth } from '@/lib/auth';
import { redirect } from 'next/navigation';
import DapodikSyncManager from '@/components/admin/DapodikSyncManager';

export const metadata = {
  title: 'Sinkronisasi Dapodik | TugasKu',
  description: 'Pindahkan data Dapodik ke database TugasKu per endpoint.',
};

export const maxDuration = 120;

export default async function DapodikSyncPage() {
  const session = await auth();
  if (session?.user?.role !== 'admin') redirect('/login');

  return <DapodikSyncManager />;
}
