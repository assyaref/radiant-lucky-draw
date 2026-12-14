import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  competitionApi,
  type CompetitionMatch,
  type JudgeScore,
  type MatchDetail,
} from '@/api/competition';
import {
  PageHeader,
  ErrorBanner,
  EmptyState,
  CompetitionPicker,
  useCompetitions,
  useSelectedCompetition,
  SPORT_LABELS,
  statusBadge,
  inputCls,
  labelCls,
  btnPrimary,
  btnGhost,
  btnDanger,
  cardCls,
  formatClock,
  liveRemainingMs,
} from './shared';

const uid = () => (crypto as any).randomUUID?.() ?? `${Date.now()}-${Math.random()}`;

function SidePanel({
  side,
  detail,
  sport,
  state,
  busy,
  finished,
  customMode,
  customPoints,
  onScore,
}: {
  side: 'A' | 'B';
  detail: MatchDetail | null;
  sport: string;
  state: MatchDetail['state'];
  busy: boolean;
  finished: boolean;
  customMode: string;
  customPoints: number;
  onScore: (side: 'A' | 'B', type: string, points?: number) => void;
}) {
  const label = side === 'A' ? detail?.sideALabel : detail?.sideBLabel;
  const bigScore =
    sport === 'futsal' || sport === 'custom'
      ? side === 'A'
        ? detail?.scoreA
        : detail?.scoreB
      : side === 'A'
        ? detail?.scoreA
        : detail?.scoreB;
  const isServer = (sport === 'table_tennis' || sport === 'badminton') && state?.server === side;
  return (
    <div className={cardCls + ' flex-1 text-center'}>
      <p className="text-sm font-semibold text-dark-text-tertiary uppercase tracking-wider truncate">
        {label}
        {isServer && (
          <span className="ml-2 text-primary-400" title="Serving">
            ● serve
          </span>
        )}
      </p>
      <p className="text-7xl font-black text-white my-3 tabular-nums">{bigScore ?? 0}</p>
      <p className="text-sm text-dark-text-tertiary mb-4">
        {sport === 'futsal' &&
          `Fouls: ${side === 'A' ? (state?.foulsA ?? 0) : (state?.foulsB ?? 0)}${(side === 'A' ? state?.foulOutA : state?.foulOutB) ? ' · FOUL LIMIT' : ''} · Timeouts: ${side === 'A' ? (state?.timeoutsA ?? 0) : (state?.timeoutsB ?? 0)}`}
        {(sport === 'table_tennis' || sport === 'badminton') &&
          `Games: ${side === 'A' ? (state?.setsA ?? 0) : (state?.setsB ?? 0)}`}
        {sport === 'custom' &&
          `Rounds: ${side === 'A' ? (state?.setsA ?? 0) : (state?.setsB ?? 0)}`}
      </p>
      <div className="flex flex-col gap-2">
        {sport === 'futsal' && (
          <>
            <button
              className={btnPrimary + ' justify-center !py-3 text-base'}
              disabled={busy || finished}
              onClick={() => onScore(side, 'goal')}
            >
              + Goal
            </button>
            <div className="flex gap-2">
              <button
                className={btnGhost + ' flex-1 justify-center'}
                disabled={busy || finished}
                onClick={() => onScore(side, 'foul')}
              >
                + Foul
              </button>
              <button
                className={btnGhost + ' flex-1 justify-center'}
                disabled={busy || finished}
                onClick={() => onScore(side, 'timeout')}
              >
                Timeout
              </button>
            </div>
            {state?.awaitingShootout && (
              <div className="flex gap-2">
                <button
                  className={btnPrimary + ' flex-1 justify-center'}
                  disabled={busy}
                  onClick={() => onScore(side, 'shootout_goal')}
                >
                  Shootout Goal
                </button>
                <button
                  className={btnGhost + ' flex-1 justify-center'}
                  disabled={busy}
                  onClick={() => onScore(side, 'shootout_miss')}
                >
                  Shootout Miss
                </button>
              </div>
            )}
            {state?.awaitingShootout && (
              <p className="text-xs text-dark-text-tertiary">
                Shootout: {state.penA}–{state.penB}
              </p>
            )}
          </>
        )}
        {(sport === 'table_tennis' || sport === 'badminton') && (
          <button
            className={btnPrimary + ' justify-center !py-4 text-lg'}
            disabled={busy || finished}
            onClick={() => onScore(side, 'point')}
          >
            + Point
          </button>
        )}
        {sport === 'custom' && customMode === 'rounds' && (
          <button
            className={btnPrimary + ' justify-center !py-3 text-base'}
            disabled={busy || finished}
            onClick={() => onScore(side, 'round_win')}
          >
            Win Round
          </button>
        )}
        {sport === 'custom' && customMode !== 'rounds' && customMode !== 'judge' && (
          <>
            <button
              className={btnPrimary + ' justify-center !py-3 text-base'}
              disabled={busy || finished}
              onClick={() => onScore(side, 'point', customPoints)}
            >
              + Points
            </button>
            <div className="flex gap-2">
              <button
                className={btnGhost + ' flex-1 justify-center'}
                disabled={busy || finished}
                onClick={() => onScore(side, 'penalty')}
              >
                − Penalty
              </button>
              <button
                className={btnGhost + ' flex-1 justify-center'}
                disabled={busy || finished}
                onClick={() => onScore(side, 'bonus')}
              >
                + Bonus
              </button>
            </div>
          </>
        )}
        {sport === 'custom' && customMode === 'judge' && (
          <p className="text-xs text-dark-text-tertiary">
            Use the Judge Score form below. Totals: A {state?.judgeA ?? 0} · B {state?.judgeB ?? 0}
          </p>
        )}
      </div>
    </div>
  );
}

export default function ScoreConsolePage() {
  const { competitions } = useCompetitions();
  const { competitionId, setCompetitionId } = useSelectedCompetition();
  const [searchParams] = useSearchParams();
  const [matches, setMatches] = useState<CompetitionMatch[]>([]);
  const [selectedMatchId, setSelectedMatchId] = useState<string | null>(
    searchParams.get('matchId'),
  );
  const [detail, setDetail] = useState<MatchDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [nowTick, setNowTick] = useState(() => Date.now());
  const [customPoints, setCustomPoints] = useState(1);
  const [judgeScores, setJudgeScores] = useState<JudgeScore[]>([]);
  const [judgeForm, setJudgeForm] = useState({
    side: 'A' as 'A' | 'B',
    criteria: 'Performance',
    score: '',
  });
  const actionSeq = useRef(0);

  // 500ms tick only re-renders the clock (server deadline is authoritative)
  useEffect(() => {
    const t = setInterval(() => setNowTick(Date.now()), 500);
    return () => clearInterval(t);
  }, []);

  const loadMatches = useCallback(async () => {
    if (!competitionId) return;
    try {
      const res = await competitionApi.matches.listByCompetition(competitionId, { limit: 200 });
      const list = res.data ?? [];
      setMatches(list);
      if (!selectedMatchId && list.length) {
        const preferred =
          list.find((m) => m.status === 'live' || m.status === 'paused') ??
          list.find((m) => m.status === 'ready' || m.status === 'scheduled') ??
          list[0];
        setSelectedMatchId(preferred.id);
      }
    } catch (err: any) {
      setError(err?.message ?? 'Failed to load matches');
    }
  }, [competitionId, selectedMatchId]);

  const loadDetail = useCallback(async () => {
    if (!selectedMatchId) {
      setDetail(null);
      return;
    }
    setLoading(true);
    try {
      const res = await competitionApi.matches.getById(selectedMatchId);
      setDetail(res.data ?? null);
      setError('');
    } catch (err: any) {
      setError(err?.message ?? 'Failed to load match');
    } finally {
      setLoading(false);
    }
  }, [selectedMatchId]);

  const loadJudges = useCallback(async () => {
    if (!competitionId) return;
    try {
      const res = await competitionApi.judgeScores.list(competitionId);
      setJudgeScores(
        (res.data ?? []).filter((j) => !selectedMatchId || j.matchId === selectedMatchId),
      );
    } catch {
      setJudgeScores([]);
    }
  }, [competitionId, selectedMatchId]);

  useEffect(() => {
    void loadMatches();
  }, [loadMatches]);

  useEffect(() => {
    void loadDetail();
    void loadJudges();
  }, [loadDetail, loadJudges]);

  const run = async (fn: () => Promise<any>, confirmMsg?: string) => {
    if (confirmMsg && !window.confirm(confirmMsg)) return;
    setBusy(true);
    try {
      await fn();
      await loadDetail();
      await loadMatches();
      setError('');
    } catch (err: any) {
      setError(err?.message ?? 'Action failed');
    } finally {
      setBusy(false);
    }
  };

  if (!competitionId) {
    return (
      <div>
        <PageHeader title="Score Management" subtitle="Live scoring console per match" />
        <CompetitionPicker competitions={competitions} value={null} onChange={setCompetitionId} />
        <div className="mt-4">
          <EmptyState message="Select a competition first." />
        </div>
      </div>
    );
  }

  const sport =
    detail?.competition?.sportType ??
    competitions.find((c) => c.id === competitionId)?.sportType ??
    'custom';
  const state = detail?.state;
  const finished = detail?.status === 'finished' || detail?.status === 'cancelled';
  const customMode = (detail?.rules as any)?.custom?.mode ?? 'points';
  const remaining = detail ? liveRemainingMs(detail.clock) : 0;
  void nowTick;

  const score = (side: 'A' | 'B', type: string, points?: number) =>
    run(() =>
      competitionApi.matches.score(detail!.id, {
        side,
        type,
        points,
        idempotencyKey: `ui-${detail!.id}-${++actionSeq.current}-${uid()}`,
      }),
    );

  const timer = (action: 'start' | 'pause' | 'resume' | 'reset' | 'end_period') =>
    run(
      () => competitionApi.matches.timer(detail!.id, { action }),
      action === 'end_period'
        ? 'End the current period? This records period_end and pauses the clock.'
        : undefined,
    );

  const finish = () =>
    run(
      async () => {
        const w = window.prompt(
          'Finish match. Winner side: A, B, or empty for draw (if rules allow):',
          '',
        );
        await competitionApi.matches.finish(detail!.id, w === 'A' || w === 'B' ? w : null);
      },
      finished ? undefined : 'Finish this match? The winner will auto-advance in the bracket.',
    );

  const correct = () =>
    run(async () => {
      const a = window.prompt(
        `Correct score for ${detail!.sideALabel} (current in-game score: ${detail!.scoreA})`,
      );
      if (a === null) return;
      const b = window.prompt(
        `Correct score for ${detail!.sideBLabel} (current: ${detail!.scoreB})`,
      );
      if (b === null) return;
      await competitionApi.matches.correctScore(detail!.id, {
        scoreA: Number(a),
        scoreB: Number(b),
      });
    }, 'Apply a score correction? It is stored as a correction event (auditable), not an overwrite.');

  const submitJudge = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail) return;
    const entityId =
      judgeForm.side === 'A'
        ? (detail.teamAId ?? detail.participantAId)
        : (detail.teamBId ?? detail.participantBId);
    await run(() =>
      competitionApi.judgeScores.create(competitionId, {
        matchId: detail.id,
        criteria: judgeForm.criteria,
        score: Number(judgeForm.score),
        ...(detail.teamAId || detail.teamBId ? { teamId: entityId } : { participantId: entityId }),
      }),
    );
    await loadJudges();
  };

  return (
    <div>
      <PageHeader
        title={`Score Management — ${SPORT_LABELS[sport] ?? sport}`}
        subtitle="Server-authoritative scoring: every tap is persisted as an event, then broadcast to TV displays"
      >
        <CompetitionPicker
          competitions={competitions}
          value={competitionId}
          onChange={(id) => {
            setCompetitionId(id);
            setSelectedMatchId(null);
            setDetail(null);
          }}
        />
      </PageHeader>

      <ErrorBanner error={error} />

      <div className={cardCls + ' mb-4 flex flex-wrap items-end gap-3'}>
        <div className="flex-1 min-w-[280px]">
          <label className={labelCls}>Match</label>
          <select
            className={inputCls}
            value={selectedMatchId ?? ''}
            onChange={(e) => setSelectedMatchId(e.target.value || null)}
          >
            <option value="">Select match</option>
            {matches.map((m) => (
              <option key={m.id} value={m.id}>
                #{m.matchNumber} · R{m.round} · {m.sideALabel} vs {m.sideBLabel} ({m.status})
              </option>
            ))}
          </select>
        </div>
        {detail && (
          <span
            className={`px-3 py-1 rounded-full text-xs font-medium ${statusBadge(detail.status)}`}
          >
            {detail.status}
          </span>
        )}
        {sport === 'custom' && (
          <div className="w-32">
            <label className={labelCls}>Points / tap</label>
            <input
              type="number"
              className={inputCls}
              value={customPoints}
              onChange={(e) => setCustomPoints(Number(e.target.value))}
            />
          </div>
        )}
      </div>

      {!selectedMatchId ? (
        <EmptyState message="No matches for this competition yet — create/generate them under Match Schedule." />
      ) : loading || !detail ? (
        <div className="text-center py-20 text-dark-text-tertiary">Loading match…</div>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-center gap-3">
            <span className="text-sm text-dark-text-tertiary">
              {sport === 'futsal'
                ? `Period ${state?.period ?? detail.period}${state?.extraTime ? ' (Extra Time)' : ''}`
                : `Game ${state?.game ?? 1}`}
            </span>
            <span className="text-3xl font-bold text-white tabular-nums bg-dark-surface-secondary border border-dark-border rounded-xl px-4 py-1.5">
              {formatClock(remaining)}
            </span>
            <span className="text-xs text-dark-text-tertiary">
              {detail.clock?.timerStatus} · {detail.courtName ?? 'No court'} · server-synced
            </span>
            {sport === 'badminton' && state?.changeEnds && (
              <span className="px-2 py-1 rounded-full bg-warning-500/20 text-warning-400 text-xs font-medium">
                CHANGE ENDS
              </span>
            )}
            {state?.awaitingShootout && (
              <span className="px-2 py-1 rounded-full bg-primary-500/20 text-primary-400 text-xs font-medium">
                PENALTY SHOOTOUT
              </span>
            )}
            {finished && (
              <span className="text-sm text-success-400 font-medium">
                Finished
                {state?.winner
                  ? ` — Winner: ${state.winner === 'A' ? detail.sideALabel : detail.sideBLabel}`
                  : ' — Draw'}
                {state?.winReason ? ` (${state.winReason.replace(/_/g, ' ')})` : ''}
              </span>
            )}
          </div>

          <div className="flex flex-col lg:flex-row gap-4">
            <SidePanel
              side="A"
              detail={detail}
              sport={sport}
              state={state}
              busy={busy}
              finished={finished}
              customMode={customMode}
              customPoints={customPoints}
              onScore={score}
            />
            <div className="flex lg:flex-col items-center justify-center gap-2 text-dark-text-tertiary font-bold">
              <span className="text-xl">VS</span>
              {(sport === 'table_tennis' || sport === 'badminton') && (
                <span className="text-xs text-center">
                  Sets {state?.setsA ?? 0}–{state?.setsB ?? 0}
                </span>
              )}
            </div>
            <SidePanel
              side="B"
              detail={detail}
              sport={sport}
              state={state}
              busy={busy}
              finished={finished}
              customMode={customMode}
              customPoints={customPoints}
              onScore={score}
            />
          </div>

          {(sport === 'table_tennis' || sport === 'badminton') &&
            (state?.history?.length ?? 0) > 0 && (
              <div className={cardCls}>
                <h3 className="text-white font-semibold mb-2">Games history</h3>
                <div className="flex flex-wrap gap-2">
                  {state!.history.map((g) => (
                    <span
                      key={g.game}
                      className="rounded-lg border border-dark-border bg-dark-surface-tertiary px-3 py-1.5 text-sm text-white"
                    >
                      G{g.game}: {g.a}–{g.b}
                    </span>
                  ))}
                </div>
              </div>
            )}

          <div className={cardCls}>
            <h3 className="text-white font-semibold mb-3">Match controls</h3>
            <div className="flex flex-wrap gap-2">
              <button
                className={btnPrimary}
                disabled={busy || finished}
                onClick={() => timer('start')}
              >
                ▶ Start Clock
              </button>
              <button
                className={btnGhost}
                disabled={busy || finished}
                onClick={() => timer('pause')}
              >
                ❚❚ Pause
              </button>
              <button
                className={btnGhost}
                disabled={busy || finished}
                onClick={() => timer('resume')}
              >
                Resume
              </button>
              <button
                className={btnGhost}
                disabled={busy || finished}
                onClick={() => timer('reset')}
              >
                Reset Clock
              </button>
              {sport === 'futsal' && (
                <button
                  className={btnGhost}
                  disabled={busy || finished}
                  onClick={() => timer('end_period')}
                >
                  End Period / Half
                </button>
              )}
              <span className="w-px bg-dark-border mx-1" />
              <button
                className={btnGhost}
                disabled={busy}
                onClick={() =>
                  run(
                    () => competitionApi.matches.undoScore(detail.id),
                    'Undo the last score event?',
                  )
                }
              >
                ↩ Undo Last
              </button>
              <button className={btnGhost} disabled={busy || finished} onClick={correct}>
                Correct Score…
              </button>
              <button className={btnDanger} disabled={busy || finished} onClick={finish}>
                Finish Match
              </button>
            </div>
          </div>

          {sport === 'custom' && customMode === 'judge' && (
            <form
              onSubmit={submitJudge}
              className={cardCls + ' grid grid-cols-2 md:grid-cols-5 gap-3 items-end'}
            >
              <div>
                <label className={labelCls}>Side</label>
                <select
                  className={inputCls}
                  value={judgeForm.side}
                  onChange={(e) =>
                    setJudgeForm({ ...judgeForm, side: e.target.value as 'A' | 'B' })
                  }
                >
                  <option value="A">{detail.sideALabel}</option>
                  <option value="B">{detail.sideBLabel}</option>
                </select>
              </div>
              <div>
                <label className={labelCls}>Criteria</label>
                <input
                  className={inputCls}
                  value={judgeForm.criteria}
                  onChange={(e) => setJudgeForm({ ...judgeForm, criteria: e.target.value })}
                />
              </div>
              <div>
                <label className={labelCls}>Score</label>
                <input
                  type="number"
                  step="0.1"
                  className={inputCls}
                  value={judgeForm.score}
                  onChange={(e) => setJudgeForm({ ...judgeForm, score: e.target.value })}
                  required
                />
              </div>
              <button className={btnPrimary} disabled={busy} type="submit">
                Submit Judge Score
              </button>
              <div className="text-xs text-dark-text-tertiary">
                {judgeScores.length} judge score(s) for this match
              </div>
            </form>
          )}

          <div className={cardCls}>
            <h3 className="text-white font-semibold mb-2">Event history</h3>
            <div className="space-y-1 max-h-56 overflow-y-auto">
              {(detail.events ?? [])
                .slice()
                .reverse()
                .map((ev) => (
                  <div
                    key={ev.id}
                    className={`flex justify-between text-xs rounded-lg px-3 py-1.5 border border-dark-border/60 ${ev.undoneAt ? 'opacity-40 line-through' : ''}`}
                  >
                    <span className="text-dark-text-secondary">
                      {new Date(ev.createdAt).toLocaleTimeString()} · {ev.type}
                      {ev.side ? ` · Side ${ev.side}` : ''} · +{ev.points}
                    </span>
                    <span className="text-dark-text-tertiary">
                      {ev.undoneAt ? 'undone' : 'active'}
                    </span>
                  </div>
                ))}
              {(detail.events ?? []).length === 0 && (
                <p className="text-sm text-dark-text-tertiary">No events yet.</p>
              )}
            </div>
          </div>

          <button className={btnGhost} onClick={() => void loadDetail()}>
            ↻ Refresh from server
          </button>
        </div>
      )}
    </div>
  );
}
