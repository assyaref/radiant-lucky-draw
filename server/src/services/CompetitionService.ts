/**
 * CompetitionService — Competition Management module.
 *
 * Server-authoritative scoring: every score change is appended to
 * match_score_events inside a transaction, match state is re-derived by
 * replaying active events through the pure scoring engine
 * (server/src/competition/scoring.ts), only then broadcast over
 * Supabase Realtime. Undo marks an event undone and replays — history is
 * never rewritten. Public scoreboard reads go through a token-guarded,
 * field-whitelisted projection.
 */

import { randomUUID } from 'crypto';
import { prisma } from '../lib/prisma';
import { AuditService } from './AuditService';
import { RealtimeService } from '../realtime';
import { NotFoundError, ValidationError, ConflictError } from '../utils';
import {
  buildLeaderboard,
  clockRemainingMs,
  generateRoundRobin,
  generateSingleElimination,
  initialState,
  periodEndIso,
  replayEvents,
  resolveRules,
  type CompetitionRules,
  type MatchState,
  type ScoreEventInput,
  type SportType,
} from '../competition/scoring';
import type {
  CreateCompetitionRequest,
  UpdateCompetitionRequest,
  CreateTeamRequest,
  CreateCompetitionParticipantRequest,
  CreateCourtRequest,
  CreateMatchRequest,
  RecordScoreRequest,
  TimerRequest,
  CreateJudgeScoreRequest,
  CreateDisplayRequest,
  ImportTeamRow,
  ImportParticipantRow,
  ImportMatchRow,
  ImportResult,
} from '../dto/competition.dto';

const SPORTS = ['futsal', 'table_tennis', 'badminton', 'custom'];
const FORMATS = [
  'single_elimination',
  'double_elimination',
  'round_robin',
  'group_stage',
  'knockout',
  'friendly',
  'custom',
];
const COMP_STATUSES = ['draft', 'registration', 'ongoing', 'completed', 'cancelled'];
const MATCH_STATUSES = ['scheduled', 'ready', 'live', 'paused', 'finished', 'cancelled'];
const FUTSAL_TYPES = [
  'goal',
  'penalty_goal',
  'foul',
  'timeout',
  'period_end',
  'shootout_goal',
  'shootout_miss',
  'finish',
];
const RALLY_TYPES = ['point', 'finish'];

const plain = (v: any) => JSON.parse(JSON.stringify(v ?? null));
const iso = (d: any): string | null => (d ? new Date(d).toISOString() : null);

function assertEnum(value: string | undefined, allowed: string[], field: string): void {
  if (value !== undefined && !allowed.includes(value)) {
    throw new ValidationError(`Invalid ${field}: ${value}. Allowed: ${allowed.join(', ')}`);
  }
}

function sideLabel(match: any, side: 'A' | 'B'): string {
  const direct = side === 'A' ? match.sideALabel : match.sideBLabel;
  if (direct) return direct;
  const rel =
    side === 'A' ? (match.teamA ?? match.participantA) : (match.teamB ?? match.participantB);
  if (rel?.name) return rel.name;
  return 'TBD';
}

function serializeMatch(match: any, rules?: CompetitionRules, sport?: string) {
  const state: MatchState | null =
    plain(match.state) ?? (sport ? initialState(sport as SportType) : null);
  const now = Date.now();
  return {
    ...plain(match),
    sideALabel: sideLabel(match, 'A'),
    sideBLabel: sideLabel(match, 'B'),
    courtName: match.court?.name ?? null,
    state,
    rules: rules ?? undefined,
    clock: {
      timerStatus: match.timerStatus,
      periodEndsAt: iso(match.periodEndsAt),
      remainingMs: match.remainingMs ?? null,
      remainingNowMs: clockRemainingMs({
        timerStatus: match.timerStatus,
        periodEndsAt: match.periodEndsAt,
        remainingMs: match.remainingMs,
        nowMs: now,
      }),
      serverNow: new Date(now).toISOString(),
    },
    scheduledAt: iso(match.scheduledAt),
    startedAt: iso(match.startedAt),
    endedAt: iso(match.endedAt),
    createdAt: iso(match.createdAt),
    updatedAt: iso(match.updatedAt),
  };
}

const MATCH_INCLUDE = {
  teamA: true,
  teamB: true,
  participantA: true,
  participantB: true,
  court: true,
} as const;

export class CompetitionService {
  constructor(
    private auditService?: AuditService,
    private realtimeService?: RealtimeService,
  ) {}

  private async audit(
    userId: string | undefined,
    action: string,
    entityId: string,
    metadata?: any,
  ) {
    try {
      await this.auditService?.log({
        userId: userId ?? null,
        action: action as any,
        entity: 'competition',
        entityId,
        metadata: metadata ?? null,
      });
    } catch {
      /* audit must never break the mutation */
    }
  }

  private async broadcast(event: string, payload: Record<string, unknown>) {
    try {
      await this.realtimeService?.broadcastNow(event, payload as any);
    } catch {
      /* realtime is best-effort; state is already persisted */
    }
  }

  private async getCompetitionOrThrow(id: string, tx: any = prisma) {
    const comp = await tx.competition.findUnique({ where: { id } });
    if (!comp || comp.deletedAt) throw new NotFoundError('Competition', id);
    return comp;
  }

  private rulesFor(comp: any): CompetitionRules {
    return resolveRules(comp.rules, comp.sportType as SportType);
  }

  // ─── Dashboard summary ──────────────────────────────────────
  async dashboardSummary() {
    const [competitions, teams, participants, live, finished, upcoming] = await Promise.all([
      prisma.competition.count({ where: { deletedAt: null } }),
      prisma.competitionTeam.count({ where: { deletedAt: null } }),
      prisma.competitionParticipant.count({ where: { deletedAt: null } }),
      prisma.competitionMatch.count({ where: { deletedAt: null, status: 'live' } }),
      prisma.competitionMatch.count({ where: { deletedAt: null, status: 'finished' } }),
      prisma.competitionMatch.count({
        where: { deletedAt: null, status: { in: ['scheduled', 'ready'] } },
      }),
    ]);
    const ongoing = await prisma.competition.findFirst({
      where: { deletedAt: null, status: 'ongoing' },
      orderBy: { createdAt: 'desc' },
    });
    const leaders = ongoing ? (await this.leaderboard(ongoing.id)).slice(0, 3) : [];
    return {
      totalCompetitions: competitions,
      totalTeams: teams,
      totalParticipants: participants,
      liveMatches: live,
      completedMatches: finished,
      upcomingMatches: upcoming,
      currentLeaders: leaders,
      currentCompetitionId: ongoing?.id ?? null,
    };
  }

  // ─── Competitions CRUD ──────────────────────────────────────
  async listCompetitions(
    params: { sportType?: string; status?: string; page?: number; limit?: number } = {},
  ) {
    const page = params.page ?? 1;
    const limit = params.limit ?? 50;
    const where: any = { deletedAt: null };
    if (params.sportType) where.sportType = params.sportType;
    if (params.status) where.status = params.status;
    const [data, total] = await Promise.all([
      prisma.competition.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: { _count: { select: { teams: true, participants: true, matches: true } } },
      }),
      prisma.competition.count({ where }),
    ]);
    return {
      data: data.map((c: any) => ({
        ...plain(c),
        competitionDate: iso(c.competitionDate),
        createdAt: iso(c.createdAt),
        updatedAt: iso(c.updatedAt),
      })),
      total,
      page,
      limit,
    };
  }

  async getCompetition(id: string) {
    const comp = await this.getCompetitionOrThrow(id);
    const counts = await Promise.all([
      prisma.competitionTeam.count({ where: { competitionId: id, deletedAt: null } }),
      prisma.competitionParticipant.count({ where: { competitionId: id, deletedAt: null } }),
      prisma.competitionMatch.count({ where: { competitionId: id, deletedAt: null } }),
      prisma.competitionCourt.count({ where: { competitionId: id, deletedAt: null } }),
    ]);
    return {
      ...plain(comp),
      rules: this.rulesFor(comp),
      competitionDate: iso(comp.competitionDate),
      createdAt: iso(comp.createdAt),
      updatedAt: iso(comp.updatedAt),
      _counts: { teams: counts[0], participants: counts[1], matches: counts[2], courts: counts[3] },
    };
  }

  async createCompetition(data: CreateCompetitionRequest, userId?: string) {
    if (!data.name?.trim()) throw new ValidationError('Competition name is required');
    assertEnum(data.sportType, SPORTS, 'sportType');
    assertEnum(data.format, FORMATS, 'format');
    assertEnum(data.status, COMP_STATUSES, 'status');
    assertEnum(data.mode, ['team', 'individual'], 'mode');
    if (data.numCourts !== undefined && (data.numCourts < 1 || data.numCourts > 64)) {
      throw new ValidationError('numCourts must be between 1 and 64');
    }
    const comp = await prisma.competition.create({
      data: {
        name: data.name.trim(),
        description: data.description ?? null,
        eventId: data.eventId ?? null,
        sportType: data.sportType,
        category: data.category ?? 'general',
        format: data.format ?? 'single_elimination',
        mode: data.mode ?? 'team',
        status: data.status ?? 'draft',
        competitionDate: data.competitionDate ? new Date(data.competitionDate) : null,
        venue: data.venue ?? null,
        numCourts: data.numCourts ?? 1,
        logoUrl: data.logoUrl ?? null,
        bannerUrl: data.bannerUrl ?? null,
        rules: data.rules ?? {},
        createdBy: userId ?? null,
      },
    });
    // Default courts
    for (let i = 1; i <= (data.numCourts ?? 1); i++) {
      await prisma.competitionCourt.create({
        data: { competitionId: comp.id, name: `Court ${i}`, sortOrder: i },
      });
    }
    await this.audit(userId, 'CREATE', comp.id, { sportType: comp.sportType });
    return this.getCompetition(comp.id);
  }

  async updateCompetition(id: string, data: UpdateCompetitionRequest, userId?: string) {
    await this.getCompetitionOrThrow(id);
    assertEnum(data.sportType, SPORTS, 'sportType');
    assertEnum(data.format, FORMATS, 'format');
    assertEnum(data.status, COMP_STATUSES, 'status');
    assertEnum(data.mode, ['team', 'individual'], 'mode');
    const patch: any = {};
    const fields = [
      'name',
      'description',
      'eventId',
      'sportType',
      'category',
      'format',
      'mode',
      'status',
      'venue',
      'numCourts',
      'logoUrl',
      'bannerUrl',
      'rules',
    ] as const;
    for (const f of fields) if (data[f] !== undefined) patch[f] = data[f];
    if (data.competitionDate !== undefined)
      patch.competitionDate = data.competitionDate ? new Date(data.competitionDate) : null;
    const updated = await prisma.competition.update({ where: { id }, data: patch });
    await this.audit(userId, 'UPDATE', id);
    return this.getCompetition(updated.id);
  }

  async deleteCompetition(id: string, userId?: string) {
    await this.getCompetitionOrThrow(id);
    await prisma.competition.update({ where: { id }, data: { deletedAt: new Date() } });
    await this.audit(userId, 'DELETE', id);
  }

  // ─── Courts ─────────────────────────────────────────────────
  async listCourts(competitionId: string) {
    await this.getCompetitionOrThrow(competitionId);
    const rows = await prisma.competitionCourt.findMany({
      where: { competitionId, deletedAt: null },
      orderBy: { sortOrder: 'asc' },
    });
    return plain(rows);
  }

  async createCourt(competitionId: string, data: CreateCourtRequest, userId?: string) {
    await this.getCompetitionOrThrow(competitionId);
    if (!data.name?.trim()) throw new ValidationError('Court name is required');
    const court = await prisma.competitionCourt.create({
      data: { competitionId, name: data.name.trim(), sortOrder: data.sortOrder ?? 0 },
    });
    await this.audit(userId, 'CREATE', court.id, { competitionId });
    return plain(court);
  }

  async deleteCourt(competitionId: string, courtId: string, userId?: string) {
    const court = await prisma.competitionCourt.findUnique({ where: { id: courtId } });
    if (!court || court.competitionId !== competitionId || court.deletedAt) {
      throw new NotFoundError('Court', courtId);
    }
    await prisma.competitionCourt.update({
      where: { id: courtId },
      data: { deletedAt: new Date() },
    });
    await this.audit(userId, 'DELETE', courtId, { competitionId });
  }

  // ─── Teams ──────────────────────────────────────────────────
  async listTeams(competitionId: string) {
    await this.getCompetitionOrThrow(competitionId);
    const rows = await prisma.competitionTeam.findMany({
      where: { competitionId, deletedAt: null },
      orderBy: { createdAt: 'asc' },
      include: { _count: { select: { participants: true } } },
    });
    return plain(rows);
  }

  async createTeam(competitionId: string, data: CreateTeamRequest, userId?: string) {
    await this.getCompetitionOrThrow(competitionId);
    if (!data.name?.trim()) throw new ValidationError('Team name is required');
    const team = await prisma.competitionTeam.create({
      data: {
        competitionId,
        name: data.name.trim(),
        department: data.department ?? null,
        logoUrl: data.logoUrl ?? null,
        captainName: data.captainName ?? null,
        status: data.status ?? 'active',
      },
    });
    await this.audit(userId, 'CREATE', team.id, { competitionId, kind: 'team' });
    return plain(team);
  }

  async updateTeam(
    competitionId: string,
    teamId: string,
    data: Partial<CreateTeamRequest>,
    userId?: string,
  ) {
    const team = await prisma.competitionTeam.findUnique({ where: { id: teamId } });
    if (!team || team.competitionId !== competitionId || team.deletedAt)
      throw new NotFoundError('Team', teamId);
    const patch: any = {};
    for (const f of ['name', 'department', 'logoUrl', 'captainName', 'status'] as const) {
      if (data[f] !== undefined) patch[f] = data[f];
    }
    const updated = await prisma.competitionTeam.update({ where: { id: teamId }, data: patch });
    await this.audit(userId, 'UPDATE', teamId, { competitionId });
    return plain(updated);
  }

  async deleteTeam(competitionId: string, teamId: string, userId?: string) {
    const team = await prisma.competitionTeam.findUnique({ where: { id: teamId } });
    if (!team || team.competitionId !== competitionId || team.deletedAt)
      throw new NotFoundError('Team', teamId);
    await prisma.competitionTeam.update({ where: { id: teamId }, data: { deletedAt: new Date() } });
    await this.audit(userId, 'DELETE', teamId, { competitionId });
  }

  // ─── Participants ───────────────────────────────────────────
  async listParticipants(competitionId: string) {
    await this.getCompetitionOrThrow(competitionId);
    const rows = await prisma.competitionParticipant.findMany({
      where: { competitionId, deletedAt: null },
      orderBy: { createdAt: 'asc' },
      include: { team: true },
    });
    return plain(rows);
  }

  async createParticipant(
    competitionId: string,
    data: CreateCompetitionParticipantRequest,
    userId?: string,
  ) {
    await this.getCompetitionOrThrow(competitionId);
    if (!data.name?.trim()) throw new ValidationError('Participant name is required');
    if (data.teamId) {
      const team = await prisma.competitionTeam.findUnique({ where: { id: data.teamId } });
      if (!team || team.competitionId !== competitionId || team.deletedAt) {
        throw new ValidationError('teamId does not belong to this competition');
      }
    }
    const p = await prisma.competitionParticipant.create({
      data: {
        competitionId,
        name: data.name.trim(),
        department: data.department ?? null,
        gender: data.gender ?? null,
        teamId: data.teamId ?? null,
        participantId: data.participantId ?? null,
        status: data.status ?? 'registered',
      },
    });
    await this.audit(userId, 'CREATE', p.id, { competitionId, kind: 'participant' });
    return plain(p);
  }

  async updateParticipant(
    competitionId: string,
    participantId: string,
    data: Partial<CreateCompetitionParticipantRequest>,
    userId?: string,
  ) {
    const p = await prisma.competitionParticipant.findUnique({ where: { id: participantId } });
    if (!p || p.competitionId !== competitionId || p.deletedAt)
      throw new NotFoundError('Participant', participantId);
    const patch: any = {};
    for (const f of [
      'name',
      'department',
      'gender',
      'status',
      'teamId',
      'participantId',
    ] as const) {
      if (data[f] !== undefined) patch[f] = data[f];
    }
    const updated = await prisma.competitionParticipant.update({
      where: { id: participantId },
      data: patch,
    });
    await this.audit(userId, 'UPDATE', participantId, { competitionId });
    return plain(updated);
  }

  async deleteParticipant(competitionId: string, participantId: string, userId?: string) {
    const p = await prisma.competitionParticipant.findUnique({ where: { id: participantId } });
    if (!p || p.competitionId !== competitionId || p.deletedAt)
      throw new NotFoundError('Participant', participantId);
    await prisma.competitionParticipant.update({
      where: { id: participantId },
      data: { deletedAt: new Date() },
    });
    await this.audit(userId, 'DELETE', participantId, { competitionId });
  }

  // ─── Bulk import (Excel/CSV parsed client-side, rows validated here) ──
  private assertImportRows(rows: unknown): any[] {
    if (!Array.isArray(rows)) throw new ValidationError('rows must be an array');
    if (rows.length === 0) throw new ValidationError('rows is empty');
    if (rows.length > 1000) throw new ValidationError('Maximum 1000 rows per import');
    return rows;
  }

  private emptyImportResult(): ImportResult {
    return {
      created: 0,
      createdIds: [],
      createdTeams: 0,
      createdCourts: 0,
      skipped: [],
      failed: [],
    };
  }

  private findTeamByName(teams: any[], teamName: string) {
    const key = teamName.trim().toLowerCase();
    return teams.find((t) => String(t.name).trim().toLowerCase() === key) ?? null;
  }

  async importTeams(
    competitionId: string,
    rows: ImportTeamRow[],
    userId?: string,
  ): Promise<ImportResult> {
    await this.getCompetitionOrThrow(competitionId);
    const list = this.assertImportRows(rows);
    const result = this.emptyImportResult();
    const existing = await prisma.competitionTeam.findMany({
      where: { competitionId, deletedAt: null },
    });
    const seen = new Set(existing.map((t: any) => String(t.name).trim().toLowerCase()));
    for (let i = 0; i < list.length; i++) {
      const rowNo = i + 2; // spreadsheet row (header is row 1)
      const row = list[i] ?? {};
      const name = String(row.name ?? '').trim();
      if (!name) {
        result.skipped.push({ row: rowNo, reason: 'name is empty' });
        continue;
      }
      if (seen.has(name.toLowerCase())) {
        result.skipped.push({ row: rowNo, reason: `team "${name}" already exists` });
        continue;
      }
      try {
        const team = await prisma.competitionTeam.create({
          data: {
            competitionId,
            name,
            department: row.department ? String(row.department).trim() : null,
            captainName: row.captainName ? String(row.captainName).trim() : null,
            status: row.status ? String(row.status).trim() : 'active',
          },
        });
        seen.add(name.toLowerCase());
        result.created++;
        result.createdIds.push(team.id);
      } catch (e: any) {
        result.failed.push({ row: rowNo, reason: String(e?.message ?? e).slice(0, 160) });
      }
    }
    await this.audit(userId, 'CREATE', competitionId, {
      kind: 'import-teams',
      created: result.created,
      skipped: result.skipped.length,
      failed: result.failed.length,
    });
    return result;
  }

  async importParticipants(
    competitionId: string,
    rows: ImportParticipantRow[],
    userId?: string,
  ): Promise<ImportResult> {
    await this.getCompetitionOrThrow(competitionId);
    const list = this.assertImportRows(rows);
    const result = this.emptyImportResult();
    const teams = await prisma.competitionTeam.findMany({
      where: { competitionId, deletedAt: null },
    });
    for (let i = 0; i < list.length; i++) {
      const rowNo = i + 2;
      const row = list[i] ?? {};
      const name = String(row.name ?? '').trim();
      if (!name) {
        result.skipped.push({ row: rowNo, reason: 'name is empty' });
        continue;
      }
      try {
        let teamId: string | null = null;
        const teamName = row.teamName ? String(row.teamName).trim() : '';
        if (teamName) {
          let team = this.findTeamByName(teams, teamName);
          if (!team) {
            team = await prisma.competitionTeam.create({
              data: {
                competitionId,
                name: teamName,
                department: row.department ? String(row.department).trim() : null,
              },
            });
            teams.push(team);
            result.createdTeams++;
          }
          teamId = team.id;
        }
        const p = await prisma.competitionParticipant.create({
          data: {
            competitionId,
            name,
            department: row.department ? String(row.department).trim() : null,
            gender: row.gender ? String(row.gender).trim() : null,
            teamId,
            status: row.status ? String(row.status).trim() : 'registered',
          },
        });
        result.created++;
        result.createdIds.push(p.id);
      } catch (e: any) {
        result.failed.push({ row: rowNo, reason: String(e?.message ?? e).slice(0, 160) });
      }
    }
    await this.audit(userId, 'CREATE', competitionId, {
      kind: 'import-participants',
      created: result.created,
      createdTeams: result.createdTeams,
      skipped: result.skipped.length,
      failed: result.failed.length,
    });
    return result;
  }

  async importMatches(
    competitionId: string,
    rows: ImportMatchRow[],
    userId?: string,
  ): Promise<ImportResult> {
    const comp = await this.getCompetitionOrThrow(competitionId);
    const list = this.assertImportRows(rows);
    const result = this.emptyImportResult();
    const isTeam = comp.mode !== 'individual';
    const teams = isTeam
      ? await prisma.competitionTeam.findMany({ where: { competitionId, deletedAt: null } })
      : [];
    const participants = !isTeam
      ? await prisma.competitionParticipant.findMany({ where: { competitionId, deletedAt: null } })
      : [];
    const courts = await prisma.competitionCourt.findMany({
      where: { competitionId, deletedAt: null },
      orderBy: { sortOrder: 'asc' },
    });
    const findCourt = (courtName: string) =>
      courts.find(
        (c: any) => String(c.name).trim().toLowerCase() === courtName.trim().toLowerCase(),
      ) ?? null;

    let nextNumber =
      (await prisma.competitionMatch.count({ where: { competitionId, deletedAt: null } })) + 1;

    for (let i = 0; i < list.length; i++) {
      const rowNo = i + 2;
      const row = list[i] ?? {};
      const sideAName = String(row.sideA ?? '').trim();
      const sideBName = String(row.sideB ?? '').trim();
      if (!sideAName || !sideBName) {
        result.skipped.push({ row: rowNo, reason: 'sideA and sideB are required' });
        continue;
      }
      let scheduledAt: Date | null = null;
      if (row.scheduledAt) {
        const parsed = new Date(String(row.scheduledAt));
        if (Number.isNaN(parsed.getTime())) {
          result.skipped.push({ row: rowNo, reason: `invalid scheduledAt "${row.scheduledAt}"` });
          continue;
        }
        scheduledAt = parsed;
      }
      try {
        const data: any = {
          competitionId,
          round: Number(row.round) > 0 ? Math.floor(Number(row.round)) : 1,
          matchNumber:
            Number(row.matchNumber) > 0 ? Math.floor(Number(row.matchNumber)) : nextNumber,
          bracketLabel: row.bracketLabel ? String(row.bracketLabel).trim() : null,
          scheduledAt,
          sideALabel: sideAName,
          sideBLabel: sideBName,
          state: initialState(comp.sportType as SportType),
        };
        nextNumber = Math.max(nextNumber, data.matchNumber + 1);

        if (isTeam) {
          const resolveTeam = async (teamName: string) => {
            const found = this.findTeamByName(teams, teamName);
            if (found) return found;
            const created = await prisma.competitionTeam.create({
              data: { competitionId, name: teamName },
            });
            teams.push(created);
            result.createdTeams++;
            return created;
          };
          const teamA = await resolveTeam(sideAName);
          const teamB = await resolveTeam(sideBName);
          data.teamAId = teamA.id;
          data.teamBId = teamB.id;
        } else {
          const findParticipant = (n: string) =>
            participants.find(
              (p: any) => String(p.name).trim().toLowerCase() === n.toLowerCase(),
            ) ?? null;
          const pa = findParticipant(sideAName);
          const pb = findParticipant(sideBName);
          data.participantAId = pa?.id ?? null;
          data.participantBId = pb?.id ?? null;
        }

        if (row.courtName && String(row.courtName).trim()) {
          let court = findCourt(String(row.courtName));
          if (!court) {
            court = await prisma.competitionCourt.create({
              data: {
                competitionId,
                name: String(row.courtName).trim(),
                sortOrder: courts.length + 1,
              },
            });
            courts.push(court);
            result.createdCourts++;
          }
          data.courtId = court.id;
        }

        const match = await prisma.competitionMatch.create({ data });
        result.created++;
        result.createdIds.push(match.id);
      } catch (e: any) {
        result.failed.push({ row: rowNo, reason: String(e?.message ?? e).slice(0, 160) });
      }
    }
    await this.audit(userId, 'CREATE', competitionId, {
      kind: 'import-matches',
      created: result.created,
      createdTeams: result.createdTeams,
      createdCourts: result.createdCourts,
      skipped: result.skipped.length,
      failed: result.failed.length,
    });
    await this.broadcast('competition:match-updated', {
      competitionId,
      action: 'matches-imported',
      count: result.created,
    });
    return result;
  }

  // ─── Matches ────────────────────────────────────────────────
  private async resolveSideLabels(comp: any, data: CreateMatchRequest) {
    let labelA = data.sideALabel ?? null;
    let labelB = data.sideBLabel ?? null;
    if (!labelA && data.teamAId) {
      const t = await prisma.competitionTeam.findUnique({ where: { id: data.teamAId } });
      labelA = t?.name ?? null;
    }
    if (!labelA && data.participantAId) {
      const p = await prisma.competitionParticipant.findUnique({
        where: { id: data.participantAId },
      });
      labelA = p?.name ?? null;
    }
    if (!labelB && data.teamBId) {
      const t = await prisma.competitionTeam.findUnique({ where: { id: data.teamBId } });
      labelB = t?.name ?? null;
    }
    if (!labelB && data.participantBId) {
      const p = await prisma.competitionParticipant.findUnique({
        where: { id: data.participantBId },
      });
      labelB = p?.name ?? null;
    }
    return { labelA, labelB };
  }

  async createMatch(competitionId: string, data: CreateMatchRequest, userId?: string) {
    const comp = await this.getCompetitionOrThrow(competitionId);
    const { labelA, labelB } = await this.resolveSideLabels(comp, data);
    const matchNumber =
      data.matchNumber ??
      (await prisma.competitionMatch.count({ where: { competitionId, deletedAt: null } })) + 1;
    const match = await prisma.competitionMatch.create({
      data: {
        competitionId,
        courtId: data.courtId ?? null,
        round: data.round ?? 1,
        matchNumber,
        bracketLabel: data.bracketLabel ?? null,
        teamAId: data.teamAId ?? null,
        teamBId: data.teamBId ?? null,
        participantAId: data.participantAId ?? null,
        participantBId: data.participantBId ?? null,
        sideALabel: labelA,
        sideBLabel: labelB,
        scheduledAt: data.scheduledAt ? new Date(data.scheduledAt) : null,
        operatorId: data.operatorId ?? null,
        state: initialState(comp.sportType as SportType),
      },
      include: MATCH_INCLUDE,
    });
    await this.audit(userId, 'CREATE', match.id, { competitionId, kind: 'match' });
    return serializeMatch(match, this.rulesFor(comp), comp.sportType);
  }

  async listMatches(
    params: {
      competitionId?: string;
      status?: string;
      courtId?: string;
      round?: number;
      page?: number;
      limit?: number;
    } = {},
  ) {
    const page = params.page ?? 1;
    const limit = Math.min(params.limit ?? 100, 500);
    const where: any = { deletedAt: null };
    if (params.competitionId) where.competitionId = params.competitionId;
    if (params.status) where.status = params.status;
    if (params.courtId) where.courtId = params.courtId;
    if (params.round) where.round = params.round;
    const [data, total] = await Promise.all([
      prisma.competitionMatch.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: [{ round: 'asc' }, { matchNumber: 'asc' }],
        include: MATCH_INCLUDE,
      }),
      prisma.competitionMatch.count({ where }),
    ]);
    let rules: CompetitionRules | undefined;
    let sport: string | undefined;
    if (params.competitionId) {
      const comp = await prisma.competition.findUnique({ where: { id: params.competitionId } });
      if (comp) {
        rules = this.rulesFor(comp);
        sport = comp.sportType;
      }
    }
    return { data: data.map((m: any) => serializeMatch(m, rules, sport)), total, page, limit };
  }

  async getMatch(matchId: string) {
    const match = await prisma.competitionMatch.findUnique({
      where: { id: matchId },
      include: MATCH_INCLUDE,
    });
    if (!match || match.deletedAt) throw new NotFoundError('Match', matchId);
    const comp = await this.getCompetitionOrThrow(match.competitionId);
    const events = await prisma.matchScoreEvent.findMany({
      where: { matchId },
      orderBy: { createdAt: 'asc' },
    });
    return {
      ...serializeMatch(match, this.rulesFor(comp), comp.sportType),
      competition: {
        id: comp.id,
        name: comp.name,
        sportType: comp.sportType,
        format: comp.format,
        mode: comp.mode,
        logoUrl: comp.logoUrl,
        bannerUrl: comp.bannerUrl,
      },
      events: plain(events),
    };
  }

  async updateMatch(
    matchId: string,
    data: Partial<CreateMatchRequest> & { status?: string },
    userId?: string,
  ) {
    const match = await prisma.competitionMatch.findUnique({ where: { id: matchId } });
    if (!match || match.deletedAt) throw new NotFoundError('Match', matchId);
    assertEnum(data.status, MATCH_STATUSES, 'status');
    const patch: any = {};
    for (const f of [
      'round',
      'matchNumber',
      'bracketLabel',
      'courtId',
      'teamAId',
      'teamBId',
      'participantAId',
      'participantBId',
      'operatorId',
      'status',
    ] as const) {
      if ((data as any)[f] !== undefined) patch[f] = (data as any)[f];
    }
    if (data.scheduledAt !== undefined)
      patch.scheduledAt = data.scheduledAt ? new Date(data.scheduledAt) : null;
    if (data.sideALabel !== undefined) patch.sideALabel = data.sideALabel;
    if (data.sideBLabel !== undefined) patch.sideBLabel = data.sideBLabel;
    if (data.status === 'live' && !match.startedAt) patch.startedAt = new Date();
    if (data.status === 'finished' && !match.endedAt) patch.endedAt = new Date();
    const updated = await prisma.competitionMatch.update({
      where: { id: matchId },
      data: patch,
      include: MATCH_INCLUDE,
    });
    await this.audit(userId, 'UPDATE', matchId, { status: data.status });
    await this.broadcast('competition:match-updated', {
      matchId,
      status: updated.status,
      competitionId: updated.competitionId,
    });
    const comp = await this.getCompetitionOrThrow(updated.competitionId);
    return serializeMatch(updated, this.rulesFor(comp), comp.sportType);
  }

  /** Generate single-elimination or round-robin fixtures from teams/participants. */
  async generateFixtures(competitionId: string, format: string, userId?: string, force = false) {
    const comp = await this.getCompetitionOrThrow(competitionId);
    if (!['single_elimination', 'round_robin'].includes(format)) {
      throw new ValidationError('generate-fixtures supports single_elimination or round_robin');
    }
    const existing = await prisma.competitionMatch.count({
      where: { competitionId, deletedAt: null },
    });
    if (existing > 0 && !force) {
      throw new ConflictError(
        'Matches already exist for this competition. Pass force=true to regenerate.',
      );
    }

    const isTeam = comp.mode !== 'individual';
    const sourceRows = isTeam
      ? await prisma.competitionTeam.findMany({
          where: { competitionId, deletedAt: null, status: 'active' },
          orderBy: { createdAt: 'asc' },
        })
      : await prisma.competitionParticipant.findMany({
          where: { competitionId, deletedAt: null },
          orderBy: { createdAt: 'asc' },
        });
    if (sourceRows.length < 2) {
      throw new ValidationError(
        `At least 2 ${isTeam ? 'teams' : 'participants'} are required to generate fixtures`,
      );
    }
    const ids: string[] = sourceRows.map((r: any) => r.id);
    const labelOf = new Map(sourceRows.map((r: any) => [r.id, r.name]));
    const fixtures =
      format === 'single_elimination' ? generateSingleElimination(ids) : generateRoundRobin(ids);

    const created: any[] = await prisma.$transaction(async (tx: any) => {
      if (force) {
        await tx.competitionMatch.updateMany({
          where: { competitionId, deletedAt: null },
          data: { deletedAt: new Date() },
        });
      }
      const byNumber = new Map<number, any>();
      const ordered = [...fixtures].sort((a, b) => a.matchNumber - b.matchNumber);
      for (const f of ordered) {
        const base: any = {
          competitionId,
          round: f.round,
          matchNumber: f.matchNumber,
          bracketLabel: bracketLabelFor(format, f, fixtures),
          sideALabel: f.sideAId ? (labelOf.get(f.sideAId) ?? null) : null,
          sideBLabel: f.sideBId ? (labelOf.get(f.sideBId) ?? null) : null,
          state: initialState(comp.sportType as SportType),
        };
        if (isTeam) {
          base.teamAId = f.sideAId;
          base.teamBId = f.sideBId;
        } else {
          base.participantAId = f.sideAId;
          base.participantBId = f.sideBId;
        }
        if (f.isBye) {
          const presentSide: 'A' | 'B' = f.sideAId ? 'A' : 'B';
          base.status = 'finished';
          base.winnerSide = presentSide;
          base.endedAt = new Date();
        }
        const row = await tx.competitionMatch.create({ data: base });
        byNumber.set(f.matchNumber, row);
      }
      // Wire next-match links + auto-advance byes
      for (const f of fixtures) {
        const row = byNumber.get(f.matchNumber);
        if (!row || !f.nextMatchNumber) continue;
        const next = byNumber.get(f.nextMatchNumber);
        await tx.competitionMatch.update({
          where: { id: row.id },
          data: { nextMatchId: next.id, nextSlot: f.nextSlot },
        });
        if (f.isBye && next) {
          const winnerId = f.sideAId ?? f.sideBId;
          const slotField = f.nextSlot === 'A' ? 'sideALabel' : 'sideBLabel';
          const idField = isTeam
            ? f.nextSlot === 'A'
              ? 'teamAId'
              : 'teamBId'
            : f.nextSlot === 'A'
              ? 'participantAId'
              : 'participantBId';
          await tx.competitionMatch.update({
            where: { id: next.id },
            data: { [idField]: winnerId, [slotField]: labelOf.get(winnerId!) ?? null },
          });
        }
      }
      return [...byNumber.values()];
    });

    await this.audit(userId, 'CREATE', competitionId, {
      kind: 'fixtures',
      format,
      count: created.length,
    });
    await this.broadcast('competition:match-updated', {
      competitionId,
      action: 'fixtures-generated',
      count: created.length,
    });
    return { generated: created.length, format, matches: plain(created) };
  }

  // ─── Scoring (event-sourced) ────────────────────────────────
  private validateScoreType(sport: string, type: string) {
    if (sport === 'futsal') {
      if (!FUTSAL_TYPES.includes(type))
        throw new ValidationError(`Event type '${type}' is not valid for futsal`);
    } else if (sport === 'table_tennis' || sport === 'badminton') {
      if (!RALLY_TYPES.includes(type))
        throw new ValidationError(`Event type '${type}' is not valid for ${sport}`);
    } else if (!type || type.length > 30) {
      throw new ValidationError('Custom event type must be 1–30 characters');
    }
  }

  private async applyScoreEvent(
    matchId: string,
    ev: ScoreEventInput & { idempotencyKey?: string; correction?: any },
    userId?: string,
  ): Promise<{ match: any; state: MatchState; duplicate: boolean; comp: any }> {
    return prisma.$transaction(async (tx: any) => {
      const match = await tx.competitionMatch.findUnique({
        where: { id: matchId },
        include: MATCH_INCLUDE,
      });
      if (!match || match.deletedAt) throw new NotFoundError('Match', matchId);
      const comp = await tx.competition.findUnique({ where: { id: match.competitionId } });
      if (!comp || comp.deletedAt) throw new NotFoundError('Competition', match.competitionId);
      if (match.status === 'finished' || match.status === 'cancelled') {
        throw new ValidationError(`Match is ${match.status} and cannot be scored`);
      }

      if (ev.idempotencyKey) {
        const existing = await tx.matchScoreEvent.findUnique({
          where: { idempotencyKey: ev.idempotencyKey },
        });
        if (existing) {
          const state = (match.state as MatchState) ?? initialState(comp.sportType as SportType);
          return { match, state, duplicate: true, comp };
        }
      }

      await tx.matchScoreEvent.create({
        data: {
          matchId,
          side: ev.side ?? null,
          type: ev.type,
          points: ev.points ?? 1,
          period: ev.period ?? match.period ?? 1,
          correction: ev.correction ?? null,
          idempotencyKey: ev.idempotencyKey ?? null,
          createdBy: userId ?? null,
        },
      });

      const events = await tx.matchScoreEvent.findMany({
        where: { matchId, undoneAt: null },
        orderBy: { createdAt: 'asc' },
      });
      const rules = this.rulesFor(comp);
      const state = replayEvents(
        comp.sportType as SportType,
        rules,
        events.map((e: any) => ({
          type: e.type,
          side: e.side,
          points: e.points,
          period: e.period,
          correction: e.correction ?? undefined,
        })),
      );

      const wasFinished = match.status === 'finished';
      const data: any = {
        state,
        scoreA: state.scoreA,
        scoreB: state.scoreB,
        setsA: state.setsA,
        setsB: state.setsB,
        totalA: state.totalA,
        totalB: state.totalB,
        period: state.period,
        winnerSide: state.winner,
        status: state.finished
          ? 'finished'
          : match.status === 'scheduled' || match.status === 'ready'
            ? 'live'
            : match.status,
        startedAt: match.startedAt ?? new Date(),
      };
      if (state.finished) {
        data.endedAt = match.endedAt ?? new Date();
        data.timerStatus = 'idle';
        data.periodEndsAt = null;
      }
      const updated = await tx.competitionMatch.update({
        where: { id: matchId },
        data,
        include: MATCH_INCLUDE,
      });

      if (state.finished && state.winner && !wasFinished) {
        await this.advanceWinner(tx, updated, state.winner);
      }
      return { match: updated, state, duplicate: false, comp };
    });
  }

  private winnerEntity(match: any, winnerSide: 'A' | 'B') {
    if (winnerSide === 'A') {
      return {
        isTeam: !!(match.teamAId ?? match.teamBId),
        id: match.teamAId ?? match.participantAId ?? null,
        label: sideLabel(match, 'A'),
      };
    }
    return {
      isTeam: !!(match.teamAId ?? match.teamBId),
      id: match.teamBId ?? match.participantBId ?? null,
      label: sideLabel(match, 'B'),
    };
  }

  private async advanceWinner(tx: any, match: any, winnerSide: 'A' | 'B') {
    if (!match.nextMatchId || !match.nextSlot) return;
    const next = await tx.competitionMatch.findUnique({ where: { id: match.nextMatchId } });
    if (!next || next.deletedAt || next.status === 'finished' || next.status === 'cancelled')
      return;
    const w = this.winnerEntity(match, winnerSide);
    const data: any = {};
    if (match.nextSlot === 'A') {
      data.sideALabel = w.label;
      if (w.id) data[w.isTeam ? 'teamAId' : 'participantAId'] = w.id;
    } else {
      data.sideBLabel = w.label;
      if (w.id) data[w.isTeam ? 'teamBId' : 'participantBId'] = w.id;
    }
    await tx.competitionMatch.update({ where: { id: match.nextMatchId }, data });
  }

  private async clearAdvancedSlot(
    tx: any,
    match: any,
    winnerRef: { id: string | null; label: string },
  ) {
    if (!match.nextMatchId || !match.nextSlot) return;
    const next = await tx.competitionMatch.findUnique({ where: { id: match.nextMatchId } });
    if (
      !next ||
      next.deletedAt ||
      next.status === 'finished' ||
      next.status === 'live' ||
      next.status === 'paused'
    )
      return;
    const data: any = {};
    if (match.nextSlot === 'A') {
      if (!winnerRef.id || next.teamAId === winnerRef.id || next.participantAId === winnerRef.id) {
        data.teamAId = null;
        data.participantAId = null;
        data.sideALabel = null;
      }
    } else if (
      !winnerRef.id ||
      next.teamBId === winnerRef.id ||
      next.participantBId === winnerRef.id
    ) {
      data.teamBId = null;
      data.participantBId = null;
      data.sideBLabel = null;
    }
    if (Object.keys(data).length) {
      await tx.competitionMatch.update({ where: { id: match.nextMatchId }, data });
    }
  }

  async recordScore(matchId: string, input: RecordScoreRequest, userId?: string) {
    const matchPeek = await prisma.competitionMatch.findUnique({ where: { id: matchId } });
    if (!matchPeek || matchPeek.deletedAt) throw new NotFoundError('Match', matchId);
    const comp = await this.getCompetitionOrThrow(matchPeek.competitionId);
    if (!input.type || input.type === 'correction') {
      throw new ValidationError(
        'Score event type is required (corrections use the correct endpoint)',
      );
    }
    this.validateScoreType(comp.sportType, input.type);
    const needsSide = !['period_end', 'finish'].includes(input.type);
    if (needsSide && input.side !== 'A' && input.side !== 'B') {
      throw new ValidationError('side must be A or B for this event');
    }
    const result = await this.applyScoreEvent(
      matchId,
      {
        type: input.type,
        side: input.side ?? null,
        points: input.points,
        period: input.period,
        winnerSide: input.winnerSide ?? null,
        idempotencyKey: input.idempotencyKey,
      },
      userId,
    );
    const rules = this.rulesFor(result.comp);
    const serialized = serializeMatch(result.match, rules, result.comp.sportType);
    if (!result.duplicate) {
      await this.audit(userId, 'UPDATE', matchId, {
        kind: 'score',
        type: input.type,
        side: input.side,
      });
      await this.broadcast('competition:score-updated', {
        competitionId: result.comp.id,
        matchId,
        state: serialized.state,
        scoreA: serialized.scoreA,
        scoreB: serialized.scoreB,
        setsA: serialized.setsA,
        setsB: serialized.setsB,
        status: serialized.status,
        winnerSide: serialized.winnerSide,
        serverNow: new Date().toISOString(),
      });
    }
    return serialized;
  }

  async undoLastScore(matchId: string, userId?: string) {
    const result = await prisma.$transaction(async (tx: any) => {
      const match = await tx.competitionMatch.findUnique({
        where: { id: matchId },
        include: MATCH_INCLUDE,
      });
      if (!match || match.deletedAt) throw new NotFoundError('Match', matchId);
      const comp = await tx.competition.findUnique({ where: { id: match.competitionId } });
      const events = await tx.matchScoreEvent.findMany({
        where: { matchId, undoneAt: null },
        orderBy: { createdAt: 'desc' },
        take: 1,
      });
      if (!events.length) throw new ValidationError('No active score event to undo');
      const last = events[0];
      const winnerRefBefore = match.winnerSide
        ? this.winnerEntity(match, match.winnerSide as 'A' | 'B')
        : { id: null, label: '' };
      await tx.matchScoreEvent.update({
        where: { id: last.id },
        data: { undoneAt: new Date(), undoneBy: userId ?? null },
      });
      const remaining = await tx.matchScoreEvent.findMany({
        where: { matchId, undoneAt: null },
        orderBy: { createdAt: 'asc' },
      });
      const rules = this.rulesFor(comp);
      const state = replayEvents(
        comp.sportType as SportType,
        rules,
        remaining.map((e: any) => ({
          type: e.type,
          side: e.side,
          points: e.points,
          period: e.period,
          correction: e.correction ?? undefined,
        })),
      );
      const wasFinished = match.status === 'finished';
      const updated = await tx.competitionMatch.update({
        where: { id: matchId },
        data: {
          state,
          scoreA: state.scoreA,
          scoreB: state.scoreB,
          setsA: state.setsA,
          setsB: state.setsB,
          totalA: state.totalA,
          totalB: state.totalB,
          period: state.period,
          winnerSide: state.winner,
          status: state.finished ? 'finished' : wasFinished ? 'live' : match.status,
          endedAt: state.finished ? match.endedAt : null,
        },
        include: MATCH_INCLUDE,
      });
      if (wasFinished && !state.finished) {
        await this.clearAdvancedSlot(tx, match, winnerRefBefore);
      }
      return { match: updated, state, comp, undoneEventId: last.id };
    });
    const serialized = serializeMatch(
      result.match,
      this.rulesFor(result.comp),
      result.comp.sportType,
    );
    await this.audit(userId, 'UPDATE', matchId, {
      kind: 'undo-score',
      undoneEventId: result.undoneEventId,
    });
    await this.broadcast('competition:score-updated', {
      competitionId: result.comp.id,
      matchId,
      state: serialized.state,
      scoreA: serialized.scoreA,
      scoreB: serialized.scoreB,
      setsA: serialized.setsA,
      setsB: serialized.setsB,
      status: serialized.status,
      winnerSide: serialized.winnerSide,
      serverNow: new Date().toISOString(),
    });
    return serialized;
  }

  /** Admin score correction — appended as a correction event, never an overwrite of history. */
  async correctScore(
    matchId: string,
    correction: NonNullable<RecordScoreRequest['correction']>,
    userId?: string,
  ) {
    if (correction.scoreA === undefined && correction.scoreB === undefined) {
      throw new ValidationError('Provide scoreA and/or scoreB to correct');
    }
    const result = await this.applyScoreEvent(matchId, { type: 'correction', correction }, userId);
    const serialized = serializeMatch(
      result.match,
      this.rulesFor(result.comp),
      result.comp.sportType,
    );
    await this.audit(userId, 'UPDATE', matchId, { kind: 'correct-score', correction });
    await this.broadcast('competition:score-updated', {
      competitionId: result.comp.id,
      matchId,
      state: serialized.state,
      status: serialized.status,
      serverNow: new Date().toISOString(),
    });
    return serialized;
  }

  async finishMatch(matchId: string, winnerSide: 'A' | 'B' | null | undefined, userId?: string) {
    const result = await this.applyScoreEvent(
      matchId,
      { type: 'finish', winnerSide: winnerSide ?? null },
      userId,
    );
    if (!result.state.finished) {
      throw new ValidationError(
        'Match cannot be finished tied under the current rules (decide a winner or allow draws)',
      );
    }
    const serialized = serializeMatch(
      result.match,
      this.rulesFor(result.comp),
      result.comp.sportType,
    );
    await this.audit(userId, 'UPDATE', matchId, {
      kind: 'finish',
      winnerSide: result.state.winner,
    });
    await this.broadcast('competition:score-updated', {
      competitionId: result.comp.id,
      matchId,
      state: serialized.state,
      status: serialized.status,
      winnerSide: serialized.winnerSide,
      serverNow: new Date().toISOString(),
    });
    return serialized;
  }

  // ─── Timer (server-authoritative) ───────────────────────────
  private defaultPeriodMs(comp: any, state: MatchState | null): number {
    const rules = this.rulesFor(comp);
    if (comp.sportType === 'futsal') {
      const f = rules.futsal ?? {};
      if (state?.extraTime && f.extraTimeMin) return f.extraTimeMin * 60_000;
      return (f.halfDurationMin ?? 20) * 60_000;
    }
    return 0; // rally sports: open-ended clock unless operator sets one
  }

  async timerControl(matchId: string, input: TimerRequest, userId?: string) {
    const match = await prisma.competitionMatch.findUnique({
      where: { id: matchId },
      include: MATCH_INCLUDE,
    });
    if (!match || match.deletedAt) throw new NotFoundError('Match', matchId);
    if (match.status === 'finished' || match.status === 'cancelled') {
      throw new ValidationError(`Match is ${match.status}; timer cannot change`);
    }
    const comp = await this.getCompetitionOrThrow(match.competitionId);
    const state: MatchState | null = plain(match.state);
    const now = Date.now();
    const patch: any = {};

    switch (input.action) {
      case 'start': {
        const duration = input.durationMs ?? this.defaultPeriodMs(comp, state);
        patch.timerStatus = 'running';
        patch.periodEndsAt = duration > 0 ? new Date(periodEndIso(now, duration)) : null;
        patch.remainingMs = duration > 0 ? duration : null;
        patch.status = 'live';
        patch.startedAt = match.startedAt ?? new Date();
        break;
      }
      case 'pause': {
        patch.remainingMs = clockRemainingMs({
          timerStatus: match.timerStatus,
          periodEndsAt: match.periodEndsAt,
          remainingMs: match.remainingMs,
          nowMs: now,
        });
        patch.periodEndsAt = null;
        patch.timerStatus = 'paused';
        patch.status = 'paused';
        break;
      }
      case 'resume': {
        const remaining =
          match.remainingMs ?? input.durationMs ?? this.defaultPeriodMs(comp, state);
        patch.timerStatus = 'running';
        patch.periodEndsAt = remaining > 0 ? new Date(periodEndIso(now, remaining)) : null;
        patch.status = 'live';
        break;
      }
      case 'reset': {
        const duration = input.durationMs ?? this.defaultPeriodMs(comp, state);
        patch.timerStatus = 'idle';
        patch.periodEndsAt = null;
        patch.remainingMs = duration > 0 ? duration : null;
        break;
      }
      case 'end_period': {
        if (comp.sportType !== 'futsal') {
          throw new ValidationError(
            'end_period is only valid for futsal (TT/Badminton advance by games)',
          );
        }
        // Append period_end through the normal event-sourced path first
        const result = await this.applyScoreEvent(matchId, { type: 'period_end' }, userId);
        const newState = result.state;
        const breakMs = ((this.rulesFor(comp).futsal?.breakDurationMin ?? 5) * 60_000) as number;
        const updated = await prisma.competitionMatch.update({
          where: { id: matchId },
          data: {
            timerStatus: newState.finished ? 'idle' : 'paused',
            periodEndsAt: null,
            remainingMs: newState.finished ? null : breakMs,
            status: newState.finished ? 'finished' : 'paused',
          },
          include: MATCH_INCLUDE,
        });
        await this.audit(userId, 'UPDATE', matchId, { kind: 'timer', action: 'end_period' });
        await this.broadcast('competition:timer-updated', {
          competitionId: comp.id,
          matchId,
          timerStatus: updated.timerStatus,
          periodEndsAt: iso(updated.periodEndsAt),
          remainingMs: updated.remainingMs,
          period: updated.period,
          serverNow: new Date(now).toISOString(),
        });
        return serializeMatch(updated, this.rulesFor(comp), comp.sportType);
      }
      default:
        throw new ValidationError(`Unknown timer action: ${(input as any).action}`);
    }

    const updated = await prisma.competitionMatch.update({
      where: { id: matchId },
      data: patch,
      include: MATCH_INCLUDE,
    });
    await this.audit(userId, 'UPDATE', matchId, { kind: 'timer', action: input.action });
    await this.broadcast('competition:timer-updated', {
      competitionId: comp.id,
      matchId,
      timerStatus: updated.timerStatus,
      periodEndsAt: iso(updated.periodEndsAt),
      remainingMs: updated.remainingMs,
      status: updated.status,
      serverNow: new Date(now).toISOString(),
    });
    return serializeMatch(updated, this.rulesFor(comp), comp.sportType);
  }

  // ─── Judge scores ───────────────────────────────────────────
  async createJudgeScore(
    competitionId: string,
    data: CreateJudgeScoreRequest,
    userId?: string,
    judgeName?: string,
  ) {
    await this.getCompetitionOrThrow(competitionId);
    if (!data.criteria?.trim()) throw new ValidationError('criteria is required');
    if (typeof data.score !== 'number' || Number.isNaN(data.score))
      throw new ValidationError('score must be a number');
    const row = await prisma.judgeScore.create({
      data: {
        competitionId,
        matchId: data.matchId ?? null,
        participantId: data.participantId ?? null,
        teamId: data.teamId ?? null,
        judgeId: userId ?? null,
        judgeName: judgeName ?? null,
        criteria: data.criteria.trim(),
        score: data.score,
        notes: data.notes ?? null,
      },
    });
    await this.audit(userId, 'CREATE', row.id, { competitionId, kind: 'judge-score' });
    return plain(row);
  }

  async listJudgeScores(competitionId: string) {
    await this.getCompetitionOrThrow(competitionId);
    const rows = await prisma.judgeScore.findMany({
      where: { competitionId, deletedAt: null },
      orderBy: { createdAt: 'desc' },
    });
    return plain(rows);
  }

  // ─── Leaderboard / bracket / report ─────────────────────────
  async leaderboard(competitionId: string) {
    const comp = await this.getCompetitionOrThrow(competitionId);
    const rules = this.rulesFor(comp);
    const entities =
      comp.mode === 'individual'
        ? await prisma.competitionParticipant.findMany({
            where: { competitionId, deletedAt: null },
            orderBy: { createdAt: 'asc' },
          })
        : await prisma.competitionTeam.findMany({
            where: { competitionId, deletedAt: null },
            orderBy: { createdAt: 'asc' },
          });
    const labelById = new Map<string, string>();
    const deptById = new Map<string, string | null>();
    for (const e of entities) {
      labelById.set(e.id, e.name);
      deptById.set(e.id, e.department ?? null);
    }
    const finished = await prisma.competitionMatch.findMany({
      where: { competitionId, deletedAt: null, status: 'finished' },
    });
    const rows = buildLeaderboard(
      entities.map((e: any) => ({ id: e.id, label: e.name, department: e.department ?? null })),
      finished.map((m: any) => ({
        aId: m.teamAId ?? m.participantAId,
        bId: m.teamBId ?? m.participantBId,
        winnerSide: (m.winnerSide as 'A' | 'B' | null) ?? null,
        setsA: m.setsA,
        setsB: m.setsB,
        totalA: m.totalA,
        totalB: m.totalB,
      })),
      { leaguePoints: rules.leaguePoints, criteria: rules.rankingCriteria },
    );
    void labelById;
    void deptById;
    return rows;
  }

  async bracket(competitionId: string) {
    const comp = await this.getCompetitionOrThrow(competitionId);
    const matches = await prisma.competitionMatch.findMany({
      where: { competitionId, deletedAt: null },
      orderBy: [{ round: 'asc' }, { matchNumber: 'asc' }],
      include: MATCH_INCLUDE,
    });
    const rounds = new Map<number, any[]>();
    for (const m of matches) {
      const list = rounds.get(m.round) ?? [];
      list.push(serializeMatch(m, this.rulesFor(comp), comp.sportType));
      rounds.set(m.round, list);
    }
    return {
      competitionId,
      format: comp.format,
      rounds: [...rounds.entries()].map(([round, ms]) => ({ round, matches: ms })),
    };
  }

  async report(competitionId: string) {
    const comp = await this.getCompetitionOrThrow(competitionId);
    const [leaderboard, matches, judgeScores] = await Promise.all([
      this.leaderboard(competitionId),
      this.listMatches({ competitionId, limit: 500 }),
      this.listJudgeScores(competitionId),
    ]);
    return {
      competition: {
        id: comp.id,
        name: comp.name,
        sportType: comp.sportType,
        format: comp.format,
        mode: comp.mode,
        status: comp.status,
        venue: comp.venue,
        competitionDate: iso(comp.competitionDate),
      },
      generatedAt: new Date().toISOString(),
      leaderboard,
      matches: matches.data,
      judgeScores,
    };
  }

  // ─── Scoreboard displays ────────────────────────────────────
  async listDisplays(competitionId: string) {
    await this.getCompetitionOrThrow(competitionId);
    const rows = await prisma.scoreboardDisplay.findMany({
      where: { competitionId, deletedAt: null },
      orderBy: { createdAt: 'desc' },
    });
    return plain(rows);
  }

  async createDisplay(competitionId: string, data: CreateDisplayRequest, userId?: string) {
    await this.getCompetitionOrThrow(competitionId);
    if (!data.name?.trim()) throw new ValidationError('Display name is required');
    assertEnum(data.mode, ['auto', 'single', 'multi', 'leaderboard', 'schedule'], 'mode');
    const display = await prisma.scoreboardDisplay.create({
      data: {
        competitionId,
        token: randomUUID().replace(/-/g, ''),
        name: data.name.trim(),
        mode: data.mode ?? 'auto',
        matchId: data.matchId ?? null,
        isActive: data.isActive ?? true,
        settings: data.settings ?? null,
      },
    });
    await this.audit(userId, 'CREATE', display.id, { competitionId, kind: 'display' });
    return plain(display);
  }

  async updateDisplay(
    competitionId: string,
    displayId: string,
    data: Partial<CreateDisplayRequest> & { regenerateToken?: boolean },
    userId?: string,
  ) {
    const display = await prisma.scoreboardDisplay.findUnique({ where: { id: displayId } });
    if (!display || display.competitionId !== competitionId || display.deletedAt) {
      throw new NotFoundError('Display', displayId);
    }
    assertEnum(data.mode, ['auto', 'single', 'multi', 'leaderboard', 'schedule'], 'mode');
    const patch: any = {};
    if (data.name !== undefined) patch.name = data.name;
    if (data.mode !== undefined) patch.mode = data.mode;
    if (data.matchId !== undefined) patch.matchId = data.matchId;
    if (data.isActive !== undefined) patch.isActive = data.isActive;
    if (data.settings !== undefined) patch.settings = data.settings;
    if (data.regenerateToken) patch.token = randomUUID().replace(/-/g, '');
    const updated = await prisma.scoreboardDisplay.update({
      where: { id: displayId },
      data: patch,
    });
    await this.audit(userId, 'UPDATE', displayId, { competitionId });
    return plain(updated);
  }

  async deleteDisplay(competitionId: string, displayId: string, userId?: string) {
    const display = await prisma.scoreboardDisplay.findUnique({ where: { id: displayId } });
    if (!display || display.competitionId !== competitionId || display.deletedAt) {
      throw new NotFoundError('Display', displayId);
    }
    await prisma.scoreboardDisplay.update({
      where: { id: displayId },
      data: { deletedAt: new Date() },
    });
    await this.audit(userId, 'DELETE', displayId, { competitionId });
  }

  // ─── Public scoreboard (token only, whitelisted fields) ─────
  async publicScoreboard(token: string) {
    const display = await prisma.scoreboardDisplay.findUnique({ where: { token } });
    if (!display || display.deletedAt || !display.isActive) {
      throw new NotFoundError('Scoreboard', 'display');
    }
    const comp = await prisma.competition.findUnique({ where: { id: display.competitionId } });
    if (!comp || comp.deletedAt) throw new NotFoundError('Competition', display.competitionId);
    const rules = this.rulesFor(comp);

    const allMatches = await prisma.competitionMatch.findMany({
      where: { competitionId: comp.id, deletedAt: null },
      orderBy: [{ scheduledAt: 'asc' }, { round: 'asc' }, { matchNumber: 'asc' }],
      include: MATCH_INCLUDE,
    });
    const publicMatch = (m: any) => {
      const s = serializeMatch(m, rules, comp.sportType);
      const state: MatchState | null = s.state;
      return {
        id: m.id,
        round: m.round,
        matchNumber: m.matchNumber,
        bracketLabel: m.bracketLabel,
        sideALabel: s.sideALabel,
        sideBLabel: s.sideBLabel,
        courtName: s.courtName,
        status: m.status,
        scheduledAt: iso(m.scheduledAt),
        scoreA: m.scoreA,
        scoreB: m.scoreB,
        setsA: m.setsA,
        setsB: m.setsB,
        totalA: m.totalA,
        totalB: m.totalB,
        winnerSide: m.winnerSide,
        period: m.period,
        server: state?.server ?? null,
        changeEnds: state?.changeEnds ?? false,
        foulsA: state?.foulsA ?? 0,
        foulsB: state?.foulsB ?? 0,
        foulOutA: state?.foulOutA ?? false,
        foulOutB: state?.foulOutB ?? false,
        penA: state?.penA ?? 0,
        penB: state?.penB ?? 0,
        awaitingShootout: state?.awaitingShootout ?? false,
        finished: state?.finished ?? false,
        history: state?.history ?? [],
        clock: s.clock,
      };
    };

    const live = allMatches.filter((m: any) => m.status === 'live' || m.status === 'paused');
    const upcoming = allMatches.filter(
      (m: any) => m.status === 'scheduled' || m.status === 'ready',
    );
    const recentFinished = [...allMatches]
      .reverse()
      .filter((m: any) => m.status === 'finished')
      .slice(0, 3);

    let matches: any[] = [];
    let leaderboard: any[] | null = null;
    let schedule: any[] | null = null;

    if (display.mode === 'single') {
      const single =
        allMatches.find((m: any) => m.id === display.matchId) ??
        live[0] ??
        recentFinished[0] ??
        upcoming[0];
      matches = single ? [publicMatch(single)] : [];
    } else if (display.mode === 'leaderboard') {
      leaderboard = await this.leaderboard(comp.id);
    } else if (display.mode === 'schedule') {
      schedule = [...live, ...upcoming].slice(0, 12).map(publicMatch);
    } else if (display.mode === 'multi') {
      matches = [...live, ...recentFinished, ...upcoming].slice(0, 8).map(publicMatch);
    } else {
      // auto: hero = live (or next) match, plus leaderboard + schedule for rotation
      const hero = live[0] ?? upcoming[0] ?? recentFinished[0];
      matches = hero ? [publicMatch(hero)] : [];
      leaderboard = (await this.leaderboard(comp.id)).slice(0, 8);
      schedule = upcoming.slice(0, 6).map(publicMatch);
    }

    return {
      display: { name: display.name, mode: display.mode },
      competition: {
        id: comp.id,
        name: comp.name,
        sportType: comp.sportType,
        format: comp.format,
        venue: comp.venue,
        competitionDate: iso(comp.competitionDate),
        logoUrl: comp.logoUrl,
        bannerUrl: comp.bannerUrl,
        status: comp.status,
      },
      matches,
      leaderboard,
      schedule,
      serverNow: new Date().toISOString(),
    };
  }
}

function bracketLabelFor(
  format: string,
  fixture: { round: number },
  all: { round: number }[],
): string | null {
  if (format !== 'single_elimination') return null;
  const maxRound = Math.max(...all.map((f) => f.round));
  const fromEnd = maxRound - fixture.round;
  if (fromEnd === 0) return 'Final';
  if (fromEnd === 1) return 'Semifinal';
  if (fromEnd === 2) return 'Quarterfinal';
  return `Round ${fixture.round}`;
}
