import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { HiOutlineArrowUpTray, HiOutlineDocumentArrowDown } from 'react-icons/hi2';
import { competitionApi, type CompetitionData, type ImportResult } from '@/api/competition';

export const inputCls =
  'w-full rounded-lg bg-dark-surface-tertiary border border-dark-border px-3 py-2 text-sm text-white placeholder:text-dark-text-tertiary focus:outline-none focus:border-primary-500';
export const labelCls =
  'block text-[11px] font-semibold uppercase tracking-wider text-dark-text-tertiary mb-1';
export const btnPrimary =
  'rounded-lg bg-primary-500 px-4 py-2 text-sm font-medium text-white hover:bg-primary-400 disabled:opacity-50 inline-flex items-center gap-1.5';
export const btnGhost =
  'rounded-lg border border-dark-border px-3 py-2 text-sm text-dark-text-secondary hover:text-white hover:bg-dark-surface-tertiary disabled:opacity-50 inline-flex items-center gap-1.5';
export const btnDanger =
  'rounded-lg border border-danger-500/40 px-3 py-2 text-sm text-danger-400 hover:bg-danger-500/10 disabled:opacity-50 inline-flex items-center gap-1.5';
export const cardCls = 'rounded-xl border border-dark-border bg-dark-surface-secondary p-5';
export const thCls =
  'px-3 py-2 text-left text-[11px] font-semibold uppercase tracking-wider text-dark-text-tertiary';
export const tdCls = 'px-3 py-2.5 text-sm text-dark-text-secondary';

export const SPORT_LABELS: Record<string, string> = {
  futsal: 'Futsal',
  table_tennis: 'Table Tennis',
  badminton: 'Badminton',
  custom: 'Custom Game',
};

export const statusBadge = (status: string) => {
  const map: Record<string, string> = {
    live: 'bg-danger-500/20 text-danger-400 animate-pulse',
    ready: 'bg-warning-500/20 text-warning-400',
    scheduled: 'bg-primary-500/20 text-primary-400',
    paused: 'bg-warning-500/20 text-warning-400',
    finished: 'bg-success-500/20 text-success-400',
    cancelled: 'bg-dark-text-tertiary/20 text-dark-text-tertiary',
    ongoing: 'bg-success-500/20 text-success-400 animate-pulse',
    draft: 'bg-dark-text-tertiary/20 text-dark-text-tertiary',
    registration: 'bg-primary-500/20 text-primary-400',
    completed: 'bg-dark-text-tertiary/20 text-dark-text-tertiary',
    active: 'bg-success-500/20 text-success-400',
  };
  return map[status] ?? 'bg-dark-text-tertiary/20 text-dark-text-tertiary';
};

export function useSelectedCompetition() {
  const [searchParams] = useSearchParams();
  const [competitionId, setCompetitionId] = useState<string | null>(
    () =>
      searchParams.get('competitionId') || localStorage.getItem('radiant:selectedCompetitionId'),
  );
  const select = (id: string | null) => {
    setCompetitionId(id);
    if (id) localStorage.setItem('radiant:selectedCompetitionId', id);
    else localStorage.removeItem('radiant:selectedCompetitionId');
  };
  return { competitionId, setCompetitionId: select };
}

export function CompetitionPicker({
  value,
  onChange,
  competitions,
}: {
  value: string | null;
  onChange: (id: string | null) => void;
  competitions: CompetitionData[];
}) {
  return (
    <div className="min-w-[260px]">
      <label className={labelCls}>Competition</label>
      <select
        className={inputCls}
        value={value ?? ''}
        onChange={(e) => onChange(e.target.value || null)}
      >
        <option value="">— Select competition —</option>
        {competitions.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name} ({SPORT_LABELS[c.sportType] ?? c.sportType})
          </option>
        ))}
      </select>
    </div>
  );
}

export function useCompetitions() {
  const [competitions, setCompetitions] = useState<CompetitionData[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  useEffect(() => {
    (async () => {
      try {
        const res = await competitionApi.list({ limit: 200 });
        setCompetitions(res.data ?? []);
      } catch (err: any) {
        setError(err?.message ?? 'Failed to load competitions');
      } finally {
        setLoading(false);
      }
    })();
  }, []);
  return { competitions, loading, error };
}

export function PageHeader({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3 mb-5">
      <div>
        <h1 className="text-xl font-bold text-white">{title}</h1>
        {subtitle && <p className="text-sm text-dark-text-tertiary mt-0.5">{subtitle}</p>}
      </div>
      {children}
    </div>
  );
}

export function EmptyState({ message }: { message: string }) {
  return (
    <div className="text-center py-16 text-dark-text-tertiary text-sm border border-dashed border-dark-border rounded-xl">
      {message}
    </div>
  );
}

export function ErrorBanner({ error }: { error: string }) {
  if (!error) return null;
  return (
    <div className="p-4 rounded-xl bg-danger-500/20 border border-danger-500/30 text-danger-400 text-sm mb-4">
      {error}
    </div>
  );
}

/** Format remaining ms from a server clock payload into mm:ss (for timers). */
export function formatClock(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

/** Live remaining ms: server deadline minus client now (refetch re-syncs skew). */
export function liveRemainingMs(clock: any): number {
  if (!clock) return 0;
  if (clock.timerStatus === 'running' && clock.periodEndsAt) {
    return Math.max(0, new Date(clock.periodEndsAt).getTime() - Date.now());
  }
  return Math.max(0, clock.remainingMs ?? clock.remainingNowMs ?? 0);
}

// ─── Spreadsheet import (Excel/CSV) ─────────────────────────────────────

/** Read first sheet of .xlsx/.xls/.csv with header keys normalized (lowercase, alnum only). */
export async function readSpreadsheet(file: File): Promise<Record<string, unknown>[]> {
  const XLSX = await import('xlsx');
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: 'array' });
  const sheetName = wb.SheetNames[0];
  if (!sheetName) return [];
  const rows = XLSX.utils.sheet_to_json(wb.Sheets[sheetName], {
    defval: '',
    raw: false,
  }) as Record<string, unknown>[];
  return rows.map((r) => {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(r)) {
      out[k.toLowerCase().replace(/[^a-z0-9]/g, '')] = typeof v === 'string' ? v.trim() : v;
    }
    return out;
  });
}

/** Pick first non-empty field among header aliases (already-normalized keys). */
export function pickField(row: Record<string, unknown>, aliases: string[]): string {
  for (const a of aliases) {
    const key = a.toLowerCase().replace(/[^a-z0-9]/g, '');
    const v = row[key];
    if (v !== undefined && v !== null && String(v).trim() !== '') return String(v).trim();
  }
  return '';
}

export interface ImportParseResult {
  data: Record<string, unknown>;
  error?: string;
}

export function ImportFromFile({
  title,
  description,
  templateCsv,
  templateFileName,
  parseRow,
  onImport,
  onDone,
}: {
  title: string;
  description: string;
  templateCsv: string;
  templateFileName: string;
  parseRow: (row: Record<string, unknown>) => ImportParseResult;
  onImport: (rows: Record<string, unknown>[]) => Promise<ImportResult>;
  onDone?: () => void | Promise<void>;
}) {
  const [preview, setPreview] = useState<
    { row: number; data: Record<string, unknown> | null; error?: string }[] | null
  >(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [errMsg, setErrMsg] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  const validRows = (preview ?? []).filter((p) => p.data);
  const errorRows = (preview ?? []).filter((p) => p.error);

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setMsg('');
    setErrMsg('');
    try {
      const raw = await readSpreadsheet(file);
      if (!raw.length) {
        setErrMsg('File kosong atau tidak ada baris data.');
        setPreview(null);
        return;
      }
      setPreview(
        raw.map((r, i) => {
          const parsed = parseRow(r);
          return { row: i + 2, data: parsed.error ? null : parsed.data, error: parsed.error };
        }),
      );
    } catch (e: any) {
      setErrMsg(e?.message ?? 'Gagal membaca file');
      setPreview(null);
    }
  };

  const downloadTemplate = () => {
    const blob = new Blob([templateCsv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = templateFileName;
    a.click();
    URL.revokeObjectURL(url);
  };

  const doImport = async () => {
    if (!validRows.length) return;
    setBusy(true);
    setErrMsg('');
    try {
      const s = await onImport(validRows.map((v) => v.data as Record<string, unknown>));
      const parts = [`${s.created} dibuat`];
      if (s.createdTeams) parts.push(`${s.createdTeams} tim baru`);
      if (s.createdCourts) parts.push(`${s.createdCourts} court baru`);
      if (s.skipped.length)
        parts.push(
          `${s.skipped.length} dilewati (baris ${s.skipped.map((x) => x.row).join(', ')}: ${s.skipped[0].reason})`,
        );
      if (s.failed.length)
        parts.push(`${s.failed.length} gagal (baris ${s.failed[0].row}: ${s.failed[0].reason})`);
      setMsg(`Import selesai — ${parts.join(' · ')}`);
      setPreview(null);
      if (fileRef.current) fileRef.current.value = '';
      await onDone?.();
    } catch (e: any) {
      setErrMsg(e?.message ?? 'Import gagal');
    } finally {
      setBusy(false);
    }
  };

  const previewKeys = validRows.length
    ? Object.keys(validRows[0].data as Record<string, unknown>)
    : [];

  return (
    <div className={cardCls + ' mb-4'}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-[240px] flex-1">
          <h3 className="text-white font-semibold flex items-center gap-2">
            <HiOutlineArrowUpTray className="w-5 h-5 text-primary-400" /> {title}
          </h3>
          <p className="text-xs text-dark-text-tertiary mt-1">{description}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={btnGhost} onClick={downloadTemplate}>
            <HiOutlineDocumentArrowDown className="w-4 h-4" /> Template CSV
          </button>
          <button type="button" className={btnGhost} onClick={() => fileRef.current?.click()}>
            <HiOutlineArrowUpTray className="w-4 h-4" /> Pilih File…
          </button>
          <input
            ref={fileRef}
            type="file"
            accept=".xlsx,.xls,.csv"
            className="hidden"
            onChange={(e) => void onFile(e.target.files?.[0])}
          />
        </div>
      </div>

      {errMsg && (
        <div className="mt-3 p-3 rounded-xl bg-danger-500/20 border border-danger-500/30 text-danger-400 text-sm">
          {errMsg}
        </div>
      )}
      {msg && (
        <div className="mt-3 p-3 rounded-xl bg-success-500/15 border border-success-500/30 text-success-400 text-sm">
          {msg}
        </div>
      )}

      {preview && (
        <div className="mt-4">
          <p className="text-sm text-dark-text-secondary mb-2">
            Preview: <strong className="text-white">{validRows.length} baris valid</strong>
            {errorRows.length > 0 && (
              <span className="text-danger-400">
                {' '}
                · {errorRows.length} bermasalah (baris {errorRows.map((e) => e.row).join(', ')})
              </span>
            )}
          </p>
          {validRows.length > 0 && (
            <div className="overflow-x-auto rounded-lg border border-dark-border mb-3">
              <table className="w-full">
                <thead className="border-b border-dark-border">
                  <tr>
                    {previewKeys.map((k) => (
                      <th key={k} className={thCls}>
                        {k}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {validRows.slice(0, 6).map((r) => (
                    <tr key={r.row} className="border-b border-dark-border/50">
                      {previewKeys.map((k) => (
                        <td key={k} className={tdCls}>
                          {String((r.data as Record<string, unknown>)[k] ?? '')}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
              {validRows.length > 6 && (
                <p className="px-3 py-1.5 text-[11px] text-dark-text-tertiary">
                  …dan {validRows.length - 6} baris lainnya
                </p>
              )}
            </div>
          )}
          <button
            type="button"
            className={btnPrimary}
            disabled={busy || validRows.length === 0}
            onClick={() => void doImport()}
          >
            {busy ? 'Mengimport…' : `Import ${validRows.length} Baris`}
          </button>
        </div>
      )}
    </div>
  );
}
