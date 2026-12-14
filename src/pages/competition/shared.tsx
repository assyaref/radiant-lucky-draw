import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { competitionApi, type CompetitionData } from '@/api/competition';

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
