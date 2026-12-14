/**
 * Competition Management API Client — /api/competitions
 * Public scoreboard: /api/public/scoreboard/:token (no auth header needed;
 * the shared client simply sends none when logged out and the endpoint
 * ignores auth either way).
 */

import api from './client';

export type SportType = 'futsal' | 'table_tennis' | 'badminton' | 'custom';
export type MatchStatus = 'scheduled' | 'ready' | 'live' | 'paused' | 'finished' | 'cancelled';

export interface CompetitionData {
  id: string;
  eventId?: string | null;
  name: string;
  description?: string | null;
  sportType: SportType;
  category: string;
  format: string;
  mode: 'team' | 'individual';
  status: string;
  competitionDate?: string | null;
  venue?: string | null;
  numCourts: number;
  logoUrl?: string | null;
  bannerUrl?: string | null;
  rules?: Record<string, any>;
  createdBy?: string | null;
  createdAt: string;
  updatedAt: string;
  _count?: { teams: number; participants: number; matches: number };
  _counts?: { teams: number; participants: number; matches: number; courts: number };
}

export interface CompetitionCourt {
  id: string;
  competitionId: string;
  name: string;
  sortOrder: number;
}

export interface CompetitionTeam {
  id: string;
  competitionId: string;
  name: string;
  department?: string | null;
  logoUrl?: string | null;
  captainName?: string | null;
  status: string;
  _count?: { participants: number };
}

export interface CompetitionParticipant {
  id: string;
  competitionId: string;
  teamId?: string | null;
  participantId?: string | null;
  name: string;
  department?: string | null;
  gender?: string | null;
  status: string;
  team?: CompetitionTeam | null;
}

export interface MatchClock {
  timerStatus: string;
  periodEndsAt: string | null;
  remainingMs: number | null;
  remainingNowMs: number;
  serverNow: string;
}

export interface MatchState {
  sport: SportType;
  scoreA: number;
  scoreB: number;
  totalA: number;
  totalB: number;
  setsA: number;
  setsB: number;
  game: number;
  period: number;
  server: 'A' | 'B';
  changeEnds: boolean;
  foulsA: number;
  foulsB: number;
  foulOutA: boolean;
  foulOutB: boolean;
  timeoutsA: number;
  timeoutsB: number;
  judgeA: number;
  judgeB: number;
  penA: number;
  penB: number;
  extraTime?: boolean;
  awaitingShootout: boolean;
  finished: boolean;
  winner: 'A' | 'B' | null;
  winReason: string | null;
  history: { game: number; a: number; b: number; winner: 'A' | 'B' }[];
}

export interface CompetitionMatch {
  id: string;
  competitionId: string;
  courtId?: string | null;
  courtName?: string | null;
  round: number;
  matchNumber: number;
  bracketLabel?: string | null;
  teamAId?: string | null;
  teamBId?: string | null;
  participantAId?: string | null;
  participantBId?: string | null;
  sideALabel: string;
  sideBLabel: string;
  scheduledAt?: string | null;
  status: MatchStatus;
  period: number;
  scoreA: number;
  scoreB: number;
  setsA: number;
  setsB: number;
  totalA: number;
  totalB: number;
  winnerSide?: 'A' | 'B' | null;
  nextMatchId?: string | null;
  nextSlot?: string | null;
  operatorId?: string | null;
  timerStatus: string;
  state?: MatchState | null;
  clock?: MatchClock;
  startedAt?: string | null;
  endedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ScoreEventRecord {
  id: string;
  matchId: string;
  side?: string | null;
  type: string;
  points: number;
  period?: number | null;
  undoneAt?: string | null;
  createdAt: string;
}

export interface MatchDetail extends CompetitionMatch {
  competition?: { id: string; name: string; sportType: SportType; format: string; mode: string };
  rules?: Record<string, any>;
  events?: ScoreEventRecord[];
}

export interface LeaderboardRow {
  id: string;
  label: string;
  department?: string | null;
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

export interface JudgeScore {
  id: string;
  competitionId: string;
  matchId?: string | null;
  participantId?: string | null;
  teamId?: string | null;
  judgeName?: string | null;
  criteria: string;
  score: number;
  notes?: string | null;
  createdAt: string;
}

export interface ScoreboardDisplay {
  id: string;
  competitionId: string;
  token: string;
  name: string;
  mode: 'auto' | 'single' | 'multi' | 'leaderboard' | 'schedule';
  matchId?: string | null;
  isActive: boolean;
  settings?: Record<string, any> | null;
}

export interface ImportRowProblem {
  row: number;
  reason: string;
}

export interface ImportResult {
  created: number;
  createdIds: string[];
  createdTeams: number;
  createdCourts: number;
  skipped: ImportRowProblem[];
  failed: ImportRowProblem[];
}

export interface DashboardSummary {
  totalCompetitions: number;
  totalTeams: number;
  totalParticipants: number;
  liveMatches: number;
  completedMatches: number;
  upcomingMatches: number;
  currentLeaders: LeaderboardRow[];
  currentCompetitionId: string | null;
}

type Envelope<T> = { success: boolean; data: T };

const qs = (params: Record<string, string | number | undefined>) => {
  const u = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== '') u.set(k, String(v));
  const s = u.toString();
  return s ? `?${s}` : '';
};

export const competitionApi = {
  dashboard: () => api.get<Envelope<DashboardSummary>>('/competitions/dashboard'),

  list: (params: { sportType?: string; status?: string; page?: number; limit?: number } = {}) =>
    api.get<Envelope<CompetitionData[]> & { meta?: any }>(`/competitions${qs(params)}`),

  getById: (id: string) => api.get<Envelope<CompetitionData>>(`/competitions/${id}`),

  create: (payload: Partial<CompetitionData>) =>
    api.post<Envelope<CompetitionData>>('/competitions', payload),

  update: (id: string, payload: Partial<CompetitionData>) =>
    api.put<Envelope<CompetitionData>>(`/competitions/${id}`, payload),

  remove: (id: string) => api.delete<Envelope<null>>(`/competitions/${id}`),

  courts: {
    list: (cid: string) => api.get<Envelope<CompetitionCourt[]>>(`/competitions/${cid}/courts`),
    create: (cid: string, payload: { name: string; sortOrder?: number }) =>
      api.post<Envelope<CompetitionCourt>>(`/competitions/${cid}/courts`, payload),
    remove: (cid: string, courtId: string) =>
      api.delete<Envelope<null>>(`/competitions/${cid}/courts/${courtId}`),
  },

  teams: {
    list: (cid: string) => api.get<Envelope<CompetitionTeam[]>>(`/competitions/${cid}/teams`),
    create: (cid: string, payload: Partial<CompetitionTeam>) =>
      api.post<Envelope<CompetitionTeam>>(`/competitions/${cid}/teams`, payload),
    update: (cid: string, teamId: string, payload: Partial<CompetitionTeam>) =>
      api.put<Envelope<CompetitionTeam>>(`/competitions/${cid}/teams/${teamId}`, payload),
    remove: (cid: string, teamId: string) =>
      api.delete<Envelope<null>>(`/competitions/${cid}/teams/${teamId}`),
    import: (cid: string, rows: Record<string, unknown>[]) =>
      api.post<Envelope<ImportResult>>(`/competitions/${cid}/teams/import`, { rows }),
  },

  participants: {
    list: (cid: string) =>
      api.get<Envelope<CompetitionParticipant[]>>(`/competitions/${cid}/participants`),
    create: (cid: string, payload: Partial<CompetitionParticipant>) =>
      api.post<Envelope<CompetitionParticipant>>(`/competitions/${cid}/participants`, payload),
    update: (cid: string, pid: string, payload: Partial<CompetitionParticipant>) =>
      api.put<Envelope<CompetitionParticipant>>(
        `/competitions/${cid}/participants/${pid}`,
        payload,
      ),
    remove: (cid: string, pid: string) =>
      api.delete<Envelope<null>>(`/competitions/${cid}/participants/${pid}`),
    import: (cid: string, rows: Record<string, unknown>[]) =>
      api.post<Envelope<ImportResult>>(`/competitions/${cid}/participants/import`, { rows }),
  },

  matches: {
    list: (
      params: {
        competitionId?: string;
        status?: string;
        courtId?: string;
        page?: number;
        limit?: number;
      } = {},
    ) =>
      api.get<Envelope<CompetitionMatch[]>>(
        `/competitions${qs({ ...params, limit: params.limit ?? 200 })}`,
      ),
    listByCompetition: (
      cid: string,
      params: { status?: string; page?: number; limit?: number } = {},
    ) => api.get<Envelope<CompetitionMatch[]>>(`/competitions/${cid}/matches${qs(params)}`),
    getById: (id: string) => api.get<Envelope<MatchDetail>>(`/competitions/matches/${id}`),
    create: (cid: string, payload: Partial<CompetitionMatch> & { scheduledAt?: string | null }) =>
      api.post<Envelope<CompetitionMatch>>(`/competitions/${cid}/matches`, payload),
    update: (id: string, payload: Partial<CompetitionMatch>) =>
      api.put<Envelope<CompetitionMatch>>(`/competitions/matches/${id}`, payload),
    generateFixtures: (cid: string, format: 'single_elimination' | 'round_robin', force = false) =>
      api.post<Envelope<{ generated: number; format: string }>>(
        `/competitions/${cid}/generate-fixtures`,
        {
          format,
          force,
        },
      ),
    import: (cid: string, rows: Record<string, unknown>[]) =>
      api.post<Envelope<ImportResult>>(`/competitions/${cid}/matches/import`, { rows }),
    score: (
      id: string,
      payload: {
        side?: 'A' | 'B' | null;
        type: string;
        points?: number;
        winnerSide?: 'A' | 'B' | null;
        idempotencyKey?: string;
      },
    ) => api.post<Envelope<CompetitionMatch>>(`/competitions/matches/${id}/score`, payload),
    undoScore: (id: string) =>
      api.post<Envelope<CompetitionMatch>>(`/competitions/matches/${id}/undo-score`, {}),
    correctScore: (
      id: string,
      correction: { scoreA: number; scoreB: number; setsA?: number; setsB?: number },
    ) =>
      api.post<Envelope<CompetitionMatch>>(`/competitions/matches/${id}/correct-score`, correction),
    finish: (id: string, winnerSide?: 'A' | 'B' | null) =>
      api.post<Envelope<CompetitionMatch>>(`/competitions/matches/${id}/finish`, { winnerSide }),
    timer: (
      id: string,
      payload: {
        action: 'start' | 'pause' | 'resume' | 'reset' | 'end_period';
        durationMs?: number;
      },
    ) => api.post<Envelope<CompetitionMatch>>(`/competitions/matches/${id}/timer`, payload),
  },

  leaderboard: (cid: string) =>
    api.get<Envelope<LeaderboardRow[]>>(`/competitions/${cid}/leaderboard`),

  bracket: (cid: string) =>
    api.get<
      Envelope<{
        competitionId: string;
        format: string;
        rounds: { round: number; matches: CompetitionMatch[] }[];
      }>
    >(`/competitions/${cid}/bracket`),

  report: (cid: string) =>
    api.get<
      Envelope<{
        competition: any;
        leaderboard: LeaderboardRow[];
        matches: CompetitionMatch[];
        judgeScores: JudgeScore[];
        generatedAt: string;
      }>
    >(`/competitions/${cid}/report`),

  judgeScores: {
    list: (cid: string) => api.get<Envelope<JudgeScore[]>>(`/competitions/${cid}/judge-scores`),
    create: (
      cid: string,
      payload: {
        matchId?: string | null;
        participantId?: string | null;
        teamId?: string | null;
        criteria: string;
        score: number;
        notes?: string;
      },
    ) => api.post<Envelope<JudgeScore>>(`/competitions/${cid}/judge-scores`, payload),
  },

  displays: {
    list: (cid: string) => api.get<Envelope<ScoreboardDisplay[]>>(`/competitions/${cid}/displays`),
    create: (cid: string, payload: Partial<ScoreboardDisplay>) =>
      api.post<Envelope<ScoreboardDisplay>>(`/competitions/${cid}/displays`, payload),
    update: (
      cid: string,
      displayId: string,
      payload: Partial<ScoreboardDisplay> & { regenerateToken?: boolean },
    ) =>
      api.put<Envelope<ScoreboardDisplay>>(`/competitions/${cid}/displays/${displayId}`, payload),
    remove: (cid: string, displayId: string) =>
      api.delete<Envelope<null>>(`/competitions/${cid}/displays/${displayId}`),
  },
};

export interface PublicScoreboardMatch {
  id: string;
  round: number;
  matchNumber: number;
  bracketLabel?: string | null;
  sideALabel: string;
  sideBLabel: string;
  courtName?: string | null;
  status: string;
  scheduledAt?: string | null;
  scoreA: number;
  scoreB: number;
  setsA: number;
  setsB: number;
  totalA: number;
  totalB: number;
  winnerSide?: 'A' | 'B' | null;
  period: number;
  server?: 'A' | 'B' | null;
  changeEnds: boolean;
  foulsA: number;
  foulsB: number;
  foulOutA: boolean;
  foulOutB: boolean;
  penA: number;
  penB: number;
  extraTime?: boolean;
  awaitingShootout: boolean;
  finished: boolean;
  history: { game: number; a: number; b: number; winner: 'A' | 'B' }[];
  clock: MatchClock;
}

export interface PublicScoreboard {
  display: { name: string; mode: string };
  competition: {
    id: string;
    name: string;
    sportType: SportType;
    format: string;
    venue?: string | null;
    competitionDate?: string | null;
    logoUrl?: string | null;
    bannerUrl?: string | null;
    status: string;
  };
  matches: PublicScoreboardMatch[];
  leaderboard: LeaderboardRow[] | null;
  schedule: PublicScoreboardMatch[] | null;
  serverNow: string;
}

export const publicScoreboardApi = {
  fetch: (token: string) => api.get<Envelope<PublicScoreboard>>(`/public/scoreboard/${token}`),
};

export default competitionApi;
