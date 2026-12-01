import { pusherServer } from './pusher';
import { LogAktivitasSiswa } from '@/models';
import { connectDB } from './db';
import { getTenantContext } from './tenant-context';

interface LogData {
  nama_siswa?: string;
  kelas?: string;
  kategori?: 'Siswa' | 'Sistem' | 'Console' | 'Client';
  tenant_id?: string | null;
  aksi: string;
  tipe: 'success' | 'warning' | 'error';
}

export async function logAktivitasSiswa(data: LogData) {
  try {
    await connectDB();
    const tenant = data.tenant_id ? null : await getTenantContext().catch(() => null);
    const tenantId = data.tenant_id || tenant?.tenantId || undefined;

    // Default ke string jika undefined (Mongoose sudah ada default, namun TS memerlukannya untuk payload pusher later)
    const logDataToSave = {
      ...data,
      ...(tenantId ? { tenant_id: tenantId } : {}),
      kategori: data.kategori || 'Sistem'
    };

    // Simpan ke DB
    const newLog = await LogAktivitasSiswa.create(logDataToSave);

    // Batasi maksimum 500 log per tipe
    const currentTipe = logDataToSave.tipe;
    const tenantFilter = tenantId ? { tenant_id: tenantId } : { tenant_id: { $exists: false } };
    const count = await LogAktivitasSiswa.countDocuments({ tipe: currentTipe, ...tenantFilter });
    if (count > 500) {
      // Hapus yang paling lama untuk tipe ini
      const logsToDelete = await LogAktivitasSiswa.find({ tipe: currentTipe, ...tenantFilter })
        .sort({ waktu: 1 })
        .limit(count - 500)
        .select('_id');
      
      const idsToDelete = logsToDelete.map(log => log._id);
      await LogAktivitasSiswa.deleteMany({ _id: { $in: idsToDelete }, ...tenantFilter });
    }

    // Trigger realtime update event melalui pusher
    // Convert to plain object for Pusher
    const logDataPayload = {
      _id: newLog._id.toString(),
      nama_siswa: newLog.nama_siswa,
      kelas: newLog.kelas,
      kategori: newLog.kategori,
      aksi: newLog.aksi,
      tipe: newLog.tipe,
      waktu: newLog.waktu.toISOString(),
    };
    
    try {
      if (tenantId) {
        await pusherServer.trigger(`private-admin-logs-${tenantId}`, 'new-log', logDataPayload);
      }
    } catch (pusherError) {
      console.warn('[Pusher Warning] Gagal trigger realtime update (log tetap tersimpan di database):', pusherError);
    }
  } catch (error) {
    console.error('Failed to save log aktivitas:', error);
  }
}
