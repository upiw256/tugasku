'use server';

import { DAPODIK_ENDPOINTS, getDapodikSyncHistory, syncDapodikEndpoint } from '@/lib/dapodik-sync';
import { DapodikRecord } from '@/models';
import { revalidatePath } from 'next/cache';
import { requireTenantContext } from '@/lib/tenant-context';

async function verifyAdmin() {
  const tenant = await requireTenantContext();
  if (tenant.role !== 'admin') throw new Error('Hanya admin yang dapat menjalankan sinkronisasi.');
  return tenant;
}

export async function getDapodikSyncDataAction(includeRombels = false) {
  await verifyAdmin();
  const history = await getDapodikSyncHistory();
  const rombelsById = new Map<string, { id: string; name: string }>();
  if (includeRombels) {
    const rombelRecords = await DapodikRecord.find({ endpoint_key: 'rombel' })
      .select('external_id payload')
      .lean();
    for (const record of rombelRecords as any[]) {
      const id = String(record.payload?.rombongan_belajar_id || record.external_id || '');
      if (id) rombelsById.set(id, { id, name: String(record.payload?.nama || id) });
    }
  }
  return {
    endpoints: DAPODIK_ENDPOINTS.map(({ key, label, group, scopeLabel, scopePlaceholder }) => ({
      key, label, group, scopeLabel: scopeLabel || null, scopePlaceholder: scopePlaceholder || null,
    })),
    history,
    rombels: includeRombels ? [...rombelsById.values()] : undefined,
    configured: Boolean(process.env.DAPODIK_API_KEY || process.env.API_KEY),
  };
}

export async function syncDapodikEndpointAction(endpointKey: string, scopeValue: string) {
  try {
    const tenant = await verifyAdmin();
    const data = await syncDapodikEndpoint(endpointKey, scopeValue);
    if (endpointKey === 'peserta-didik') {
      revalidatePath('/admin/siswa');
      revalidatePath('/admin');
    }
    if (endpointKey === 'ptk' || endpointKey === 'rombel' || endpointKey === 'pembelajaran') revalidatePath('/admin/guru');
    return { success: true as const, data };
  } catch (error) {
    return {
      success: false as const,
      message: error instanceof Error ? error.message : 'Sinkronisasi gagal. Coba lagi nanti.',
    };
  }
}
