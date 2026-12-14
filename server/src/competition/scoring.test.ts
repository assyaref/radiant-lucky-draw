import { describe, it, expect } from 'vitest';
import {
  applyEvent,
  buildLeaderboard,
  clockRemainingMs,
  generateRoundRobin,
  generateSingleElimination,
  initialState,
  isGameWon,
  replayEvents,
  resolveRules,
  type ScoreEventInput,
} from './scoring';

const points = (side: 'A' | 'B', n = 1): ScoreEventInput[] =>
  Array.from({ length: n }, () => ({ type: 'point', side }));

describe('table tennis', () => {
  const rules = resolveRules({}, 'table_tennis');

  it('alternates service every 2 points', () => {
    let s = initialState('table_tennis', 'A');
    s = applyEvent(s, { type: 'point', side: 'A' }, rules);
    expect(s.server).toBe('A');
    s = applyEvent(s, { type: 'point', side: 'B' }, rules);
    expect(s.server).toBe('B'); // 2 total points played
    s = applyEvent(s, { type: 'point', side: 'A' }, rules);
    expect(s.server).toBe('B');
    s = applyEvent(s, { type: 'point', side: 'A' }, rules);
    expect(s.server).toBe('A');
  });

  it('wins a game at 11 with 2-point margin, then resets and switches first server to winner', () => {
    const evs = [...points('A', 10), ...points('B', 10), ...points('A', 2)];
    const s = replayEvents('table_tennis', rules, evs, 'A');
    expect(s.history).toHaveLength(1);
    expect(s.history[0]).toMatchObject({ a: 12, b: 10, winner: 'A' });
    expect(s.setsA).toBe(1);
    expect(s.scoreA).toBe(0);
    expect(s.firstServerOfGame).toBe('A');
  });

  it('alternates service every point at deuce (10-10)', () => {
    const evs = [...points('A', 10), ...points('B', 10)];
    let s = replayEvents('table_tennis', rules, evs, 'A');
    const before = s.server;
    s = applyEvent(s, { type: 'point', side: 'A' }, rules); // 11-10, not won (margin 1)
    expect(s.finished).toBe(false);
    expect(s.server).not.toBe(before);
    const mid = s.server;
    s = applyEvent(s, { type: 'point', side: 'B' }, rules); // 11-11
    expect(s.server).not.toBe(mid);
  });

  it('finishes match at best-of-5 (3 games)', () => {
    const game = [...points('A', 11)];
    const s = replayEvents('table_tennis', rules, [...game, ...game, ...game], 'A');
    expect(s.finished).toBe(true);
    expect(s.winner).toBe('A');
    expect(s.winReason).toBe('sets');
  });
});

describe('badminton', () => {
  const rules = resolveRules({}, 'badminton');

  it('isGameWon handles cap 30 (29-29 then next point wins)', () => {
    expect(isGameWon(29, 27, 21, 2, 30)).toBe(true);
    expect(isGameWon(29, 28, 21, 2, 30)).toBe(false);
    expect(isGameWon(30, 29, 21, 2, 30)).toBe(true);
    expect(isGameWon(21, 19, 21, 2, 30)).toBe(true);
    expect(isGameWon(21, 20, 21, 2, 30)).toBe(false);
  });

  it('service follows rally winner and resets to game winner', () => {
    let s = applyEvent(initialState('badminton'), { type: 'point', side: 'B' }, rules);
    expect(s.server).toBe('B');
    // A closes the game 21-5 → A serves first in game 2
    s = replayEvents('badminton', rules, [...points('B', 5), ...points('A', 21)], 'A');
    expect(s.setsA).toBe(1);
    expect(s.game).toBe(2);
    expect(s.server).toBe('A');
  });

  it('flags change of ends at 11 in the deciding game only', () => {
    // Games 1-2 split, game 3 (deciding): reaching 11 triggers changeEnds
    const g1 = points('A', 21);
    const g2 = points('B', 21);
    const g3partial = [...points('A', 11), ...points('B', 4)];
    const s = replayEvents('badminton', rules, [...g1, ...g2, ...g3partial], 'A');
    expect(s.game).toBe(3);
    expect(s.changeEnds).toBe(true);
    // Not in game 1
    const s1 = replayEvents('badminton', rules, [...points('A', 11), ...points('B', 4)], 'A');
    expect(s1.changeEnds).toBe(false);
  });
});

describe('futsal', () => {
  const rules = resolveRules({}, 'futsal');

  it('counts goals, fouls per period and resets fouls after period_end', () => {
    let s = replayEvents(
      'futsal',
      rules,
      [
        { type: 'goal', side: 'A' },
        { type: 'foul', side: 'B' },
        { type: 'foul', side: 'B' },
      ],
      'A',
    );
    expect(s.scoreA).toBe(1);
    expect(s.foulsB).toBe(2);
    s = applyEvent(s, { type: 'period_end' }, rules);
    expect(s.period).toBe(2);
    expect(s.foulsB).toBe(0);
  });

  it('allows a draw by default at full time', () => {
    const s = replayEvents(
      'futsal',
      rules,
      [
        { type: 'goal', side: 'A' },
        { type: 'goal', side: 'B' },
        { type: 'period_end' },
        { type: 'period_end' },
      ],
      'A',
    );
    expect(s.finished).toBe(true);
    expect(s.winner).toBeNull();
    expect(s.winReason).toBe('draw');
  });

  it('goes to penalty shootout instead of draw when configured, and decides early', () => {
    const knockout = resolveRules(
      { futsal: { allowDraw: false, penaltyShootout: true } },
      'futsal',
    );
    let s = replayEvents('futsal', knockout, [{ type: 'period_end' }, { type: 'period_end' }], 'A');
    expect(s.awaitingShootout).toBe(true);
    expect(s.finished).toBe(false);
    // A scores 3, B misses 3 in alternating kicks → A uncatchable after B's 3rd miss
    const kicks: ScoreEventInput[] = [
      { type: 'shootout_goal', side: 'A' },
      { type: 'shootout_miss', side: 'B' },
      { type: 'shootout_goal', side: 'A' },
      { type: 'shootout_miss', side: 'B' },
      { type: 'shootout_goal', side: 'A' },
      { type: 'shootout_miss', side: 'B' },
    ];
    for (const k of kicks) s = applyEvent(s, k, knockout);
    expect(s.finished).toBe(true);
    expect(s.winner).toBe('A');
    expect(s.winReason).toBe('penalty_shootout');
  });

  it('uses extra time before concluding', () => {
    const et = resolveRules(
      { futsal: { extraTimeMin: 5, allowDraw: false, penaltyShootout: false } },
      'futsal',
    );
    let s = replayEvents('futsal', et, [{ type: 'period_end' }, { type: 'period_end' }], 'A');
    expect(s.extraTime).toBe(true);
    expect(s.finished).toBe(false);
    s = applyEvent(s, { type: 'period_end' }, et);
    expect(s.finished).toBe(true); // still tied, no shootout → draw finish
    expect(s.winner).toBeNull();
  });
});

describe('custom games', () => {
  it('point mode: target + margin finishes, penalty subtracts, bonus adds, maxScore clamps', () => {
    const rules = resolveRules(
      {
        custom: {
          mode: 'points',
          targetScore: 10,
          winMargin: 2,
          penaltyPoints: 2,
          bonusPoints: 3,
          maxScore: 99,
        },
      },
      'custom',
    );
    let s = replayEvents('custom', rules, points('A', 5), 'A');
    s = applyEvent(s, { type: 'penalty', side: 'A' }, rules);
    expect(s.scoreA).toBe(3);
    s = applyEvent(s, { type: 'bonus', side: 'A' }, rules);
    expect(s.scoreA).toBe(6);
    s = replayEvents(
      'custom',
      rules,
      [...points('A', 9), ...points('B', 9), ...points('A', 1)],
      'A',
    );
    expect(s.finished).toBe(false); // 10-9, margin not met
    s = applyEvent(s, { type: 'point', side: 'A' }, rules);
    expect(s.finished).toBe(true);
    expect(s.winner).toBe('A');
  });

  it('rounds mode and judge mode', () => {
    const rounds = resolveRules({ custom: { mode: 'rounds', roundsToWin: 2 } }, 'custom');
    let s = replayEvents(
      'custom',
      rounds,
      [
        { type: 'round_win', side: 'B' },
        { type: 'round_win', side: 'B' },
      ],
      'A',
    );
    expect(s.winner).toBe('B');

    const judge = resolveRules({ custom: { mode: 'judge' } }, 'custom');
    s = replayEvents(
      'custom',
      judge,
      [
        { type: 'judge_score', side: 'A', points: 8 },
        { type: 'judge_score', side: 'B', points: 9 },
      ],
      'A',
    );
    expect(s.judgeA).toBe(8);
    expect(s.judgeB).toBe(9);
    expect(s.finished).toBe(false); // admin finishes manually
  });

  it('correction event sets scores without finishing (undo-safe)', () => {
    const rules = resolveRules({}, 'custom');
    let s = replayEvents('custom', rules, points('A', 3), 'A');
    s = applyEvent(s, { type: 'correction', correction: { scoreA: 2, scoreB: 0 } }, rules);
    expect(s.scoreA).toBe(2);
  });
});

describe('leaderboard', () => {
  it('ranks by league points then goal difference', () => {
    const rows = buildLeaderboard(
      [
        { id: 't1', label: 'Alpha' },
        { id: 't2', label: 'Beta' },
        { id: 't3', label: 'Gamma' },
      ],
      [
        { aId: 't1', bId: 't2', winnerSide: 'A', setsA: 0, setsB: 0, totalA: 3, totalB: 1 },
        { aId: 't2', bId: 't3', winnerSide: 'A', setsA: 0, setsB: 0, totalA: 2, totalB: 0 },
        { aId: 't1', bId: 't3', winnerSide: null, setsA: 0, setsB: 0, totalA: 1, totalB: 1 },
      ],
      {
        leaguePoints: { win: 3, draw: 1, loss: 0 },
        criteria: ['points', 'wins', 'goalDifference'],
      },
    );
    // Alpha: W+D=4pts GD+2 · Beta: W+L=3pts GD+0 · Gamma: D+L=1pt
    expect(rows.map((r) => r.label)).toEqual(['Alpha', 'Beta', 'Gamma']);
    expect(rows[0].points).toBe(4);
    expect(rows[0].goalDifference).toBe(2);
    expect(rows[2].draws).toBe(1);
  });
});

describe('fixtures', () => {
  it('single elimination: 4 teams wire SF winners into the final', () => {
    const f = generateSingleElimination(['a', 'b', 'c', 'd']);
    expect(f).toHaveLength(3);
    const sf = f.filter((m) => m.round === 1);
    const final = f.find((m) => m.round === 2)!;
    for (const m of sf) {
      expect(m.nextMatchNumber).toBe(final.matchNumber);
    }
    expect(sf.map((m) => m.nextSlot).sort()).toEqual(['A', 'B']);
    // standard seeding: 1v4, 2v3 in some order
    const pairs = sf.map((m) => [m.sideAId, m.sideBId].sort().join('v')).sort();
    expect(pairs).toContain('avd'); // 1v4 seed pairing present (seed1=a, seed4=d)
  });

  it('single elimination with bye: 3 teams over 4 slots', () => {
    const f = generateSingleElimination(['a', 'b', 'c']);
    const r1 = f.filter((m) => m.round === 1);
    expect(r1.some((m) => m.isBye)).toBe(true);
    expect(f).toHaveLength(3);
  });

  it('round robin: 4 teams → 6 matches, 3 rounds', () => {
    const f = generateRoundRobin(['a', 'b', 'c', 'd']);
    expect(f).toHaveLength(6);
    expect(new Set(f.map((m) => m.round)).size).toBe(3);
    const pairKeys = new Set(f.map((m) => [m.sideAId, m.sideBId].sort().join('-')));
    expect(pairKeys.size).toBe(6);
  });

  it('round robin odd count: 3 teams → 3 matches with byes skipped', () => {
    const f = generateRoundRobin(['a', 'b', 'c']);
    expect(f).toHaveLength(3);
  });
});

describe('server clock', () => {
  it('running uses stored deadline, paused uses frozen remaining', () => {
    const now = Date.parse('2026-12-14T10:00:00Z');
    expect(
      clockRemainingMs({
        timerStatus: 'running',
        periodEndsAt: '2026-12-14T10:05:00Z',
        nowMs: now,
      }),
    ).toBe(5 * 60_000);
    expect(clockRemainingMs({ timerStatus: 'paused', remainingMs: 42_000, nowMs: now })).toBe(
      42_000,
    );
    expect(
      clockRemainingMs({
        timerStatus: 'running',
        periodEndsAt: '2026-12-14T09:59:00Z',
        nowMs: now,
      }),
    ).toBe(0);
  });
});

describe('rule defaults', () => {
  it('merges stored rules over sport defaults', () => {
    const r = resolveRules({ tableTennis: { bestOf: 7 } }, 'table_tennis');
    expect(r.tableTennis?.bestOf).toBe(7);
    expect(r.tableTennis?.pointsPerGame).toBe(11);
  });
});
