/**
 * Competition Management DTOs
 * SportType: futsal | table_tennis | badminton | custom
 * MatchStatus: scheduled | ready | live | paused | finished | cancelled
 */

export interface CreateCompetitionRequest {
  name: string;
  description?: string;
  eventId?: string | null;
  sportType: string;
  category?: string;
  format?: string;
  mode?: string; // team | individual
  status?: string;
  competitionDate?: string | null;
  venue?: string;
  numCourts?: number;
  logoUrl?: string;
  bannerUrl?: string;
  rules?: Record<string, unknown>;
}

export type UpdateCompetitionRequest = Partial<CreateCompetitionRequest>;

export interface CreateTeamRequest {
  name: string;
  department?: string;
  logoUrl?: string;
  captainName?: string;
  status?: string;
}

export interface CreateCompetitionParticipantRequest {
  name: string;
  department?: string;
  gender?: string;
  teamId?: string | null;
  participantId?: string | null;
  status?: string;
}

export interface CreateCourtRequest {
  name: string;
  sortOrder?: number;
}

export interface CreateMatchRequest {
  round?: number;
  matchNumber?: number;
  bracketLabel?: string;
  courtId?: string | null;
  teamAId?: string | null;
  teamBId?: string | null;
  participantAId?: string | null;
  participantBId?: string | null;
  sideALabel?: string;
  sideBLabel?: string;
  scheduledAt?: string | null;
  operatorId?: string | null;
}

export interface RecordScoreRequest {
  side?: 'A' | 'B' | null;
  type: string;
  points?: number;
  period?: number;
  winnerSide?: 'A' | 'B' | null;
  idempotencyKey?: string;
  correction?: {
    scoreA?: number;
    scoreB?: number;
    setsA?: number;
    setsB?: number;
    totalA?: number;
    totalB?: number;
  };
}

export interface TimerRequest {
  action: 'start' | 'pause' | 'resume' | 'reset' | 'end_period';
  durationMs?: number;
}

export interface CreateJudgeScoreRequest {
  matchId?: string | null;
  participantId?: string | null;
  teamId?: string | null;
  criteria: string;
  score: number;
  notes?: string;
}

export interface CreateDisplayRequest {
  name: string;
  mode?: string; // auto | single | multi | leaderboard | schedule
  matchId?: string | null;
  isActive?: boolean;
  settings?: Record<string, unknown>;
}

export interface ImportTeamRow {
  name: string;
  department?: string;
  captainName?: string;
  status?: string;
}

export interface ImportParticipantRow {
  name: string;
  department?: string;
  gender?: string;
  teamName?: string;
  status?: string;
}

export interface ImportMatchRow {
  sideA: string;
  sideB: string;
  round?: number;
  matchNumber?: number;
  courtName?: string;
  scheduledAt?: string | null;
  bracketLabel?: string;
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
