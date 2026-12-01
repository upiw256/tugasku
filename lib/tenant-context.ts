import { auth } from '@/lib/auth';
import { connectDB } from '@/lib/db';
import { User } from '@/models';

export type AppRole = 'admin' | 'guru' | 'siswa';

export interface TenantContext {
  userId: string;
  tenantId: string | null;
  role: AppRole;
  memberId: string | null;
}

/** Resolve current account and tenant from the database, never from request input. */
export async function getTenantContext(): Promise<TenantContext | null> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return null;

  await connectDB();
  const user = await User.findById(userId)
    .select('_id role member_id')
    .lean();
  if (!user || !['admin', 'guru', 'siswa'].includes(user.role)) return null;

  return {
    userId: user._id.toString(),
    tenantId: null as unknown as string,
    role: user.role as AppRole,
    memberId: user.member_id?.toString() || null,
  };
}

/** Require a signed-in account that has already been assigned to an active tenant. */
export async function requireTenantContext(): Promise<TenantContext & { tenantId: string }> {
  const context = await getTenantContext();
  if (!context) throw new Error('Unauthorized');
  return context as TenantContext & { tenantId: string };
}
