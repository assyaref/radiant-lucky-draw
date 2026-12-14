import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { HiOutlineArrowsPointingOut, HiOutlineArrowsPointingIn } from 'react-icons/hi2';
import {
  publicScoreboardApi,
  type PublicScoreboard,
  type PublicScoreboardMatch,
} from '@/api/competition';
import { useSocket, SOCKET_EVENTS } from '@services/socket';

const SPORT_LABELS: Record<string, string> = {
  futsal: 'FUTSAL',
  table_tennis: 'TABLE TENNIS',
  badminton: 'BADMINTON',
  custom: 'CUSTOM GAME',
};

function useNow(intervalMs = 250) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(t);
  }, [intervalMs]);
  return now;
}

/** Remaining ms corrected for client clock skew using the server's serverNow. */
function useClockRemaining(
  match: PublicScoreboardMatch,
  data: PublicScoreboard | null,
  now: number,
): number {
  const skewRef = useRef(0);
  useEffect(() => {
    if (data?.serverNow) {
      skewRef.current = new Date(data.serverNow).getTime() - Date.now();
    }
  }, [data?.serverNow]);
  const clock = match.clock;
  if (!clock) return 0;
  if (clock.timerStatus === 'running' && clock.periodEndsAt) {
    return Math.max(0, new Date(clock.periodEndsAt).getTime() - (now + skewRef.current));
  }
  return Math.max(0, clock.remainingMs ?? 0);
}

function formatClock(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

function HeroSide({
  side,
  match,
  sport,
  isRally,
}: {
  side: 'A' | 'B';
  match: PublicScoreboardMatch;
  sport: string;
  isRally: boolean;
}) {
  return (
    <div className="flex-1 text-center min-w-0">
      <p className="text-[clamp(1.2rem,3.5vw,2.6rem)] font-extrabold tracking-wide text-white uppercase truncate">
        {side === 'A' ? match.sideALabel : match.sideBLabel}
        {isRally && match.server === side && match.status === 'live' && (
          <span
            className="ml-3 inline-block align-middle w-4 h-4 rounded-full bg-amber-400 animate-pulse"
            title="Serving"
          />
        )}
      </p>
      <motion.p
        key={`${side}-${side === 'A' ? match.scoreA : match.scoreB}`}
        initial={{ scale: 1.25 }}
        animate={{ scale: 1 }}
        transition={{ type: 'spring', stiffness: 260, damping: 18 }}
        className={`font-black tabular-nums leading-none text-[clamp(5rem,16vw,13rem)] ${
          match.winnerSide === side ? 'text-emerald-400' : 'text-white'
        }`}
      >
        {side === 'A' ? match.scoreA : match.scoreB}
      </motion.p>
      <p className="text-[clamp(0.9rem,2vw,1.4rem)] text-slate-300 font-semibold">
        {isRally && `Games ${side === 'A' ? match.setsA : match.setsB}`}
        {sport === 'futsal' &&
          `Fouls ${side === 'A' ? match.foulsA : match.foulsB}${(side === 'A' ? match.foulOutA : match.foulOutB) ? ' · LIMIT' : ''}`}
        {sport === 'custom' &&
          (side === 'A' ? match.setsA > 0 : match.setsB > 0) &&
          `Rounds ${side === 'A' ? match.setsA : match.setsB}`}
      </p>
      {match.awaitingShootout && (
        <p className="mt-1 text-amber-300 font-bold text-[clamp(1rem,2.4vw,1.8rem)] tabular-nums">
          Pen {side === 'A' ? match.penA : match.penB}
        </p>
      )}
    </div>
  );
}

function HeroMatch({
  match,
  sport,
  data,
}: {
  match: PublicScoreboardMatch;
  sport: string;
  data: PublicScoreboard | null;
}) {
  const now = useNow();
  const remaining = useClockRemaining(match, data, now);
  const isRally = sport === 'table_tennis' || sport === 'badminton';
  const winnerLabel =
    match.winnerSide === 'A'
      ? match.sideALabel
      : match.winnerSide === 'B'
        ? match.sideBLabel
        : null;

  return (
    <div className="w-full">
      {(match.status === 'live' || match.status === 'paused') && (
        <div className="text-center mb-2">
          <span className="inline-flex items-center gap-2 rounded-full bg-red-600 px-5 py-1.5 text-white font-extrabold tracking-widest text-[clamp(0.9rem,2vw,1.5rem)]">
            <span className="w-3 h-3 rounded-full bg-white animate-ping" />
            {match.status === 'live' ? 'LIVE' : 'PAUSED'}
          </span>
        </div>
      )}
      <div className="flex items-start justify-center gap-[2vw]">
        <HeroSide side="A" match={match} sport={sport} isRally={isRally} />
        <div className="text-center pt-[4vw]">
          <p className="text-slate-400 font-black text-[clamp(1.5rem,4vw,3rem)]">VS</p>
          <p className="font-black tabular-nums text-amber-300 text-[clamp(1.8rem,5vw,4rem)] leading-tight">
            {formatClock(remaining)}
          </p>
          <p className="text-slate-300 text-[clamp(0.8rem,1.8vw,1.3rem)] font-semibold uppercase">
            {sport === 'futsal' ? `Period ${match.period}` : `Game ${match.history.length + 1}`}
          </p>
          {match.courtName && (
            <p className="text-slate-400 text-[clamp(0.7rem,1.5vw,1rem)] mt-1">{match.courtName}</p>
          )}
        </div>
        <HeroSide side="B" match={match} sport={sport} isRally={isRally} />
      </div>

      {isRally && match.history.length > 0 && (
        <div className="flex justify-center gap-2 mt-4 flex-wrap">
          {match.history.map((g) => (
            <span
              key={g.game}
              className="rounded-lg bg-white/10 px-3 py-1 text-white font-bold tabular-nums text-[clamp(0.8rem,1.8vw,1.3rem)]"
            >
              {g.a}–{g.b}
            </span>
          ))}
        </div>
      )}

      {sport === 'badminton' && match.changeEnds && match.status === 'live' && (
        <p className="text-center mt-4 text-amber-300 font-extrabold tracking-widest text-[clamp(1rem,2.5vw,2rem)] animate-pulse">
          CHANGE ENDS
        </p>
      )}
      {match.awaitingShootout && (
        <p className="text-center mt-4 text-amber-300 font-extrabold tracking-widest text-[clamp(1rem,2.5vw,2rem)]">
          PENALTY SHOOTOUT {match.penA}–{match.penB}
        </p>
      )}
      {match.status === 'finished' && (
        <p className="text-center mt-4 text-emerald-400 font-black tracking-wide text-[clamp(1.2rem,3vw,2.4rem)] uppercase">
          {winnerLabel ? `🏆 ${winnerLabel} Wins` : 'Match Finished — Draw'}
        </p>
      )}
    </div>
  );
}

function LeaderboardTable({ data, compact }: { data: PublicScoreboard; compact?: boolean }) {
  const rows = data.leaderboard ?? [];
  return (
    <div className="w-full overflow-x-auto">
      <table className="w-full">
        <thead>
          <tr className="text-slate-400 uppercase tracking-wider text-[clamp(0.65rem,1.4vw,1rem)]">
            <th className="text-left py-2 px-3">#</th>
            <th className="text-left py-2 px-3">Team / Participant</th>
            <th className="py-2 px-3">P</th>
            <th className="py-2 px-3">W</th>
            <th className="py-2 px-3">L</th>
            <th className="py-2 px-3">D</th>
            {!compact && <th className="py-2 px-3">Sets</th>}
            <th className="py-2 px-3">+/-</th>
            <th className="text-right py-2 px-3">Pts</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr
              key={r.id}
              className={`border-t border-white/10 ${i === 0 ? 'text-amber-300' : 'text-white'}`}
            >
              <td className="py-2 px-3 font-black text-[clamp(1rem,2.2vw,1.7rem)]">{r.rank}</td>
              <td className="py-2 px-3 font-extrabold uppercase text-[clamp(1rem,2.2vw,1.7rem)]">
                {r.label}
                {r.department && (
                  <span className="block text-slate-400 font-semibold text-[clamp(0.6rem,1.2vw,0.9rem)] normal-case">
                    {r.department}
                  </span>
                )}
              </td>
              <td className="py-2 px-3 text-center tabular-nums text-[clamp(0.9rem,2vw,1.5rem)]">
                {r.played}
              </td>
              <td className="py-2 px-3 text-center tabular-nums text-[clamp(0.9rem,2vw,1.5rem)]">
                {r.wins}
              </td>
              <td className="py-2 px-3 text-center tabular-nums text-[clamp(0.9rem,2vw,1.5rem)]">
                {r.losses}
              </td>
              <td className="py-2 px-3 text-center tabular-nums text-[clamp(0.9rem,2vw,1.5rem)]">
                {r.draws}
              </td>
              {!compact && (
                <td className="py-2 px-3 text-center tabular-nums text-[clamp(0.9rem,2vw,1.5rem)]">
                  {r.setsFor}–{r.setsAgainst}
                </td>
              )}
              <td className="py-2 px-3 text-center tabular-nums text-[clamp(0.9rem,2vw,1.5rem)]">
                {r.pointDifference >= 0 ? '+' : ''}
                {r.pointDifference}
              </td>
              <td className="py-2 px-3 text-right font-black tabular-nums text-[clamp(1.1rem,2.6vw,2rem)]">
                {r.points}
              </td>
            </tr>
          ))}
          {rows.length === 0 && (
            <tr>
              <td colSpan={8} className="py-6 text-center text-slate-400">
                Standings will appear after matches finish.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

function ScheduleList({ matches, title }: { matches: PublicScoreboardMatch[]; title: string }) {
  return (
    <div className="w-full">
      <h2 className="text-white font-black uppercase tracking-widest text-[clamp(1.2rem,3vw,2.2rem)] mb-4">
        {title}
      </h2>
      <div className="space-y-2">
        {matches.map((m) => (
          <div
            key={m.id}
            className="flex items-center justify-between gap-3 rounded-xl bg-white/5 border border-white/10 px-4 py-3"
          >
            <span className="text-slate-300 tabular-nums text-[clamp(0.8rem,1.7vw,1.3rem)]">
              R{m.round} #{m.matchNumber}
            </span>
            <span className="flex-1 text-center text-white font-bold uppercase truncate text-[clamp(0.9rem,2.2vw,1.7rem)]">
              {m.sideALabel} <span className="text-slate-500">vs</span> {m.sideBLabel}
            </span>
            <span className="text-amber-300 font-black tabular-nums text-[clamp(0.9rem,2vw,1.5rem)]">
              {m.status === 'finished'
                ? `${m.setsA > 0 || m.setsB > 0 ? `${m.setsA}–${m.setsB} · ` : ''}${m.scoreA}–${m.scoreB}`
                : m.status.toUpperCase()}
            </span>
            <span className="hidden md:block text-slate-400 text-sm w-36 text-right">
              {m.courtName ?? ''}
              {m.scheduledAt
                ? ` · ${new Date(m.scheduledAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
                : ''}
            </span>
          </div>
        ))}
        {matches.length === 0 && <p className="text-slate-400">No matches scheduled.</p>}
      </div>
    </div>
  );
}

export default function PublicScoreboardPage() {
  const { token } = useParams<{ token: string }>();
  const [data, setData] = useState<PublicScoreboard | null>(null);
  const [error, setError] = useState('');
  const [view, setView] = useState<'match' | 'leaderboard' | 'schedule'>('match');
  const [manualHold, setManualHold] = useState(false);
  const manualTimerRef = useRef<number | undefined>(undefined);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const { on } = useSocket();

  const refetch = useCallback(async () => {
    if (!token) return;
    try {
      const res = await publicScoreboardApi.fetch(token);
      setData(res.data ?? null);
      setError('');
    } catch (err: any) {
      // Keep showing last good data; only surface error before first load.
      setData((prev) => {
        if (!prev) setError('Scoreboard not found or inactive. Check the display URL / token.');
        return prev;
      });
      void err;
    }
  }, [token]);

  useEffect(() => {
    void refetch();
    const poll = setInterval(() => void refetch(), 15000);
    const onVis = () => {
      if (document.visibilityState === 'visible') void refetch();
    };
    document.addEventListener('visibilitychange', onVis);
    const unsubs = [
      on(SOCKET_EVENTS.COMPETITION_SCORE_UPDATED, () => void refetch()),
      on(SOCKET_EVENTS.COMPETITION_MATCH_UPDATED, () => void refetch()),
      on(SOCKET_EVENTS.COMPETITION_TIMER_UPDATED, () => void refetch()),
    ];
    return () => {
      clearInterval(poll);
      document.removeEventListener('visibilitychange', onVis);
      unsubs.forEach((u) => u?.());
    };
  }, [refetch, on]);

  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  const toggleFullscreen = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch {
      /* fullscreen unavailable (iframe/permissions) — page still renders fine */
    }
  };

  const mode = data?.display.mode ?? 'auto';
  const heroMatch = data?.matches[0] ?? null;
  const anyLive = useMemo(
    () =>
      (data?.matches ?? []).some((m) => m.status === 'live') ||
      (data?.schedule ?? []).some((m) => m.status === 'live'),
    [data],
  );

  // Auto-rotation for `auto` displays: match → leaderboard → schedule, 12s each.
  useEffect(() => {
    if (mode !== 'auto') return;
    const order: ('match' | 'leaderboard' | 'schedule')[] = [];
    if (heroMatch) order.push('match');
    if (data?.leaderboard?.length) order.push('leaderboard');
    if (data?.schedule?.length) order.push('schedule');
    if (order.length <= 1) return;
    const t = setInterval(() => {
      if (manualHold) return;
      setView((v) => {
        const idx = order.indexOf(v);
        return order[(idx + 1) % order.length] ?? 'match';
      });
    }, 12000);
    return () => clearInterval(t);
  }, [mode, heroMatch, data?.leaderboard, data?.schedule, manualHold]);

  const selectView = (v: 'match' | 'leaderboard' | 'schedule') => {
    setView(v);
    setManualHold(true);
    window.clearTimeout(manualTimerRef.current);
    manualTimerRef.current = window.setTimeout(() => setManualHold(false), 30000);
  };

  if (!token) return null;

  if (!data) {
    return (
      <div className="min-h-screen bg-[#05070f] text-white flex flex-col items-center justify-center gap-3 p-6 text-center">
        <p className="text-2xl font-bold">{error || 'Connecting to live scoreboard…'}</p>
        <p className="text-slate-400 text-sm">This screen reconnects automatically.</p>
        <button
          className="mt-2 rounded-lg bg-white/10 hover:bg-white/20 px-4 py-2 text-sm"
          onClick={() => void refetch()}
        >
          Retry now
        </button>
      </div>
    );
  }

  const comp = data.competition;
  const showTabs = mode === 'auto';

  return (
    <div className="min-h-screen bg-[#05070f] bg-gradient-to-b from-[#0b1020] via-[#05070f] to-black text-white flex flex-col">
      {/* Header */}
      <header className="flex items-center justify-between gap-3 px-[3vw] py-[1.5vh] border-b border-white/10">
        <div className="flex items-center gap-3 min-w-0">
          {comp.logoUrl && (
            <img
              src={comp.logoUrl}
              alt=""
              className="h-12 w-12 object-contain rounded-lg bg-white/5"
            />
          )}
          <div className="min-w-0">
            <h1 className="font-black uppercase tracking-wide truncate text-[clamp(1.1rem,3vw,2.4rem)] leading-tight">
              {comp.name}
            </h1>
            <p className="text-slate-400 text-[clamp(0.7rem,1.6vw,1.1rem)]">
              {SPORT_LABELS[comp.sportType] ?? comp.sportType.toUpperCase()}
              {comp.venue ? ` · ${comp.venue}` : ''}
              {comp.competitionDate
                ? ` · ${new Date(comp.competitionDate).toLocaleDateString()}`
                : ''}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          {anyLive && (
            <span className="inline-flex items-center gap-2 rounded-full bg-red-600 px-4 py-1.5 font-extrabold tracking-widest text-[clamp(0.7rem,1.6vw,1.1rem)]">
              <span className="w-2.5 h-2.5 rounded-full bg-white animate-ping" /> LIVE
            </span>
          )}
          <button
            onClick={toggleFullscreen}
            className="rounded-lg bg-white/10 hover:bg-white/20 p-2.5"
            aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
            title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen (TV mode)'}
          >
            {isFullscreen ? (
              <HiOutlineArrowsPointingIn className="w-6 h-6" />
            ) : (
              <HiOutlineArrowsPointingOut className="w-6 h-6" />
            )}
          </button>
        </div>
      </header>

      {/* Body */}
      <main className="flex-1 flex items-center justify-center px-[3vw] py-[2vh]">
        {mode === 'leaderboard' ? (
          <LeaderboardTable data={data} />
        ) : mode === 'schedule' ? (
          <ScheduleList matches={data.schedule ?? data.matches} title="Match Schedule" />
        ) : mode === 'multi' ? (
          <div className="w-full grid grid-cols-1 lg:grid-cols-2 gap-4">
            {data.matches.map((m) => (
              <div key={m.id} className="rounded-2xl bg-white/5 border border-white/10 p-4">
                <p className="text-center text-slate-400 text-sm mb-1">
                  R{m.round} #{m.matchNumber} {m.bracketLabel ? `· ${m.bracketLabel}` : ''}{' '}
                  {m.courtName ? `· ${m.courtName}` : ''}
                </p>
                <HeroMatch match={m} sport={comp.sportType} data={data} />
              </div>
            ))}
            {data.matches.length === 0 && (
              <p className="text-slate-400 text-center w-full">Waiting for matches…</p>
            )}
          </div>
        ) : (
          <AnimatePresence mode="wait">
            <motion.div
              key={mode === 'single' ? 'single' : view}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -12 }}
              transition={{ duration: 0.35 }}
              className="w-full flex justify-center"
            >
              {view === 'leaderboard' && mode === 'auto' ? (
                <div className="w-full max-w-5xl">
                  <h2 className="text-center text-white font-black uppercase tracking-widest text-[clamp(1.2rem,3vw,2.2rem)] mb-4">
                    Standings
                  </h2>
                  <LeaderboardTable data={data} compact />
                </div>
              ) : view === 'schedule' && mode === 'auto' ? (
                <div className="w-full max-w-5xl">
                  <ScheduleList matches={data.schedule ?? []} title="Upcoming Matches" />
                </div>
              ) : heroMatch ? (
                <div className="w-full max-w-6xl">
                  <HeroMatch match={heroMatch} sport={comp.sportType} data={data} />
                </div>
              ) : (
                <p className="text-slate-400 text-xl">Waiting for the next match…</p>
              )}
            </motion.div>
          </AnimatePresence>
        )}
      </main>

      {/* Footer */}
      <footer className="flex items-center justify-between px-[3vw] pb-[2vh]">
        <p className="text-slate-500 text-[clamp(0.65rem,1.4vw,0.95rem)]">
          {data.display.name} · RadiantOps Live Scoreboard · updates in real time
        </p>
        {showTabs && (
          <div className="flex gap-2">
            {(
              [
                ['match', 'Match'],
                ['leaderboard', 'Standings'],
                ['schedule', 'Schedule'],
              ] as const
            ).map(([v, label]) => (
              <button
                key={v}
                onClick={() => selectView(v)}
                className={`rounded-full px-4 py-1.5 text-[clamp(0.65rem,1.4vw,0.95rem)] font-bold ${
                  view === v
                    ? 'bg-amber-400 text-black'
                    : 'bg-white/10 text-white hover:bg-white/20'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        )}
      </footer>
    </div>
  );
}
