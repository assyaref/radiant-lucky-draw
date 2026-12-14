import { useCallback, useEffect, useState } from 'react';
import { HiOutlineTrophy } from 'react-icons/hi2';
import { competitionApi, type CompetitionMatch, type LeaderboardRow } from '@/api/competition';
import {
  PageHeader,
  ErrorBanner,
  EmptyState,
  CompetitionPicker,
  useCompetitions,
  useSelectedCompetition,
  statusBadge,
  btnGhost,
  cardCls,
  thCls,
  tdCls,
  formatClock,
  liveRemainingMs,
} from './shared';

export default function LeaderboardPage() {
  const { competitions } = useCompetitions();
  const { competitionId, setCompetitionId } = useSelectedCompetition();
  const [rows, setRows] = useState<LeaderboardRow[]>([]);
  const [bracketRounds, setBracketRounds] = useState<
    { round: number; matches: CompetitionMatch[] }[]
  >([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [view, setView] = useState<'table' | 'bracket'>('table');

  const load = useCallback(async () => {
    if (!competitionId) return;
    setLoading(true);
    try {
      const [lb, br] = await Promise.all([
        competitionApi.leaderboard(competitionId),
        competitionApi.bracket(competitionId).catch(() => null),
      ]);
      setRows(lb.data ?? []);
      setBracketRounds(br?.data?.rounds ?? []);
      setError('');
    } catch (err: any) {
      setError(err?.message ?? 'Failed to load leaderboard');
    } finally {
      setLoading(false);
    }
  }, [competitionId]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div>
      <PageHeader
        title="Leaderboard & Winners"
        subtitle="Auto-computed from finished matches using the competition ranking rules"
      >
        <div className="flex items-end gap-2">
          <div className="flex gap-2">
            <button
              className={
                view === 'table' ? btnGhost + ' !border-primary-500/50 text-white' : btnGhost
              }
              onClick={() => setView('table')}
            >
              Table
            </button>
            <button
              className={
                view === 'bracket' ? btnGhost + ' !border-primary-500/50 text-white' : btnGhost
              }
              onClick={() => setView('bracket')}
            >
              Bracket
            </button>
          </div>
          <CompetitionPicker
            competitions={competitions}
            value={competitionId}
            onChange={setCompetitionId}
          />
        </div>
      </PageHeader>

      <ErrorBanner error={error} />

      {!competitionId ? (
        <EmptyState message="Select a competition first." />
      ) : loading ? (
        <div className="text-center py-20 text-dark-text-tertiary">Loading…</div>
      ) : view === 'table' ? (
        <div className={cardCls + ' !p-0 overflow-x-auto'}>
          <table className="w-full min-w-[820px]">
            <thead className="border-b border-dark-border">
              <tr>
                <th className={thCls}>Rank</th>
                <th className={thCls}>Team / Participant</th>
                <th className={thCls}>Department</th>
                <th className={thCls}>Played</th>
                <th className={thCls}>W</th>
                <th className={thCls}>L</th>
                <th className={thCls}>D</th>
                <th className={thCls}>Sets</th>
                <th className={thCls}>Points +/-diff</th>
                <th className={thCls}>Score</th>
                <th className={thCls}>Pts</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-b border-dark-border/50">
                  <td className={tdCls}>
                    <span className="inline-flex items-center gap-1 text-white font-semibold">
                      {r.rank === 1 && <HiOutlineTrophy className="w-4 h-4 text-warning-400" />}
                      {r.rank}
                    </span>
                  </td>
                  <td className={tdCls + ' text-white font-medium'}>{r.label}</td>
                  <td className={tdCls}>{r.department ?? '—'}</td>
                  <td className={tdCls}>{r.played}</td>
                  <td className={tdCls}>{r.wins}</td>
                  <td className={tdCls}>{r.losses}</td>
                  <td className={tdCls}>{r.draws}</td>
                  <td className={tdCls}>
                    {r.setsFor}–{r.setsAgainst} ({r.setsDifference >= 0 ? '+' : ''}
                    {r.setsDifference})
                  </td>
                  <td className={tdCls}>
                    {r.pointsFor}–{r.pointsAgainst} ({r.pointDifference >= 0 ? '+' : ''}
                    {r.pointDifference})
                  </td>
                  <td className={tdCls}>{r.pointsFor}</td>
                  <td className={tdCls + ' text-white font-bold'}>{r.points}</td>
                </tr>
              ))}
              {rows.length === 0 && (
                <tr>
                  <td className={tdCls} colSpan={11}>
                    No teams/participants registered yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      ) : bracketRounds.length === 0 ? (
        <EmptyState message="No bracket matches yet — generate a single-elimination bracket under Match Schedule." />
      ) : (
        <div className="flex gap-4 overflow-x-auto pb-4">
          {bracketRounds.map(({ round, matches }) => (
            <div key={round} className="min-w-[280px] flex-1">
              <h3 className="text-white font-semibold mb-3 text-center">
                {matches[0]?.bracketLabel ?? `Round ${round}`}
              </h3>
              <div className="space-y-3">
                {matches.map((m) => (
                  <div key={m.id} className={cardCls + ' !p-4'}>
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-xs text-dark-text-tertiary">
                        Match #{m.matchNumber}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-medium ${statusBadge(m.status)}`}
                      >
                        {m.status}
                      </span>
                    </div>
                    {[
                      ['A', m.sideALabel, m.scoreA, m.setsA],
                      ['B', m.sideBLabel, m.scoreB, m.setsB],
                    ].map(([s, label, score, sets]: any) => (
                      <div
                        key={s}
                        className={`flex items-center justify-between py-1.5 ${
                          m.winnerSide === s
                            ? 'text-success-400 font-semibold'
                            : 'text-dark-text-secondary'
                        }`}
                      >
                        <span className="truncate">{label}</span>
                        <span className="tabular-nums text-sm">
                          {sets > 0 ? `${sets} · ` : ''}
                          {score}
                        </span>
                      </div>
                    ))}
                    <p className="text-[11px] text-dark-text-tertiary mt-1">
                      {m.courtName ?? ''}{' '}
                      {m.status === 'live' ? `· ${formatClock(liveRemainingMs(m.clock))}` : ''}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
