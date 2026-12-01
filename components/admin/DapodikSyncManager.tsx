'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  getDapodikSyncDataAction,
  syncDapodikEndpointAction,
} from '@/actions/dapodik-sync-actions';
import type { SyncHistoryItem } from '@/lib/dapodik-sync';

type EndpointOption = {
  key: string;
  label: string;
  group: string;
  scopeLabel: string | null;
  scopePlaceholder: string | null;
};

type RombelOption = { id: string; name: string };

export default function DapodikSyncManager() {
  const [endpoints, setEndpoints] = useState<EndpointOption[]>([]);
  const [history, setHistory] = useState<SyncHistoryItem[]>([]);
  const [rombels, setRombels] = useState<RombelOption[]>([]);
  const [selectedKey, setSelectedKey] = useState('semester');
  const [scopeValue, setScopeValue] = useState('');
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [activeLog, setActiveLog] = useState<SyncHistoryItem | null>(null);
  const [error, setError] = useState('');
  const [configured, setConfigured] = useState(false);

  const selectedEndpoint = endpoints.find((endpoint) => endpoint.key === selectedKey);
  const groupedEndpoints = useMemo(() => {
    const groups = new Map<string, EndpointOption[]>();
    endpoints.forEach((endpoint) => {
      const group = groups.get(endpoint.group) || [];
      group.push(endpoint);
      groups.set(endpoint.group, group);
    });
    return Array.from(groups.entries());
  }, [endpoints]);

  const refresh = useCallback(async (includeRombels = false) => {
    const result = await getDapodikSyncDataAction(includeRombels);
    setEndpoints(result.endpoints);
    setHistory(result.history);
    if (result.rombels) setRombels(result.rombels);
    setConfigured(result.configured);
    return result.history;
  }, []);

  useEffect(() => {
    refresh(true).finally(() => setLoading(false));
  }, [refresh]);

  useEffect(() => {
    if (!running || selectedKey === 'pembelajaran') return;
    const timer = window.setInterval(() => {
      refresh().then((latestHistory) => {
        const latest = latestHistory.find((item) => item.endpointKey === activeLog?.endpointKey && item.status === 'running');
        if (latest) setActiveLog(latest);
      }).catch(() => undefined);
    }, 1200);
    return () => window.clearInterval(timer);
  }, [activeLog?.endpointKey, refresh, running, selectedKey]);

  const handleSync = async () => {
    if (!selectedEndpoint || running) return;
    setRunning(true);
    setError('');
    setActiveLog({
      id: 'pending',
      endpointKey: selectedKey,
      endpointLabel: selectedEndpoint.label,
      scopeValue,
      status: 'running',
      phase: 'Menyiapkan permintaan',
      progress: 3,
      imported: 0,
      message: '',
      startedAt: new Date().toISOString(),
      finishedAt: null,
    });

    try {
      if (selectedKey === 'pembelajaran') {
        if (!rombels.length) throw new Error('Belum ada data rombel. Sinkronkan Semua rombel terlebih dahulu.');

        let imported = 0;
        const syncRombel = async (rombel: RombelOption) => {
          for (let attempt = 0; attempt < 3; attempt++) {
            const result = await syncDapodikEndpointAction('pembelajaran', rombel.id);
            if (result.success) return result.data;

            const retryAfter = Number(result.message.match(/Coba lagi dalam\s+(\d+)\s+detik/i)?.[1]);
            if (!retryAfter || attempt === 2) throw new Error(`${rombel.name}: ${result.message}`);

            setActiveLog((current) => current ? {
              ...current,
              status: 'running',
              phase: `Menunggu ${retryAfter} detik sebelum mencoba ulang ${rombel.name}`,
            } : null);
            await new Promise<void>((resolve) => window.setTimeout(resolve, (retryAfter + 1) * 1000));
          }
          throw new Error(`${rombel.name}: sinkronisasi gagal setelah beberapa percobaan.`);
        };

        for (let index = 0; index < rombels.length; index++) {
          if (index > 0) {
            setActiveLog((current) => current ? {
              ...current,
              status: 'running',
              phase: `Menunggu batas API sebelum rombel ${index + 1}/${rombels.length}`,
              progress: Math.floor((index / rombels.length) * 100),
              imported,
            } : null);
            await new Promise((resolve) => window.setTimeout(resolve, 650));
          }

          const rombel = rombels[index];
          setActiveLog((current) => current ? {
            ...current,
            status: 'running',
            phase: `Mengambil pembelajaran ${rombel.name} (${index + 1}/${rombels.length})`,
            progress: Math.floor((index / rombels.length) * 100),
            imported,
          } : null);
          const result = await syncRombel(rombel);

          imported += result.imported;
          setActiveLog({
            ...result,
            endpointLabel: 'Semua pembelajaran',
            scopeValue: '',
            status: index === rombels.length - 1 ? 'success' : 'running',
            phase: index === rombels.length - 1 ? 'Selesai' : `Rombel ${index + 1}/${rombels.length} selesai`,
            progress: Math.floor(((index + 1) / rombels.length) * 100),
            imported,
            message: `Selesai ${index + 1} dari ${rombels.length} rombel.`,
          });
        }

        const latestHistory = await refresh();
        setHistory(latestHistory);
        return;
      }

      const result = await syncDapodikEndpointAction(selectedKey, scopeValue);
      if (!result.success) {
        setError(result.message);
        setActiveLog((current) => current ? { ...current, status: 'error', phase: 'Gagal', message: result.message } : null);
        await refresh().catch(() => undefined);
        return;
      }
      setActiveLog(result.data);
      setHistory((current) => [result.data, ...current.filter((item) => item.id !== result.data.id)].slice(0, 30));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Sinkronisasi gagal. Periksa konfigurasi lalu coba lagi.');
      setActiveLog((current) => current ? { ...current, status: 'error', phase: 'Gagal', message: cause instanceof Error ? cause.message : 'Permintaan tidak selesai.' } : null);
      await refresh().catch(() => undefined);
    } finally {
      setRunning(false);
    }
  };

  const latestByEndpoint = new Map<string, SyncHistoryItem>();
  history.forEach((item) => {
    if (!latestByEndpoint.has(item.endpointKey)) latestByEndpoint.set(item.endpointKey, item);
  });

  return (
    <div className="mx-auto max-w-5xl space-y-7">
      <header className="space-y-2">
        <p className="text-sm font-semibold text-foreground/70">Data Dapodik</p>
        <h1 className="text-2xl font-bold text-foreground sm:text-3xl">Sinkronisasi per endpoint</h1>
        <p className="max-w-2xl text-sm leading-6 text-foreground/65">
          Pilih endpoint untuk menyalin data Dapodik. Pembelajaran diambil otomatis untuk setiap rombel yang sudah tersimpan.
        </p>
      </header>

      {!configured && (
        <div role="alert" className="border-l-4 border-amber-500 bg-amber-500/10 px-4 py-3 text-sm text-foreground">
          API Key belum dikonfigurasi. Atur <code className="font-semibold">DAPODIK_API_KEY</code> di environment server sebelum memulai.
        </div>
      )}

      <section aria-labelledby="sync-form-title" className="grid gap-6 rounded-xl border border-border-custom bg-surface p-5 sm:p-6 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <div className="space-y-5">
          <div>
            <h2 id="sync-form-title" className="text-lg font-semibold text-foreground">Pilih data</h2>
            <p className="mt-1 text-sm text-foreground/60">{selectedEndpoint?.scopeLabel ? 'Masukkan ID yang diminta endpoint ini.' : 'Data endpoint diambil tanpa memasukkan ID.'}</p>
            {selectedKey === 'pembelajaran' && (
              <p className="mt-2 text-sm text-foreground/60">
                {rombels.length
                  ? `ID diambil otomatis dari ${rombels.length} rombel tersimpan. Request dijeda agar mengikuti batas API.`
                  : 'Sinkronkan Semua rombel terlebih dahulu agar ID pembelajaran dapat diambil otomatis.'}
              </p>
            )}
          </div>
          <div className="space-y-2">
            <label htmlFor="dapodik-endpoint" className="block text-sm font-medium text-foreground">Endpoint</label>
            <select
              id="dapodik-endpoint"
              value={selectedKey}
              onChange={(event) => { setSelectedKey(event.target.value); setScopeValue(''); }}
              disabled={loading || running}
              className="min-h-11 w-full cursor-pointer rounded-md border border-border-custom bg-background px-3 text-foreground transition-colors hover:border-primary-500 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600"
            >
              {groupedEndpoints.map(([group, options]) => (
                <optgroup key={group} label={group}>
                  {options.map((endpoint) => <option key={endpoint.key} value={endpoint.key}>{endpoint.label}</option>)}
                </optgroup>
              ))}
            </select>
          </div>
          {selectedEndpoint?.scopeLabel && (
            <div className="space-y-2">
              <label htmlFor="dapodik-scope" className="block text-sm font-medium text-foreground">{selectedEndpoint.scopeLabel}</label>
              <input
                id="dapodik-scope"
                value={scopeValue}
                onChange={(event) => setScopeValue(event.target.value)}
                placeholder={selectedEndpoint.scopePlaceholder || ''}
                disabled={running}
                className="min-h-11 w-full rounded-md border border-border-custom bg-background px-3 text-foreground placeholder:text-foreground/70 transition-colors hover:border-primary-500 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600"
              />
            </div>
          )}
          <button
            type="button"
            onClick={handleSync}
            disabled={!configured || loading || running || Boolean(selectedEndpoint?.scopeLabel && !scopeValue.trim()) || (selectedKey === 'pembelajaran' && !rombels.length)}
            className="min-h-11 cursor-pointer rounded-md bg-primary-600 px-5 font-semibold text-white transition hover:bg-primary-700 active:bg-primary-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground disabled:cursor-not-allowed disabled:opacity-55"
          >
            {running ? 'Sedang menyinkronkan…' : selectedKey === 'pembelajaran' ? 'Sinkronkan semua pembelajaran' : 'Sinkronkan endpoint'}
          </button>
        </div>

        <aside className="border-t border-border-custom pt-5 text-sm leading-6 text-foreground/65 lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0">
          <h3 className="font-semibold text-foreground">Penyimpanan</h3>
          <p className="mt-2">Respons tersimpan di koleksi <code>dapodik_records</code>. Data peserta didik juga dipetakan ke koleksi <code>Member</code> untuk dipakai TugasKu.</p>
          <p className="mt-3">Data siswa tidak membuat akun atau password baru.</p>
        </aside>
      </section>

      {(activeLog || error) && (
        <section aria-labelledby="sync-progress-title" className="space-y-3 rounded-xl border border-border-custom bg-surface p-5" aria-live="polite">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 id="sync-progress-title" className="font-semibold text-foreground">{activeLog?.endpointLabel || 'Progres sinkronisasi'}</h2>
              <p role={error ? 'alert' : undefined} className={`mt-1 text-sm ${error ? 'font-medium text-red-700 dark:text-red-400' : 'text-foreground/65'}`}>{error || activeLog?.phase}</p>
            </div>
            {activeLog && <span className="text-sm tabular-nums text-foreground/70">{activeLog.progress}%</span>}
          </div>
          <div
            role="progressbar"
            aria-label="Progres sinkronisasi endpoint"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={activeLog?.progress || 0}
            className="h-2 overflow-hidden rounded-full bg-foreground/10"
          >
            <div className="h-full bg-primary-600 transition-[width] duration-500" style={{ width: `${activeLog?.progress || 0}%` }} />
          </div>
          {activeLog && !error && <p className="text-sm text-foreground/70">{activeLog.imported.toLocaleString('id-ID')} data diproses{activeLog.scopeValue ? ` · ${activeLog.scopeValue}` : ''}</p>}
          {activeLog?.status === 'success' && <p className="text-sm font-medium text-emerald-700 dark:text-emerald-400">{activeLog.message}</p>}
          {activeLog?.status === 'error' && !error && <p role="alert" className="text-sm text-red-700 dark:text-red-400">{activeLog.message}</p>}
        </section>
      )}

      <section aria-labelledby="sync-history-title" className="space-y-3">
        <div className="flex items-end justify-between gap-4">
          <div>
            <h2 id="sync-history-title" className="text-lg font-semibold text-foreground">Endpoint terakhir</h2>
            <p className="text-sm text-foreground/60">Status sinkronisasi terakhir untuk setiap endpoint.</p>
          </div>
          {loading && <span className="text-sm text-foreground/60">Memuat status…</span>}
        </div>
        {groupedEndpoints.length > 0 && (
          <div className="overflow-hidden rounded-xl border border-border-custom bg-surface">
            <ul className="divide-y divide-border-custom">
              {endpoints.map((endpoint) => {
                const item = latestByEndpoint.get(endpoint.key);
                return (
                  <li key={endpoint.key} className="flex flex-col gap-1 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
                    <div className="min-w-0">
                      <p className="font-medium text-foreground">{endpoint.label}</p>
                      <p className="text-xs text-foreground/70">{endpoint.group}{item?.scopeValue ? ` · ${item.scopeValue}` : ''}</p>
                    </div>
                    <div className="shrink-0 text-sm sm:text-right">
                      {item ? (
                        <>
                          <p className={item.status === 'success' ? 'font-medium text-emerald-700 dark:text-emerald-400' : item.status === 'error' ? 'font-medium text-red-700 dark:text-red-400' : 'font-medium text-primary-700 dark:text-primary-300'}>
                            {item.status === 'success' ? 'Selesai' : item.status === 'error' ? 'Gagal' : item.phase || 'Berjalan'}
                            {item.status === 'running' ? ` · ${item.progress}%` : ''}
                          </p>
                          <p className="text-xs text-foreground/70">{item.imported.toLocaleString('id-ID')} data · {new Date(item.startedAt).toLocaleString('id-ID')}</p>
                        </>
                      ) : <p className="text-foreground/70">Belum disinkronkan</p>}
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </section>
    </div>
  );
}
