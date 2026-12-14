import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  competitionApi,
  type CompetitionMatch,
  type JudgeScore,
  type LeaderboardRow,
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
  thCls,
  tdCls,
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
  // Live Score Manual panel (reference-style stepper + presets)
  const [manualEnabled, setManualEnabled] = useState(true);
  const [manualA, setManualA] = useState(0);
  const [manualB, setManualB] = useState(0);
  const [standings, setStandings] = useState<LeaderboardRow[]>([]);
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

  // Sync manual counters whenever the server score for the selected match changes
  useEffect(() => {
    if (detail) {
      setManualA(detail.scoreA);
      setManualB(detail.scoreB);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [detail?.id, detail?.scoreA, detail?.scoreB]);

  // Standing Sementara — refetch whenever match detail reloads (after actions)
  useEffect(() => {
    if (!competitionId) return;
    competitionApi
      .leaderboard(competitionId)
      .then((r) => setStandings(r.data ?? []))
      .catch(() => setStandings([]));
  }, [competitionId, detail]);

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

  // ─── Live Score Manual ──────────────────────────────────────
  const manualType =
    sport === 'futsal'
      ? 'goal'
      : sport === 'custom' && customMode === 'rounds'
        ? 'round_win'
        : 'point';
  const manualIsCustomPoints =
    sport === 'custom' && customMode !== 'rounds' && customMode !== 'judge';

  /** Instant preset (+1/+2/+3): records real score events right away. */
  const manualPreset = async (side: 'A' | 'B', delta: number) => {
    if (!manualEnabled || busy || finished || !detail) return;
    if (manualIsCustomPoints) {
      await score(side, manualType, delta);
      return;
    }
    // Rally/goal sports score one event per unit so rules (service rotation,
    // half state, win-by-2) evolve exactly as with the main score buttons.
    for (let i = 0; i < delta; i++) {
      await score(side, manualType, 1);
    }
  };

  const stepManual = (side: 'A' | 'B', delta: number) => {
    if (!manualEnabled || finished) return;
    if (side === 'A') setManualA((v) => Math.max(0, v + delta));
    else setManualB((v) => Math.max(0, v + delta));
  };

  /** Apply the stepper numbers: positive deltas become score events, any
   *  decrease goes through the auditable correction endpoint. */
  const applyManualScores = () => {
    if (!detail || busy || finished || !manualEnabled) return;
    const dA = manualA - detail.scoreA;
    const dB = manualB - detail.scoreB;
    if (dA === 0 && dB === 0) return;
    void run(async () => {
      if (dA < 0 || dB < 0) {
        await competitionApi.matches.correctScore(detail.id, {
          scoreA: manualA,
          scoreB: manualB,
        });
        return;
      }
      const fire = async (side: 'A' | 'B', delta: number) => {
        if (delta <= 0) return;
        if (manualIsCustomPoints) {
          await competitionApi.matches.score(detail.id, {
            side,
            type: manualType,
            points: delta,
            idempotencyKey: `ui-${detail.id}-${++actionSeq.current}-${uid()}`,
          });
        } else {
          for (let i = 0; i < delta; i++) {
            await competitionApi.matches.score(detail.id, {
              side,
              type: manualType,
              points: 1,
              idempotencyKey: `ui-${detail.id}-${++actionSeq.current}-${uid()}`,
            });
          }
        }
      };
      await fire('A', dA);
      await fire('B', dB);
    });
  };

  const resetManual = () => {
    if (!detail) return;
    setManualA(detail.scoreA);
    setManualB(detail.scoreB);
  };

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

          {/* ─── Live Score Manual (reference-style quick input) ─── */}
          <div className={cardCls + (!manualEnabled ? ' opacity-60' : '')}>
            <div className="flex items-start justify-between gap-3 mb-1">
              <div>
                <h3 className="text-white font-semibold">Live Score Manual</h3>
                <p className="text-xs text-dark-text-tertiary">
                  Input skor secara manual dengan cepat — tombol +1/+2/+3 langsung tercatat sebagai
                  event; angka stepper bisa dikoreksi lalu tekan Update Skor.
                </p>
              </div>
              <label className="flex items-center gap-2 shrink-0 cursor-pointer">
                <span className="text-xs text-dark-text-secondary">
                  {manualEnabled ? 'Aktif' : 'Nonaktif'}
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={manualEnabled}
                  aria-label="Toggle Live Score Manual"
                  onClick={() => setManualEnabled((v) => !v)}
                  className={`relative h-6 w-11 rounded-full transition-colors ${manualEnabled ? 'bg-primary-500' : 'bg-dark-surface-tertiary border border-dark-border'}`}
                >
                  <span
                    className={`absolute top-0.5 h-5 w-5 rounded-full bg-white transition-all ${manualEnabled ? 'left-[22px]' : 'left-0.5'}`}
                  />
                </button>
              </label>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-[1fr_auto_1fr] gap-4 items-center mt-3">
              {[
                { side: 'A' as const, label: detail.sideALabel, value: manualA },
                { side: 'B' as const, label: detail.sideBLabel, value: manualB },
              ].map(({ side, label, value }) => (
                <div
                  key={side}
                  className={`flex flex-col items-center gap-2 ${side === 'A' ? 'lg:order-1' : 'lg:order-3'}`}
                >
                  <span className="text-sm font-semibold text-white truncate max-w-full">
                    {label}
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      className={btnGhost + ' !px-3 !py-2 text-lg leading-none'}
                      disabled={busy || finished || !manualEnabled}
                      onClick={() => stepManual(side, -1)}
                      aria-label={`Decrease ${label}`}
                    >
                      −
                    </button>
                    <span className="w-14 text-center text-3xl font-black text-white tabular-nums">
                      {value}
                    </span>
                    <button
                      type="button"
                      className={btnGhost + ' !px-3 !py-2 text-lg leading-none'}
                      disabled={busy || finished || !manualEnabled}
                      onClick={() => stepManual(side, 1)}
                      aria-label={`Increase ${label}`}
                    >
                      +
                    </button>
                  </div>
                  <div className="flex gap-1.5">
                    {[1, 2, 3].map((n) => (
                      <button
                        key={n}
                        type="button"
                        className="rounded-md border border-primary-500/40 bg-primary-500/10 px-2.5 py-1 text-xs font-semibold text-primary-300 hover:bg-primary-500/25 disabled:opacity-40"
                        disabled={busy || finished || !manualEnabled}
                        onClick={() => void manualPreset(side, n)}
                      >
                        +{n}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
              <div className="flex lg:flex-col gap-2 justify-center lg:order-2">
                <button
                  type="button"
                  className={btnPrimary + ' justify-center'}
                  disabled={busy || finished || !manualEnabled}
                  onClick={applyManualScores}
                >
                  ✓ Update Skor
                </button>
                <button
                  type="button"
                  className={btnGhost + ' justify-center'}
                  disabled={busy}
                  onClick={() => {
                    resetManual();
                  }}
                  title="Kembalikan angka ke skor server saat ini"
                >
                  ↺ Reset
                </button>
              </div>
            </div>
            <p className="text-[11px] text-dark-text-tertiary mt-3">
              Skor server saat ini: {detail.sideALabel} {detail.scoreA} — {detail.scoreB}{' '}
              {detail.sideBLabel}
              {manualIsCustomPoints
                ? ' · mode custom points: preset mengirim poin sekaligus'
                : ' · preset mengirim satu event per poin agar aturan (servis/deuce/periode) tetap akurat'}
            </p>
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

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Match Log */}
            <div className={cardCls}>
              <div className="flex items-center justify-between mb-2">
                <h3 className="text-white font-semibold">Match Log</h3>
                <button
                  type="button"
                  className="text-xs text-primary-400 hover:text-primary-300"
                  onClick={() => void loadDetail()}
                >
                  Lihat Semua ↻
                </button>
              </div>
              <div className="overflow-x-auto max-h-64 overflow-y-auto">
                <table className="w-full">
                  <thead className="border-b border-dark-border">
                    <tr>
                      <th className={thCls}>Waktu</th>
                      <th className={thCls}>Event</th>
                      <th className={thCls}>Tim</th>
                      <th className={thCls}>Detail</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(detail.events ?? [])
                      .slice()
                      .reverse()
                      .map((ev) => (
                        <tr
                          key={ev.id}
                          className={`border-b border-dark-border/50 ${ev.undoneAt ? 'opacity-40 line-through' : ''}`}
                        >
                          <td className={tdCls + ' whitespace-nowrap'}>
                            {new Date(ev.createdAt).toLocaleTimeString()}
                          </td>
                          <td className={tdCls}>
                            {{
                              goal: 'Gol',
                              penalty_goal: 'Penalti Gol',
                              point: 'Poin',
                              foul: 'Foul',
                              timeout: 'Timeout',
                              period_end: 'Ganti Babak',
                              round_win: 'Menang Ronde',
                              penalty: 'Penalti',
                              bonus: 'Bonus',
                              judge_score: 'Nilai Juri',
                              correction: 'Koreksi Skor',
                              finish: 'Selesai',
                              shootout_goal: 'Shootout Gol',
                              shootout_miss: 'Shootout Miss',
                            }[ev.type] ?? ev.type}
                          </td>
                          <td className={tdCls}>
                            {ev.side === 'A'
                              ? detail.sideALabel
                              : ev.side === 'B'
                                ? detail.sideBLabel
                                : '—'}
                          </td>
                          <td className={tdCls}>
                            {ev.type === 'correction'
                              ? 'koreksi'
                              : ev.points
                                ? `+${ev.points}`
                                : '—'}
                            {ev.undoneAt ? ' · undone' : ''}
                          </td>
                        </tr>
                      ))}
                    {(detail.events ?? []).length === 0 && (
                      <tr>
                        <td className={tdCls} colSpan={4}>
                          Belum ada event. Skor dari panel di atas akan muncul di sini.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Standing Sementara */}
            <div className={cardCls}>
              <div className="flex items-center justify-between mb-2">
                <h3 className="text-white font-semibold">Standing Sementara</h3>
                <button
                  type="button"
                  className="text-xs text-primary-400 hover:text-primary-300"
                  onClick={() => void loadDetail()}
                >
                  Detail ↻
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead className="border-b border-dark-border">
                    <tr>
                      <th className={thCls}>#</th>
                      <th className={thCls}>Tim</th>
                      <th className={thCls}>Main</th>
                      <th className={thCls}>Menang</th>
                      <th className={thCls}>Seri</th>
                      <th className={thCls}>Kalah</th>
                      <th className={thCls}>Selisih</th>
                      <th className={thCls}>Poin</th>
                    </tr>
                  </thead>
                  <tbody>
                    {standings.map((r) => {
                      const isCurrent =
                        r.label === detail.sideALabel || r.label === detail.sideBLabel;
                      return (
                        <tr
                          key={r.id}
                          className={`border-b border-dark-border/50 ${isCurrent ? 'bg-primary-500/10' : ''}`}
                        >
                          <td className={tdCls + ' font-semibold text-white'}>{r.rank}</td>
                          <td className={tdCls + ' text-white font-medium'}>{r.label}</td>
                          <td className={tdCls}>{r.played}</td>
                          <td className={tdCls}>{r.wins}</td>
                          <td className={tdCls}>{r.draws}</td>
                          <td className={tdCls}>{r.losses}</td>
                          <td className={tdCls}>
                            {r.pointDifference >= 0 ? '+' : ''}
                            {r.pointDifference}
                          </td>
                          <td className={tdCls + ' font-bold text-white'}>{r.points}</td>
                        </tr>
                      );
                    })}
                    {standings.length === 0 && (
                      <tr>
                        <td className={tdCls} colSpan={8}>
                          Belum ada tim terdaftar untuk competition ini.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
              <p className="text-[11px] text-dark-text-tertiary mt-2">
                Dihitung otomatis dari pertandingan selesai (poin menang/seri/kalah sesuai aturan
                competition). Baris kedua tim pada match ini disorot.
              </p>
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
