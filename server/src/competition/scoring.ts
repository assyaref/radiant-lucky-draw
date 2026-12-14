/**
 * Competition scoring engine — pure, framework-free rules logic.
 *
 * Single source of truth for how score events change match state for all
 * four sport types. The server persists every event (match_score_events)
 * and derives state by replaying the active (non-undone) events through
 * `applyEvent`, so undo/correction never rewrite history — they append a
 * compensating flag/event and replay. No I/O, no Date.now() inside the
 * rules (callers pass server timestamps), which keeps it fully testable.
 */

export type SportType = 'futsal' | 'table_tennis' | 'badminton' | 'custom';
export type Side = 'A' | 'B';
export const otherSide = (s: Side): Side => (s === 'A' ? 'B' : 'A');

// ─── Configurable rules (stored as JSON on the competition) ─────────────

export interface FutsalRules {
  halves?: number;
  halfDurationMin?: number;
  breakDurationMin?: number;
  extraTimeMin?: number; // 0/absent = no extra time
  penaltyShootout?: boolean;
  allowDraw?: boolean;
  pointsPerGoal?: number;
  maxFoulsPerHalf?: number; // informational foul-limit flag
}

export interface TableTennisRules {
  bestOf?: number; // 3 | 5 | 7
  pointsPerGame?: number; // default 11
  serviceEveryPoints?: number; // default 2 (1 in deuce)
  minWinMargin?: number; // default 2
}

export interface BadmintonRules {
  bestOf?: number; // default 3
  pointsPerGame?: number; // default 21
  cap?: number; // default 30 (hard cap, no deuce beyond)
  changeEndsAt?: number; // default 11
  changeEndsDecidingOnly?: boolean; // default true (BWF: also ends 1&2 in older format — here deciding game)
  minWinMargin?: number; // default 2
}

export interface CustomRules {
  mode?: 'points' | 'rounds' | 'timer' | 'judge';
  pointsPerEvent?: number;
  targetScore?: number; // finish when reached (with winMargin)
  winMargin?: number;
  roundsToWin?: number; // rounds mode
  allowDraw?: boolean;
  maxScore?: number;
  penaltyPoints?: number; // points subtracted by a 'penalty' event
  bonusPoints?: number; // points added by a 'bonus' event
}

export interface LeaguePoints {
  win: number;
  draw: number;
  loss: number;
}

export interface CompetitionRules {
  futsal?: FutsalRules;
  tableTennis?: TableTennisRules;
  badminton?: BadmintonRules;
  custom?: CustomRules;
  leaguePoints?: LeaguePoints;
  rankingCriteria?: string[];
}

export const DEFAULT_RULES: Record<SportType, CompetitionRules> = {
  futsal: {
    futsal: {
      halves: 2,
      halfDurationMin: 20,
      breakDurationMin: 5,
      extraTimeMin: 0,
      penaltyShootout: true,
      allowDraw: true,
      pointsPerGoal: 1,
      maxFoulsPerHalf: 5,
    },
    leaguePoints: { win: 3, draw: 1, loss: 0 },
    rankingCriteria: ['points', 'wins', 'goalDifference', 'goalsFor'],
  },
  table_tennis: {
    tableTennis: { bestOf: 5, pointsPerGame: 11, serviceEveryPoints: 2, minWinMargin: 2 },
    leaguePoints: { win: 3, draw: 0, loss: 0 },
    rankingCriteria: ['wins', 'setsDifference', 'pointDifference', 'pointsFor'],
  },
  badminton: {
    badminton: {
      bestOf: 3,
      pointsPerGame: 21,
      cap: 30,
      changeEndsAt: 11,
      changeEndsDecidingOnly: true,
      minWinMargin: 2,
    },
    leaguePoints: { win: 3, draw: 0, loss: 0 },
    rankingCriteria: ['wins', 'setsDifference', 'pointDifference', 'pointsFor'],
  },
  custom: {
    custom: {
      mode: 'points',
      pointsPerEvent: 1,
      winMargin: 1,
      allowDraw: true,
      penaltyPoints: 1,
      bonusPoints: 1,
    },
    leaguePoints: { win: 3, draw: 1, loss: 0 },
    rankingCriteria: ['points', 'wins', 'pointDifference', 'pointsFor'],
  },
};

/** Merge stored JSON rules over sport defaults. Tolerant of null/garbage. */
export function resolveRules(raw: unknown, sport: SportType): CompetitionRules {
  const base = DEFAULT_RULES[sport] ?? DEFAULT_RULES.custom;
  const stored = (raw ?? {}) as CompetitionRules;
  return {
    futsal: { ...base.futsal, ...stored.futsal },
    tableTennis: { ...base.tableTennis, ...stored.tableTennis },
    badminton: { ...base.badminton, ...stored.badminton },
    custom: { ...base.custom, ...stored.custom },
    leaguePoints: { win: 3, draw: 1, loss: 0, ...base.leaguePoints, ...stored.leaguePoints },
    rankingCriteria: stored.rankingCriteria?.length ? stored.rankingCriteria : base.rankingCriteria,
  };
}

// ─── Match state ─────────────────────────────────────────────────────────

export interface GameHistoryEntry {
  game: number;
  a: number;
  b: number;
  winner: Side;
}

export interface MatchState {
  sport: SportType;
  scoreA: number; // current game points (TT/BD) or total goals/points (futsal/custom)
  scoreB: number;
  totalA: number; // aggregate points across all games (point difference)
  totalB: number;
  setsA: number; // games/rounds won
  setsB: number;
  game: number; // current game number, 1-based (TT/BD)
  period: number; // current period/half, 1-based (futsal)
  server: Side; // TT/BD service indicator
  firstServerOfGame: Side;
  changeEnds: boolean; // badminton: ends changed in current game
  endsChanged: boolean;
  foulsA: number; // futsal fouls in current period
  foulsB: number;
  foulOutA: boolean;
  foulOutB: boolean;
  timeoutsA: number;
  timeoutsB: number;
  judgeA: number; // custom judge-mode totals
  judgeB: number;
  penA: number; // futsal penalty shootout goals
  penB: number;
  shootoutKicksA: number;
  shootoutKicksB: number;
  extraTime: boolean;
  awaitingShootout: boolean;
  finished: boolean;
  winner: Side | null;
  winReason: string | null;
  history: GameHistoryEntry[];
}

export function initialState(sport: SportType, firstServer: Side = 'A'): MatchState {
  return {
    sport,
    scoreA: 0,
    scoreB: 0,
    totalA: 0,
    totalB: 0,
    setsA: 0,
    setsB: 0,
    game: 1,
    period: 1,
    server: firstServer,
    firstServerOfGame: firstServer,
    changeEnds: false,
    endsChanged: false,
    foulsA: 0,
    foulsB: 0,
    foulOutA: false,
    foulOutB: false,
    timeoutsA: 0,
    timeoutsB: 0,
    judgeA: 0,
    judgeB: 0,
    penA: 0,
    penB: 0,
    shootoutKicksA: 0,
    shootoutKicksB: 0,
    extraTime: false,
    awaitingShootout: false,
    finished: false,
    winner: null,
    winReason: null,
    history: [],
  };
}

export interface ScoreEventInput {
  type: string;
  side?: Side | null;
  points?: number;
  period?: number;
  winnerSide?: Side | null;
  correction?: {
    scoreA?: number;
    scoreB?: number;
    setsA?: number;
    setsB?: number;
    totalA?: number;
    totalB?: number;
  };
}

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

export function winsNeeded(bestOf: number): number {
  return Math.floor(bestOf / 2) + 1;
}

/** TT/BD game-winning check: reach target with margin, or hard cap. */
export function isGameWon(a: number, b: number, target: number, margin = 2, cap?: number): boolean {
  if (cap !== undefined && (a === cap || b === cap)) return Math.max(a, b) === cap;
  const hi = Math.max(a, b);
  const lo = Math.min(a, b);
  return hi >= target && hi - lo >= margin;
}

/**
 * Table-tennis server for the NEXT rally.
 * Service alternates every `serviceEveryPoints` total points in the game;
 * at deuce (both >= target-1) it alternates every point.
 */
export function nextTableTennisServer(state: MatchState, rules: TableTennisRules): Side {
  const target = rules.pointsPerGame ?? 11;
  const deuce = state.scoreA >= target - 1 && state.scoreB >= target - 1;
  const every = deuce ? 1 : (rules.serviceEveryPoints ?? 2);
  const total = state.scoreA + state.scoreB;
  const block = Math.floor(total / every);
  return block % 2 === 0 ? state.firstServerOfGame : otherSide(state.firstServerOfGame);
}

function finishBySets(state: MatchState, needed: number, reason: string): boolean {
  if (state.setsA >= needed || state.setsB >= needed) {
    state.finished = true;
    state.winner = state.setsA >= needed ? 'A' : 'B';
    state.winReason = reason;
    return true;
  }
  return false;
}

function applyRallyPoint(state: MatchState, side: Side, rules: CompetitionRules): void {
  state.totalA += side === 'A' ? 1 : 0;
  state.totalB += side === 'B' ? 1 : 0;

  if (state.sport === 'table_tennis') {
    const tt = rules.tableTennis ?? {};
    if (side === 'A') state.scoreA++;
    else state.scoreB++;
    const target = tt.pointsPerGame ?? 11;
    if (isGameWon(state.scoreA, state.scoreB, target, tt.minWinMargin ?? 2)) {
      const winner: Side = state.scoreA > state.scoreB ? 'A' : 'B';
      state.history.push({ game: state.game, a: state.scoreA, b: state.scoreB, winner });
      if (winner === 'A') state.setsA++;
      else state.setsB++;
      if (!finishBySets(state, winsNeeded(tt.bestOf ?? 5), 'sets')) {
        state.game++;
        state.scoreA = 0;
        state.scoreB = 0;
        state.firstServerOfGame = winner; // winner serves first next game
        state.server = winner;
      }
      return;
    }
    state.server = nextTableTennisServer(state, tt);
    return;
  }

  if (state.sport === 'badminton') {
    const bd = rules.badminton ?? {};
    if (side === 'A') state.scoreA++;
    else state.scoreB++;
    // Service goes to the rally winner.
    state.server = side;
    // Change of ends (once per game, at the configured score in the deciding game by default).
    const bestOf = bd.bestOf ?? 3;
    const deciding = state.game === bestOf;
    const threshold = bd.changeEndsAt ?? 11;
    if (
      !state.endsChanged &&
      Math.max(state.scoreA, state.scoreB) >= threshold &&
      (!bd.changeEndsDecidingOnly || deciding)
    ) {
      state.endsChanged = true;
      state.changeEnds = true;
    }
    if (
      isGameWon(
        state.scoreA,
        state.scoreB,
        bd.pointsPerGame ?? 21,
        bd.minWinMargin ?? 2,
        bd.cap ?? 30,
      )
    ) {
      const winner: Side = state.scoreA > state.scoreB ? 'A' : 'B';
      state.history.push({ game: state.game, a: state.scoreA, b: state.scoreB, winner });
      if (winner === 'A') state.setsA++;
      else state.setsB++;
      if (!finishBySets(state, winsNeeded(bestOf), 'games')) {
        state.game++;
        state.scoreA = 0;
        state.scoreB = 0;
        state.changeEnds = false;
        state.endsChanged = false;
        state.firstServerOfGame = winner;
        state.server = winner;
      }
    }
    return;
  }

  // futsal / custom points
  const pts = 1;
  if (side === 'A') state.scoreA += pts;
  else state.scoreB += pts;
  state.totalA = state.scoreA;
  state.totalB = state.scoreB;
}

function applyCustom(state: MatchState, ev: ScoreEventInput, rules: CompetitionRules): void {
  const c = rules.custom ?? {};
  const mode = c.mode ?? 'points';
  const side = ev.side ?? null;
  if (!side || state.finished) return;

  if (ev.type === 'penalty') {
    const delta = ev.points ?? c.penaltyPoints ?? 1;
    if (side === 'A') state.scoreA = Math.max(0, state.scoreA - delta);
    else state.scoreB = Math.max(0, state.scoreB - delta);
  } else if (ev.type === 'bonus') {
    addCustomPoints(state, side, ev.points ?? c.bonusPoints ?? 1, c);
  } else if (ev.type === 'judge_score') {
    const pts = ev.points ?? 0;
    if (side === 'A') state.judgeA += pts;
    else state.judgeB += pts;
    state.scoreA = state.judgeA;
    state.scoreB = state.judgeB;
    return; // judge totals never auto-finish; admin finishes manually
  } else if (ev.type === 'round_win') {
    if (side === 'A') state.setsA++;
    else state.setsB++;
    if (state.setsA >= (c.roundsToWin ?? 2) || state.setsB >= (c.roundsToWin ?? 2)) {
      state.finished = true;
      state.winner = state.setsA > state.setsB ? 'A' : 'B';
      state.winReason = 'rounds';
    }
    return;
  } else {
    // 'point' and any custom event type carrying points
    addCustomPoints(state, side, ev.points ?? c.pointsPerEvent ?? 1, c);
  }
  state.totalA = state.scoreA;
  state.totalB = state.scoreB;

  if (mode === 'points' && c.targetScore) {
    const target = c.targetScore;
    const margin = c.winMargin ?? 1;
    const lead = Math.abs(state.scoreA - state.scoreB);
    if (Math.max(state.scoreA, state.scoreB) >= target && lead >= margin) {
      state.finished = true;
      state.winner = state.scoreA > state.scoreB ? 'A' : 'B';
      state.winReason = 'target';
    }
  }
}

function addCustomPoints(state: MatchState, side: Side, pts: number, c: CustomRules): void {
  if (side === 'A') state.scoreA += pts;
  else state.scoreB += pts;
  if (c.maxScore !== undefined) {
    state.scoreA = Math.min(state.scoreA, c.maxScore);
    state.scoreB = Math.min(state.scoreB, c.maxScore);
  }
}

function shootoutWinner(state: MatchState): Side | null {
  const regKicks = 5;
  const kicksA = state.shootoutKicksA;
  const kicksB = state.shootoutKicksB;
  if (state.penA === state.penB && kicksA !== kicksB) return null;
  if (kicksA >= regKicks && kicksB >= regKicks) {
    if (state.penA !== state.penB) return state.penA > state.penB ? 'A' : 'B';
    return null; // sudden death continues
  }
  const remA = regKicks - kicksA;
  const remB = regKicks - kicksB;
  if (state.penA > state.penB + remB) return 'A';
  if (state.penB > state.penA + remA) return 'B';
  return null;
}

function applyFutsalEvent(state: MatchState, ev: ScoreEventInput, rules: CompetitionRules): void {
  const f = rules.futsal ?? {};
  const side = ev.side ?? null;
  switch (ev.type) {
    case 'goal':
    case 'penalty_goal': {
      if (!side) return;
      const pts = f.pointsPerGoal ?? 1;
      if (side === 'A') state.scoreA += pts;
      else state.scoreB += pts;
      state.totalA = state.scoreA;
      state.totalB = state.scoreB;
      return;
    }
    case 'foul': {
      if (!side) return;
      if (side === 'A') state.foulsA++;
      else state.foulsB++;
      const max = f.maxFoulsPerHalf;
      if (max) {
        if (side === 'A' && state.foulsA >= max) state.foulOutA = true;
        if (side === 'B' && state.foulsB >= max) state.foulOutB = true;
      }
      return;
    }
    case 'timeout': {
      if (side === 'A') state.timeoutsA++;
      else if (side === 'B') state.timeoutsB++;
      return;
    }
    case 'shootout_goal':
    case 'shootout_miss': {
      if (!side || !state.awaitingShootout) return;
      if (side === 'A') {
        state.shootoutKicksA++;
        if (ev.type === 'shootout_goal') state.penA++;
      } else {
        state.shootoutKicksB++;
        if (ev.type === 'shootout_goal') state.penB++;
      }
      const w = shootoutWinner(state);
      if (w) {
        state.finished = true;
        state.winner = w;
        state.winReason = 'penalty_shootout';
        state.awaitingShootout = false;
      }
      return;
    }
    case 'period_end': {
      const halves = f.halves ?? 2;
      if (state.period < halves) {
        state.period++;
        state.foulsA = 0;
        state.foulsB = 0;
        state.foulOutA = false;
        state.foulOutB = false;
        return;
      }
      if ((f.extraTimeMin ?? 0) > 0 && !state.extraTime) {
        state.extraTime = true;
        state.period++;
        state.foulsA = 0;
        state.foulsB = 0;
        state.foulOutA = false;
        state.foulOutB = false;
        return;
      }
      concludeFutsal(state, rules);
      return;
    }
    default:
      return;
  }
}

function concludeFutsal(state: MatchState, rules: CompetitionRules): void {
  const f = rules.futsal ?? {};
  if (state.scoreA !== state.scoreB) {
    state.finished = true;
    state.winner = state.scoreA > state.scoreB ? 'A' : 'B';
    state.winReason = state.extraTime ? 'extra_time' : 'full_time';
    return;
  }
  // Draws are allowed by default (league/group futsal); knockout configs
  // set allowDraw:false + penaltyShootout:true to force a shootout.
  if (f.penaltyShootout && !f.allowDraw) {
    state.awaitingShootout = true;
    return;
  }
  if (f.allowDraw || state.extraTime) {
    state.finished = true;
    state.winner = null;
    state.winReason = 'draw';
  }
}

/** Apply one score event, returning a NEW state (input untouched). */
export function applyEvent(
  prev: MatchState,
  ev: ScoreEventInput,
  rulesIn: CompetitionRules,
): MatchState {
  const state = clone(prev);
  const rules = rulesIn;
  if (state.finished && ev.type !== 'correction') return state;

  if (ev.type === 'correction' && ev.correction) {
    const c = ev.correction;
    if (c.scoreA !== undefined) state.scoreA = c.scoreA;
    if (c.scoreB !== undefined) state.scoreB = c.scoreB;
    if (c.setsA !== undefined) state.setsA = c.setsA;
    if (c.setsB !== undefined) state.setsB = c.setsB;
    if (c.totalA !== undefined) state.totalA = c.totalA;
    else if (state.sport === 'futsal' || state.sport === 'custom') state.totalA = state.scoreA;
    if (c.totalB !== undefined) state.totalB = c.totalB;
    else if (state.sport === 'futsal' || state.sport === 'custom') state.totalB = state.scoreB;
    return state;
  }

  if (ev.type === 'finish') {
    if (ev.winnerSide) {
      state.finished = true;
      state.winner = ev.winnerSide;
      state.winReason = 'manual';
    } else if (state.sport === 'futsal') {
      concludeFutsal(state, rules);
    } else if (state.scoreA !== state.scoreB || state.setsA !== state.setsB) {
      state.finished = true;
      state.winner =
        state.setsA !== state.setsB
          ? state.setsA > state.setsB
            ? 'A'
            : 'B'
          : state.scoreA > state.scoreB
            ? 'A'
            : 'B';
      state.winReason = 'manual';
    } else if (state.sport === 'custom' && (rules.custom?.allowDraw ?? true)) {
      state.finished = true;
      state.winner = null;
      state.winReason = 'draw';
    }
    return state;
  }

  switch (state.sport) {
    case 'table_tennis':
    case 'badminton':
      if (ev.type === 'point' && ev.side) applyRallyPoint(state, ev.side, rules);
      break;
    case 'futsal':
      applyFutsalEvent(state, ev, rules);
      break;
    case 'custom':
      applyCustom(state, ev, rules);
      break;
  }
  return state;
}

/** Replay active events from initial state → current state. */
export function replayEvents(
  sport: SportType,
  rules: CompetitionRules,
  events: ScoreEventInput[],
  firstServer: Side = 'A',
): MatchState {
  return events.reduce<MatchState>(
    (s, ev) => applyEvent(s, ev, rules),
    initialState(sport, firstServer),
  );
}

// ─── Server-authoritative clock ──────────────────────────────────────────

/**
 * Remaining ms for a period. While running, the deadline stored by the
 * server (`periodEndsAt`) is authoritative; while paused, the frozen
 * `remainingMs` is. Clients only render `endsAt - now` between refetches.
 */
export function clockRemainingMs(input: {
  timerStatus: 'idle' | 'running' | 'paused' | string;
  periodEndsAt?: string | Date | null;
  remainingMs?: number | null;
  nowMs: number;
}): number {
  if (input.timerStatus === 'running' && input.periodEndsAt) {
    const end = new Date(input.periodEndsAt as any).getTime();
    return Math.max(0, end - input.nowMs);
  }
  return Math.max(0, input.remainingMs ?? 0);
}

export function periodEndIso(nowMs: number, durationMs: number): string {
  return new Date(nowMs + durationMs).toISOString();
}

// ─── Leaderboard ─────────────────────────────────────────────────────────

export interface LeaderboardEntity {
  id: string;
  label: string;
  department?: string | null;
}

export interface FinishedMatchLike {
  aId: string | null;
  bId: string | null;
  winnerSide: Side | null;
  setsA: number;
  setsB: number;
  totalA: number;
  totalB: number;
}

export interface LeaderboardRow extends LeaderboardEntity {
  played: number;
  wins: number;
  losses: number;
  draws: number;
  pointsFor: number;
  pointsAgainst: number;
  setsFor: number;
  setsAgainst: number;
  goalDifference: number;
  setsDifference: number;
  pointDifference: number;
  points: number;
  rank: number;
}

function criterionValue(row: LeaderboardRow, crit: string): number {
  const key = crit.replace(/^-/, '');
  switch (key) {
    case 'points':
      return row.points;
    case 'wins':
      return row.wins;
    case 'draws':
      return row.draws;
    case 'losses':
      return row.losses;
    case 'goalDifference':
    case 'pointDifference':
      return key === 'goalDifference' ? row.goalDifference : row.pointDifference;
    case 'setsDifference':
      return row.setsDifference;
    case 'goalsFor':
    case 'pointsFor':
      return row.pointsFor;
    case 'goalsAgainst':
    case 'pointsAgainst':
      return row.pointsAgainst;
    case 'setsFor':
      return row.setsFor;
    case 'played':
      return row.played;
    default:
      return 0;
  }
}

/**
 * Build ranked rows from entities + finished matches.
 * Criteria are applied in order, descending unless prefixed with '-'.
 * Remaining ties break deterministically by label.
 */
export function buildLeaderboard(
  entities: LeaderboardEntity[],
  matches: FinishedMatchLike[],
  opts: { leaguePoints?: LeaguePoints; criteria?: string[] } = {},
): LeaderboardRow[] {
  const lp = opts.leaguePoints ?? { win: 3, draw: 1, loss: 0 };
  const byId = new Map<string, LeaderboardRow>();
  for (const e of entities) {
    byId.set(e.id, {
      ...e,
      played: 0,
      wins: 0,
      losses: 0,
      draws: 0,
      pointsFor: 0,
      pointsAgainst: 0,
      setsFor: 0,
      setsAgainst: 0,
      goalDifference: 0,
      setsDifference: 0,
      pointDifference: 0,
      points: 0,
      rank: 0,
    });
  }

  for (const m of matches) {
    if (!m.aId || !m.bId) continue;
    const a = byId.get(m.aId);
    const b = byId.get(m.bId);
    if (!a || !b) continue;
    a.played++;
    b.played++;
    a.pointsFor += m.totalA;
    a.pointsAgainst += m.totalB;
    b.pointsFor += m.totalB;
    b.pointsAgainst += m.totalA;
    a.setsFor += m.setsA;
    a.setsAgainst += m.setsB;
    b.setsFor += m.setsB;
    b.setsAgainst += m.setsA;
    if (m.winnerSide === 'A') {
      a.wins++;
      b.losses++;
      a.points += lp.win;
      b.points += lp.loss;
    } else if (m.winnerSide === 'B') {
      b.wins++;
      a.losses++;
      b.points += lp.win;
      a.points += lp.loss;
    } else {
      a.draws++;
      b.draws++;
      a.points += lp.draw;
      b.points += lp.draw;
    }
  }

  const rows = [...byId.values()];
  for (const r of rows) {
    r.goalDifference = r.pointsFor - r.pointsAgainst;
    r.pointDifference = r.pointsFor - r.pointsAgainst;
    r.setsDifference = r.setsFor - r.setsAgainst;
  }

  const criteria = opts.criteria?.length ? opts.criteria : ['points', 'wins', 'goalDifference'];
  rows.sort((x, y) => {
    for (const crit of criteria) {
      const asc = crit.startsWith('-');
      const diff = criterionValue(x, crit) - criterionValue(y, crit);
      if (diff !== 0) return asc ? diff : -diff;
    }
    return x.label.localeCompare(y.label);
  });
  rows.forEach((r, i) => {
    r.rank = i + 1;
  });
  return rows;
}

// ─── Fixture generation ──────────────────────────────────────────────────

export interface Fixture {
  round: number;
  matchNumber: number;
  sideAId: string | null;
  sideBId: string | null;
  isBye?: boolean;
  nextMatchNumber?: number | null;
  nextSlot?: Side | null;
}

/** Standard recursive seeding order for a power-of-two bracket. */
export function seedOrder(size: number): number[] {
  if (size === 1) return [1];
  const prev = seedOrder(size / 2);
  const out: number[] = [];
  for (const s of prev) {
    out.push(s, size + 1 - s);
  }
  return out;
}

/**
 * Single-elimination fixtures. Input order = seed order (first = seed 1).
 * When count is not a power of two, top seeds receive byes (sideB null,
 * auto-advance flag) and the fixture list is normalized so every created
 * match has both slots filled except explicit bye placeholders, which the
 * caller resolves by advancing `autoAdvanceId` directly.
 */
export function generateSingleElimination(ids: string[]): Fixture[] {
  if (ids.length < 2) return [];
  let size = 1;
  while (size < ids.length) size *= 2;
  const rounds = Math.log2(size);
  const slots: (string | null)[] = seedOrder(size).map((seed) =>
    seed <= ids.length ? ids[seed - 1] : null,
  );

  const fixtures: Fixture[] = [];
  let matchNumber = 0;

  // Create all rounds first, then wire winners into the next round.
  for (let round = 1; round <= rounds; round++) {
    const matchCount = size / 2 ** round;
    for (let i = 0; i < matchCount; i++) {
      matchNumber++;
      let sideAId: string | null = null;
      let sideBId: string | null = null;
      if (round === 1) {
        sideAId = slots[i * 2];
        sideBId = slots[i * 2 + 1];
      }
      fixtures.push({
        round,
        matchNumber,
        sideAId,
        sideBId,
        isBye: round === 1 && (!sideAId || !sideBId),
        nextMatchNumber: null,
        nextSlot: null,
      });
    }
  }

  for (const f of fixtures) {
    if (f.round >= rounds) continue;
    const nextRoundMatches = fixtures.filter((m) => m.round === f.round + 1);
    const indexInRound = fixtures
      .filter((m) => m.round === f.round)
      .findIndex((m) => m.matchNumber === f.matchNumber);
    const next = nextRoundMatches[Math.floor(indexInRound / 2)];
    f.nextMatchNumber = next.matchNumber;
    f.nextSlot = indexInRound % 2 === 0 ? 'A' : 'B';
  }
  return fixtures;
}

/** Round-robin fixtures via the circle method. Odd counts get a bye slot. */
export function generateRoundRobin(ids: string[]): Fixture[] {
  const teams: (string | null)[] = [...ids];
  if (teams.length % 2 === 1) teams.push(null);
  const n = teams.length;
  const fixtures: Fixture[] = [];
  let matchNumber = 0;
  const rot = [...teams];
  for (let round = 1; round <= n - 1; round++) {
    for (let i = 0; i < n / 2; i++) {
      const a = rot[i];
      const b = rot[n - 1 - i];
      if (a === null || b === null) continue; // bye
      matchNumber++;
      fixtures.push({
        round,
        matchNumber,
        sideAId: a,
        sideBId: b,
        nextMatchNumber: null,
        nextSlot: null,
      });
    }
    // rotate keeping first fixed
    rot.splice(1, 0, rot.pop() as string | null);
  }
  return fixtures;
}
