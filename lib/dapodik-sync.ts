import { DapodikRecord, DapodikSyncLog, Member } from '@/models';
import { connectDB } from '@/lib/db';
import { syncDapodikTeacherAssignments } from '@/lib/dapodik-teacher-sync';

const REQUEST_LIMIT_PER_MINUTE = 100;
const REQUEST_WINDOW_MS = 60_000;

export type DapodikEndpoint = {
  key: string;
  label: string;
  group: string;
  path: string;
  scopeLabel?: string;
  scopePlaceholder?: string;
  idFields: string[];
};

export const DAPODIK_ENDPOINTS: DapodikEndpoint[] = [
  { key: 'health', label: 'Status API', group: 'Referensi', path: '/api/health', idFields: [] },
  { key: 'semester', label: 'Semester', group: 'Referensi', path: '/api/ref/semester', idFields: ['semester_id'] },
  { key: 'tahun-ajaran', label: 'Tahun ajaran', group: 'Referensi', path: '/api/ref/tahun-ajaran', idFields: ['tahun_ajaran_id'] },
  { key: 'sekolah-detail', label: 'Detail sekolah', group: 'Sekolah', path: '/api/sekolah/detail', idFields: ['sekolah_id'] },
  { key: 'sekolah-longitudinal', label: 'Longitudinal sekolah', group: 'Sekolah', path: '/api/sekolah/longitudinal', idFields: ['sekolah_id', 'semester_id'] },
  { key: 'sekolah-jurusan', label: 'Jurusan sekolah', group: 'Sekolah', path: '/api/sekolah/jurusan', idFields: ['jurusan_sp_id'] },
  { key: 'sekolah-ruang', label: 'Ruang sekolah', group: 'Sekolah', path: '/api/sekolah/ruang', idFields: ['ruang_id'] },
  { key: 'ptk', label: 'Semua PTK', group: 'PTK', path: '/api/ptk', idFields: ['ptk_id'] },
  { key: 'peserta-didik', label: 'Semua peserta didik', group: 'Peserta didik', path: '/api/peserta-didik', idFields: ['peserta_didik_id'] },
  { key: 'rombel', label: 'Semua rombel', group: 'Rombongan belajar', path: '/api/rombel', idFields: ['rombongan_belajar_id'] },
  { key: 'pembelajaran', label: 'Semua pembelajaran', group: 'Rombongan belajar', path: '/api/rombel/{scope}/pembelajaran', idFields: ['pembelajaran_id'] },
];

export type SyncHistoryItem = {
  id: string;
  endpointKey: string;
  endpointLabel: string;
  scopeValue: string;
  status: 'running' | 'success' | 'error';
  phase: string;
  progress: number;
  imported: number;
  message: string;
  startedAt: string;
  finishedAt: string | null;
};

function serializeLog(log: any): SyncHistoryItem {
  return {
    id: log._id.toString(),
    endpointKey: log.endpoint_key,
    endpointLabel: log.endpoint_label,
    scopeValue: log.scope_value || '',
    status: log.status,
    phase: log.phase || '',
    progress: log.progress || 0,
    imported: log.imported || 0,
    message: log.message || '',
    startedAt: new Date(log.started_at).toISOString(),
    finishedAt: log.finished_at ? new Date(log.finished_at).toISOString() : null,
  };
}

export async function getDapodikSyncHistory() {
  await connectDB();
  const logs = await DapodikSyncLog.find().sort({ started_at: -1 }).limit(30).lean();
  return logs.map(serializeLog);
}

function getExternalId(item: Record<string, unknown>, fields: string[], index: number) {
  for (const field of fields) {
    const value = item[field];
    if (value !== undefined && value !== null && String(value).length > 0) return String(value);
  }
  return String(index);
}

function getEndpointConfig(endpointKey: string) {
  const endpoint = DAPODIK_ENDPOINTS.find((item) => item.key === endpointKey);
  if (!endpoint) throw new Error('Endpoint sinkronisasi tidak dikenal.');
  return endpoint;
}

export async function syncDapodikEndpoint(endpointKey: string, scopeValue: string) {
  const endpoint = getEndpointConfig(endpointKey);
  const scope = scopeValue.trim();
  if (endpoint.scopeLabel && !scope) throw new Error(`${endpoint.scopeLabel} wajib diisi.`);

  const baseUrl = process.env.DAPODIK_API_BASE_URL || 'http://app.sman1margaasih.sch.id:8080';
  const apiKey = process.env.DAPODIK_API_KEY || process.env.API_KEY;
  if (!apiKey) throw new Error('API Key Dapodik belum diatur. Tambahkan DAPODIK_API_KEY di environment server.');

  await connectDB();
  await DapodikSyncLog.init();
  const active = await DapodikSyncLog.findOne({ status: 'running' }).lean();
  if (active && Date.now() - new Date(active.started_at).getTime() < 180_000) {
    throw new Error(`Sinkronisasi ${active.endpoint_label} masih berjalan. Tunggu sampai selesai.`);
  }
  if (active) {
    await DapodikSyncLog.updateOne(
      { _id: active._id, status: 'running' },
      { $set: { status: 'error', phase: 'Terhenti', message: 'Proses sebelumnya tidak menyelesaikan permintaan.', finished_at: new Date() } }
    );
  }

  const windowStart = new Date(Date.now() - REQUEST_WINDOW_MS);
  const recentRequests = await DapodikSyncLog.find({ started_at: { $gte: windowStart } })
    .sort({ started_at: 1 })
    .select('started_at')
    .lean();
  if (recentRequests.length >= REQUEST_LIMIT_PER_MINUTE) {
    const retryAfter = Math.max(1, Math.ceil((new Date(recentRequests[0].started_at).getTime() + REQUEST_WINDOW_MS - Date.now()) / 1000));
    throw new Error(`Batas sinkronisasi ${REQUEST_LIMIT_PER_MINUTE} request per menit tercapai. Coba lagi dalam ${retryAfter} detik.`);
  }

  const logData = {
    endpoint_key: endpoint.key,
    endpoint_label: endpoint.label,
    scope_value: scope,
    status: 'running' as const,
    phase: 'Menghubungi API Dapodik',
    progress: 8,
    imported: 0,
    message: '',
    started_at: new Date(),
  };
  let log;
  try {
    log = await DapodikSyncLog.create(logData);
  } catch (error) {
    if ((error as { code?: number })?.code === 11000) {
      const concurrent = await DapodikSyncLog.findOne({ status: 'running' }).lean();
      if (concurrent) {
        throw new Error(`Sinkronisasi ${concurrent.endpoint_label} sedang berjalan. Tunggu sampai selesai.`);
      }
      try {
        log = await DapodikSyncLog.create({ ...logData, started_at: new Date() });
      } catch (retryError) {
        if ((retryError as { code?: number })?.code === 11000) {
          throw new Error('Sinkronisasi endpoint lain sedang dimulai. Muat ulang status lalu coba lagi.');
        }
        throw retryError;
      }
    } else {
      throw error;
    }
  }

  try {
    const fetchData = async (path: string) => {
      const url = new URL(path, baseUrl);
      const response = await fetch(url, {
        headers: { 'X-API-Key': apiKey, Accept: 'application/json' },
        cache: 'no-store',
        signal: AbortSignal.timeout(90_000),
      });

      if (response.status === 429) {
        const retryAfter = response.headers.get('Retry-After');
        throw new Error(`Batas API tercapai. Coba lagi dalam ${retryAfter || '60'} detik.`);
      }
      if (response.status === 401 || response.status === 403) {
        throw new Error('Akses API ditolak. Periksa DAPODIK_API_KEY pada environment server.');
      }
      if (response.status === 404) throw new Error(`Data tidak ditemukan pada endpoint ${url.pathname} API Dapodik.`);
      if (response.status === 400) throw new Error(`Parameter endpoint ${url.pathname} ditolak API Dapodik.`);
      if (!response.ok) throw new Error(`API Dapodik gagal merespons (HTTP ${response.status}). Coba lagi nanti.`);

      const envelope = await response.json();
      if (envelope?.success === false) throw new Error(envelope.message || 'API Dapodik menolak permintaan.');
      return envelope && Object.prototype.hasOwnProperty.call(envelope, 'data') ? envelope.data : envelope;
    };

    const path = endpoint.path.replace('{scope}', encodeURIComponent(scope));
    const data = await fetchData(path);

    const records = Array.isArray(data) ? data : data == null ? [] : [data];
    await DapodikSyncLog.updateOne({ _id: log._id }, { $set: { phase: 'Menyimpan ke database', progress: 45 } });

    for (let start = 0; start < records.length; start += 100) {
      const batch = records.slice(start, start + 100);
      const operations = batch.map((payload: unknown, offset: number) => {
        const sourceRecord = payload && typeof payload === 'object' ? payload as Record<string, unknown> : { value: payload };
        const record = endpoint.key === 'pembelajaran'
          ? { ...sourceRecord, rombongan_belajar_id: scope }
          : sourceRecord;
        const externalId = getExternalId(record, endpoint.idFields, start + offset);
        const recordScope = scope;
        return {
          updateOne: {
            filter: { endpoint_key: endpoint.key, scope_value: recordScope, external_id: externalId },
            update: { $set: { scope_value: recordScope, payload: record, synced_at: new Date() } },
            upsert: true,
          },
        };
      });

      if (operations.length) await DapodikRecord.bulkWrite(operations, { ordered: false });

      if (endpoint.key === 'peserta-didik' && batch.length) {
        const memberOperations = batch.flatMap((payload: any) => {
          if (!payload || typeof payload !== 'object' || !payload.peserta_didik_id || !payload.nama) return [];
          const dapodikId = String(payload.peserta_didik_id);
          const nis = String(payload.nipd || payload.nisn || dapodikId);
          return [{
            updateOne: {
              filter: { $or: [{ dapodik_id: dapodikId }, { nis }] },
              update: {
                $set: {
                  dapodik_id: dapodikId,
                  nis,
                  nama_lengkap: String(payload.nama),
                  kelas: String(payload.rombel || payload.tingkat_pendidikan || 'Belum ada kelas'),
                  ...(payload.jenis_kelamin === 'L' || payload.jenis_kelamin === 'P' ? { jenis_kelamin: payload.jenis_kelamin } : {}),
                },
                $setOnInsert: { poin_keaktifan: 0 },
              },
              upsert: true,
            },
          }];
        });
        if (memberOperations.length) await Member.bulkWrite(memberOperations, { ordered: false });
      }

      const imported = Math.min(start + batch.length, records.length);
      const progress = records.length ? 45 + Math.floor((imported / records.length) * 50) : 95;
      await DapodikSyncLog.updateOne({ _id: log._id }, { $set: { imported, progress } });
    }

    if (endpoint.key === 'pembelajaran' || endpoint.key === 'rombel') {
      const activeIds = records.map((payload: any, index: number) => getExternalId(payload || {}, endpoint.idFields, index));
      await DapodikRecord.collection.deleteMany({
        endpoint_key: endpoint.key,
        scope_value: scope,
        external_id: { $nin: activeIds },
      });
    }

    const teacherAssignmentSync = endpoint.key === 'ptk' || endpoint.key === 'rombel' || endpoint.key === 'pembelajaran'
      ? await syncDapodikTeacherAssignments()
      : null;
    const assignmentMessage = teacherAssignmentSync?.ready
      ? ` Penugasan guru/mapel semester ${teacherAssignmentSync.semester}: ${teacherAssignmentSync.assignmentsSynced} diperbarui; ${teacherAssignmentSync.legacyAssignmentsDeactivated} penugasan hasil pencocokan lama dinonaktifkan; ${teacherAssignmentSync.profilesNotFound} profil guru belum diimpor.`
      : teacherAssignmentSync
        ? ' Sinkronkan pembelajaran pada rombel untuk mengambil guru dan mata pelajaran yang tepat.'
        : '';
    const message = endpoint.key === 'peserta-didik'
      ? 'Data peserta didik disimpan dan dicocokkan ke koleksi siswa TugasKu.'
      : `Respons endpoint disimpan di koleksi dapodik_records.${assignmentMessage}`;
    await DapodikSyncLog.updateOne(
      { _id: log._id },
    { $set: { status: 'success', phase: 'Selesai', progress: 100, imported: records.length, message, finished_at: new Date() } }
    );
    return serializeLog(await DapodikSyncLog.findById(log._id).lean());
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Sinkronisasi gagal.';
    await DapodikSyncLog.updateOne(
      { _id: log._id },
      { $set: { status: 'error', phase: 'Gagal', message, finished_at: new Date() } }
    );
    throw error;
  }
}
