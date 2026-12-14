import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  competitionApi,
  type CompetitionCourt,
  type CompetitionMatch,
  type MatchStatus,
} from '@/api/competition';
import { userApi, type ManagedUser } from '@/api/user';
import {
  PageHeader,
  ErrorBanner,
  EmptyState,
  CompetitionPicker,
  useCompetitions,
  useSelectedCompetition,
  statusBadge,
  inputCls,
  btnGhost,
  btnPrimary,
  cardCls,
  thCls,
  tdCls,
} from './shared';

const STATUSES: MatchStatus[] = ['scheduled', 'ready', 'live', 'paused', 'finished', 'cancelled'];
const PAGE_SIZE = 15;

export default function MatchManagementPage() {
  const navigate = useNavigate();
  const { competitions } = useCompetitions();
  const { competitionId, setCompetitionId } = useSelectedCompetition();
  const [matches, setMatches] = useState<CompetitionMatch[]>([]);
  const [courts, setCourts] = useState<CompetitionCourt[]>([]);
  const [users, setUsers] = useState<ManagedUser[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [courtFilter, setCourtFilter] = useState('');
  const [page, setPage] = useState(1);

  const load = useCallback(async () => {
    if (!competitionId) return;
    setLoading(true);
    try {
      const [m, c, u] = await Promise.all([
        competitionApi.matches.listByCompetition(competitionId, { limit: 500 }),
        competitionApi.courts.list(competitionId),
        userApi.list({ limit: 100 }).catch(() => null),
      ]);
      setMatches(m.data ?? []);
      setCourts(c.data ?? []);
      setUsers(u?.data ?? []);
      setError('');
    } catch (err: any) {
      setError(err?.message ?? 'Failed to load matches');
    } finally {
      setLoading(false);
    }
  }, [competitionId]);

  useEffect(() => {
    void load();
  }, [load]);

  const filtered = useMemo(
    () =>
      matches.filter(
        (m) =>
          (!statusFilter || m.status === statusFilter) &&
          (!courtFilter || m.courtId === courtFilter) &&
          (!search ||
            `${m.sideALabel} ${m.sideBLabel}`.toLowerCase().includes(search.toLowerCase())),
      ),
    [matches, search, statusFilter, courtFilter],
  );

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const pageRows = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const patch = async (id: string, payload: Partial<CompetitionMatch>, confirmMsg?: string) => {
    if (confirmMsg && !window.confirm(confirmMsg)) return;
    try {
      await competitionApi.matches.update(id, payload);
      await load();
    } catch (err: any) {
      setError(err?.message ?? 'Update failed');
    }
  };

  const finish = async (m: CompetitionMatch) => {
    if (!window.confirm(`Finish match #${m.matchNumber} (${m.sideALabel} vs ${m.sideBLabel})?`))
      return;
    try {
      await competitionApi.matches.finish(m.id, null);
      await load();
    } catch (err: any) {
      setError(
        err?.message ??
          'Finish failed — match may be tied under current rules; decide a winner in Score Management.',
      );
    }
  };

  return (
    <div>
      <PageHeader
        title="Match Management"
        subtitle="All matches: status, court, operator, schedule and quick actions"
      >
        <CompetitionPicker
          competitions={competitions}
          value={competitionId}
          onChange={setCompetitionId}
        />
      </PageHeader>

      <ErrorBanner error={error} />

      {!competitionId ? (
        <EmptyState message="Select a competition first." />
      ) : loading ? (
        <div className="text-center py-20 text-dark-text-tertiary">Loading…</div>
      ) : (
        <>
          <div className="flex flex-wrap gap-2 mb-4">
            <input
              className={inputCls + ' !w-64'}
              placeholder="Search teams…"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
            />
            <select
              className={inputCls + ' !w-44'}
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
            >
              <option value="">All statuses</option>
              {STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
            <select
              className={inputCls + ' !w-44'}
              value={courtFilter}
              onChange={(e) => {
                setCourtFilter(e.target.value);
                setPage(1);
              }}
            >
              <option value="">All courts</option>
              {courts.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <span className="text-sm text-dark-text-tertiary self-center">
              {filtered.length} matches
            </span>
          </div>

          <div className={cardCls + ' !p-0 overflow-x-auto'}>
            <table className="w-full min-w-[900px]">
              <thead className="border-b border-dark-border">
                <tr>
                  <th className={thCls}>Match</th>
                  <th className={thCls}>Score</th>
                  <th className={thCls}>Status</th>
                  <th className={thCls}>Court</th>
                  <th className={thCls}>Operator</th>
                  <th className={thCls}>Scheduled</th>
                  <th className={thCls}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {pageRows.map((m) => (
                  <tr key={m.id} className="border-b border-dark-border/50 align-top">
                    <td className={tdCls}>
                      <span className="text-white font-medium">
                        #{m.matchNumber} · R{m.round} {m.sideALabel} vs {m.sideBLabel}
                      </span>
                      {m.bracketLabel && (
                        <span className="block text-xs text-dark-text-tertiary">
                          {m.bracketLabel}
                        </span>
                      )}
                    </td>
                    <td className={tdCls + ' whitespace-nowrap'}>
                      {m.setsA > 0 || m.setsB > 0 ? `${m.setsA}–${m.setsB} · ` : ''}
                      {m.scoreA}–{m.scoreB}
                      {m.winnerSide && (
                        <span className="block text-xs text-success-400">
                          Winner: {m.winnerSide === 'A' ? m.sideALabel : m.sideBLabel}
                        </span>
                      )}
                    </td>
                    <td className={tdCls}>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-medium ${statusBadge(m.status)}`}
                      >
                        {m.status}
                      </span>
                      <select
                        className="mt-1.5 block rounded-lg bg-dark-surface-tertiary border border-dark-border px-2 py-1 text-xs text-white"
                        value={m.status}
                        onChange={(e) =>
                          patch(
                            m.id,
                            { status: e.target.value as MatchStatus },
                            `Set match status to ${e.target.value}?`,
                          )
                        }
                      >
                        {STATUSES.map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className={tdCls}>
                      <select
                        className="rounded-lg bg-dark-surface-tertiary border border-dark-border px-2 py-1 text-xs text-white"
                        value={m.courtId ?? ''}
                        onChange={(e) => patch(m.id, { courtId: e.target.value || null })}
                      >
                        <option value="">—</option>
                        {courts.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className={tdCls}>
                      <select
                        className="rounded-lg bg-dark-surface-tertiary border border-dark-border px-2 py-1 text-xs text-white"
                        value={m.operatorId ?? ''}
                        onChange={(e) => patch(m.id, { operatorId: e.target.value || null })}
                      >
                        <option value="">Unassigned</option>
                        {users.map((u) => (
                          <option key={u.id} value={u.id}>
                            {u.username} ({u.roleLabel})
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className={tdCls}>
                      <input
                        type="datetime-local"
                        className="rounded-lg bg-dark-surface-tertiary border border-dark-border px-2 py-1 text-xs text-white"
                        defaultValue={m.scheduledAt ? m.scheduledAt.slice(0, 16) : ''}
                        onBlur={(e) =>
                          patch(m.id, {
                            scheduledAt: e.target.value
                              ? new Date(e.target.value).toISOString()
                              : null,
                          } as any)
                        }
                      />
                    </td>
                    <td className={tdCls + ' whitespace-nowrap space-x-1.5'}>
                      <button
                        className={btnPrimary + ' !px-2.5 !py-1.5 text-xs'}
                        onClick={() =>
                          navigate(
                            `/operator/competition/score?competitionId=${competitionId}&matchId=${m.id}`,
                          )
                        }
                      >
                        Score
                      </button>
                      {m.status !== 'finished' && m.status !== 'cancelled' && (
                        <button
                          className={btnGhost + ' !px-2.5 !py-1.5 text-xs'}
                          onClick={() => finish(m)}
                        >
                          Finish
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
                {pageRows.length === 0 && (
                  <tr>
                    <td className={tdCls} colSpan={7}>
                      No matches match the filters.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <div className="flex items-center justify-between mt-3">
            <span className="text-xs text-dark-text-tertiary">
              Page {page} of {totalPages}
            </span>
            <div className="flex gap-2">
              <button
                className={btnGhost + ' !py-1.5 text-xs'}
                disabled={page <= 1}
                onClick={() => setPage((p) => p - 1)}
              >
                Prev
              </button>
              <button
                className={btnGhost + ' !py-1.5 text-xs'}
                disabled={page >= totalPages}
                onClick={() => setPage((p) => p + 1)}
              >
                Next
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
