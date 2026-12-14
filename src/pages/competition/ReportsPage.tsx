import { useCallback, useEffect, useState } from 'react';
import { HiOutlineDocumentArrowDown, HiOutlinePrinter } from 'react-icons/hi2';
import {
  competitionApi,
  type CompetitionMatch,
  type JudgeScore,
  type LeaderboardRow,
} from '@/api/competition';
import {
  PageHeader,
  ErrorBanner,
  EmptyState,
  CompetitionPicker,
  useCompetitions,
  useSelectedCompetition,
  btnPrimary,
  btnGhost,
  cardCls,
  thCls,
  tdCls,
} from './shared';

interface ReportData {
  competition: any;
  leaderboard: LeaderboardRow[];
  matches: CompetitionMatch[];
  judgeScores: JudgeScore[];
  generatedAt: string;
}

const csvEscape = (v: unknown) => {
  const s = v === null || v === undefined ? '' : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export default function ReportsPage() {
  const { competitions } = useCompetitions();
  const { competitionId, setCompetitionId } = useSelectedCompetition();
  const [report, setReport] = useState<ReportData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    if (!competitionId) return;
    setLoading(true);
    try {
      const res = await competitionApi.report(competitionId);
      setReport(res.data ?? null);
      setError('');
    } catch (err: any) {
      setError(err?.message ?? 'Failed to load report');
    } finally {
      setLoading(false);
    }
  }, [competitionId]);

  useEffect(() => {
    void load();
  }, [load]);

  const downloadCsv = () => {
    if (!report) return;
    const lines: string[] = [];
    lines.push(
      `RadiantOps Competition Report,${csvEscape(report.competition.name)},${csvEscape(report.generatedAt)}`,
    );
    lines.push('');
    lines.push('LEADERBOARD');
    lines.push(
      'Rank,Team/Participant,Department,Played,Wins,Losses,Draws,SetsFor,SetsAgainst,PointsFor,PointsAgainst,Points',
    );
    for (const r of report.leaderboard) {
      lines.push(
        [
          r.rank,
          csvEscape(r.label),
          csvEscape(r.department),
          r.played,
          r.wins,
          r.losses,
          r.draws,
          r.setsFor,
          r.setsAgainst,
          r.pointsFor,
          r.pointsAgainst,
          r.points,
        ].join(','),
      );
    }
    lines.push('');
    lines.push('MATCHES');
    lines.push('Round,Match#,Label,A,ScoreA,B,ScoreB,SetsA,SetsB,Status,Winner,Court,Scheduled');
    for (const m of report.matches) {
      lines.push(
        [
          m.round,
          m.matchNumber,
          csvEscape(m.bracketLabel),
          csvEscape(m.sideALabel),
          m.scoreA,
          csvEscape(m.sideBLabel),
          m.scoreB,
          m.setsA,
          m.setsB,
          m.status,
          csvEscape(m.winnerSide === 'A' ? m.sideALabel : m.winnerSide === 'B' ? m.sideBLabel : ''),
          csvEscape(m.courtName),
          csvEscape(m.scheduledAt),
        ].join(','),
      );
    }
    if (report.judgeScores.length) {
      lines.push('');
      lines.push('JUDGE SCORES');
      lines.push('Judge,Criteria,Score,Participant/Team,Notes,CreatedAt');
      for (const j of report.judgeScores) {
        lines.push(
          [
            csvEscape(j.judgeName),
            csvEscape(j.criteria),
            j.score,
            csvEscape(j.participantId ?? j.teamId ?? ''),
            csvEscape(j.notes),
            csvEscape(j.createdAt),
          ].join(','),
        );
      }
    }
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `competition-report-${report.competition.id.slice(0, 8)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const finished = report?.matches.filter((m) => m.status === 'finished').length ?? 0;
  const live =
    report?.matches.filter((m) => m.status === 'live' || m.status === 'paused').length ?? 0;

  return (
    <div>
      <PageHeader
        title="Competition Reports"
        subtitle="Leaderboard, results and judge scores — export to CSV or print"
      >
        <div className="flex items-end gap-2">
          <button className={btnGhost} disabled={!report} onClick={() => window.print()}>
            <HiOutlinePrinter className="w-4 h-4" /> Print
          </button>
          <button className={btnPrimary} disabled={!report} onClick={downloadCsv}>
            <HiOutlineDocumentArrowDown className="w-4 h-4" /> Export CSV
          </button>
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
        <div className="text-center py-20 text-dark-text-tertiary">Loading report…</div>
      ) : !report ? (
        <EmptyState message="No report data." />
      ) : (
        <div className="space-y-4 print:text-black">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            {[
              { label: 'Competition', value: report.competition.name },
              { label: 'Sport', value: String(report.competition.sportType).replace(/_/g, ' ') },
              { label: 'Matches finished / live', value: `${finished} / ${live}` },
              { label: 'Generated', value: new Date(report.generatedAt).toLocaleString() },
            ].map((s) => (
              <div key={s.label} className={cardCls + ' !p-4'}>
                <p className="text-sm font-semibold text-white truncate">{s.value}</p>
                <p className="text-[11px] uppercase tracking-wider text-dark-text-tertiary">
                  {s.label}
                </p>
              </div>
            ))}
          </div>

          <div className={cardCls + ' !p-0 overflow-x-auto'}>
            <table className="w-full min-w-[760px]">
              <thead className="border-b border-dark-border">
                <tr>
                  <th className={thCls}>Final Standings</th>
                  <th className={thCls}>Played</th>
                  <th className={thCls}>W–L–D</th>
                  <th className={thCls}>Sets</th>
                  <th className={thCls}>Points</th>
                </tr>
              </thead>
              <tbody>
                {report.leaderboard.map((r) => (
                  <tr key={r.id} className="border-b border-dark-border/50">
                    <td className={tdCls + ' text-white font-medium'}>
                      #{r.rank} {r.label}
                    </td>
                    <td className={tdCls}>{r.played}</td>
                    <td className={tdCls}>
                      {r.wins}–{r.losses}–{r.draws}
                    </td>
                    <td className={tdCls}>
                      {r.setsFor}–{r.setsAgainst}
                    </td>
                    <td className={tdCls + ' text-white font-bold'}>{r.points}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className={cardCls + ' !p-0 overflow-x-auto'}>
            <table className="w-full min-w-[820px]">
              <thead className="border-b border-dark-border">
                <tr>
                  <th className={thCls}>Match</th>
                  <th className={thCls}>Result</th>
                  <th className={thCls}>Status</th>
                  <th className={thCls}>Court</th>
                  <th className={thCls}>Scheduled</th>
                </tr>
              </thead>
              <tbody>
                {report.matches.map((m) => (
                  <tr key={m.id} className="border-b border-dark-border/50">
                    <td className={tdCls + ' text-white'}>
                      R{m.round} #{m.matchNumber} · {m.sideALabel} vs {m.sideBLabel}
                    </td>
                    <td className={tdCls}>
                      {m.setsA > 0 || m.setsB > 0 ? `${m.setsA}–${m.setsB} · ` : ''}
                      {m.scoreA}–{m.scoreB}
                      {m.winnerSide && (
                        <span className="text-success-400">
                          {' '}
                          · Winner: {m.winnerSide === 'A' ? m.sideALabel : m.sideBLabel}
                        </span>
                      )}
                    </td>
                    <td className={tdCls}>{m.status}</td>
                    <td className={tdCls}>{m.courtName ?? '—'}</td>
                    <td className={tdCls}>
                      {m.scheduledAt ? new Date(m.scheduledAt).toLocaleString() : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
