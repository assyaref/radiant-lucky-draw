import { Request, Response } from 'express';
import { CompetitionService } from '../services/CompetitionService';
import { sendSuccess, sendPaginated } from '../utils';

const userId = (req: Request) => (req as any).user?.userId as string | undefined;
const userName = (req: Request) => (req as any).user?.username as string | undefined;
const page = (req: Request) => parseInt(req.query.page as string) || 1;
const limit = (req: Request) => parseInt(req.query.limit as string) || 50;
const q = (req: Request, key: string) => (req.query[key] as string) || undefined;

export class CompetitionController {
  constructor(private service: CompetitionService) {}

  // ─── Dashboard ──────────────────────────────────────────────
  dashboard = async (req: Request, res: Response) => {
    sendSuccess(res, await this.service.dashboardSummary());
  };

  // ─── Competitions ───────────────────────────────────────────
  listCompetitions = async (req: Request, res: Response) => {
    const r = await this.service.listCompetitions({
      sportType: q(req, 'sportType'),
      status: q(req, 'status'),
      page: page(req),
      limit: limit(req),
    });
    sendPaginated(res, r.data, r.page, r.limit, r.total);
  };

  getCompetition = async (req: Request, res: Response) => {
    sendSuccess(res, await this.service.getCompetition(req.params.id));
  };

  createCompetition = async (req: Request, res: Response) => {
    sendSuccess(res, await this.service.createCompetition(req.body, userId(req)), undefined, 201);
  };

  updateCompetition = async (req: Request, res: Response) => {
    sendSuccess(res, await this.service.updateCompetition(req.params.id, req.body, userId(req)));
  };

  deleteCompetition = async (req: Request, res: Response) => {
    await this.service.deleteCompetition(req.params.id, userId(req));
    sendSuccess(res, null);
  };

  // ─── Courts ─────────────────────────────────────────────────
  listCourts = async (req: Request, res: Response) => {
    sendSuccess(res, await this.service.listCourts(req.params.id));
  };

  createCourt = async (req: Request, res: Response) => {
    sendSuccess(
      res,
      await this.service.createCourt(req.params.id, req.body, userId(req)),
      undefined,
      201,
    );
  };

  deleteCourt = async (req: Request, res: Response) => {
    await this.service.deleteCourt(req.params.id, req.params.courtId, userId(req));
    sendSuccess(res, null);
  };

  // ─── Teams ──────────────────────────────────────────────────
  listTeams = async (req: Request, res: Response) => {
    sendSuccess(res, await this.service.listTeams(req.params.id));
  };

  createTeam = async (req: Request, res: Response) => {
    sendSuccess(
      res,
      await this.service.createTeam(req.params.id, req.body, userId(req)),
      undefined,
      201,
    );
  };

  updateTeam = async (req: Request, res: Response) => {
    sendSuccess(
      res,
      await this.service.updateTeam(req.params.id, req.params.teamId, req.body, userId(req)),
    );
  };

  deleteTeam = async (req: Request, res: Response) => {
    await this.service.deleteTeam(req.params.id, req.params.teamId, userId(req));
    sendSuccess(res, null);
  };

  // ─── Participants ───────────────────────────────────────────
  listParticipants = async (req: Request, res: Response) => {
    sendSuccess(res, await this.service.listParticipants(req.params.id));
  };

  createParticipant = async (req: Request, res: Response) => {
    sendSuccess(
      res,
      await this.service.createParticipant(req.params.id, req.body, userId(req)),
      undefined,
      201,
    );
  };

  updateParticipant = async (req: Request, res: Response) => {
    sendSuccess(
      res,
      await this.service.updateParticipant(
        req.params.id,
        req.params.participantId,
        req.body,
        userId(req),
      ),
    );
  };

  deleteParticipant = async (req: Request, res: Response) => {
    await this.service.deleteParticipant(req.params.id, req.params.participantId, userId(req));
    sendSuccess(res, null);
  };

  // ─── Bulk import (rows parsed client-side from Excel/CSV) ────
  importTeams = async (req: Request, res: Response) => {
    sendSuccess(
      res,
      await this.service.importTeams(req.params.id, req.body?.rows ?? [], userId(req)),
      undefined,
      201,
    );
  };

  importParticipants = async (req: Request, res: Response) => {
    sendSuccess(
      res,
      await this.service.importParticipants(req.params.id, req.body?.rows ?? [], userId(req)),
      undefined,
      201,
    );
  };

  importMatches = async (req: Request, res: Response) => {
    sendSuccess(
      res,
      await this.service.importMatches(req.params.id, req.body?.rows ?? [], userId(req)),
      undefined,
      201,
    );
  };

  // ─── Matches & fixtures ─────────────────────────────────────
  listMatches = async (req: Request, res: Response) => {
    const r = await this.service.listMatches({
      competitionId: q(req, 'competitionId') ?? req.params.id,
      status: q(req, 'status'),
      courtId: q(req, 'courtId'),
      round: req.query.round ? parseInt(req.query.round as string) : undefined,
      page: page(req),
      limit: parseInt(req.query.limit as string) || 100,
    });
    sendPaginated(res, r.data, r.page, r.limit, r.total);
  };

  createMatch = async (req: Request, res: Response) => {
    sendSuccess(
      res,
      await this.service.createMatch(req.params.id, req.body, userId(req)),
      undefined,
      201,
    );
  };

  generateFixtures = async (req: Request, res: Response) => {
    const { format, force } = req.body ?? {};
    sendSuccess(
      res,
      await this.service.generateFixtures(req.params.id, format, userId(req), !!force),
      undefined,
      201,
    );
  };

  getMatch = async (req: Request, res: Response) => {
    sendSuccess(res, await this.service.getMatch(req.params.matchId));
  };

  updateMatch = async (req: Request, res: Response) => {
    sendSuccess(res, await this.service.updateMatch(req.params.matchId, req.body, userId(req)));
  };

  leaderboard = async (req: Request, res: Response) => {
    sendSuccess(res, await this.service.leaderboard(req.params.id));
  };

  bracket = async (req: Request, res: Response) => {
    sendSuccess(res, await this.service.bracket(req.params.id));
  };

  report = async (req: Request, res: Response) => {
    sendSuccess(res, await this.service.report(req.params.id));
  };

  // ─── Scoring operations ─────────────────────────────────────
  recordScore = async (req: Request, res: Response) => {
    sendSuccess(res, await this.service.recordScore(req.params.matchId, req.body, userId(req)));
  };

  undoScore = async (req: Request, res: Response) => {
    sendSuccess(res, await this.service.undoLastScore(req.params.matchId, userId(req)));
  };

  correctScore = async (req: Request, res: Response) => {
    sendSuccess(res, await this.service.correctScore(req.params.matchId, req.body, userId(req)));
  };

  finishMatch = async (req: Request, res: Response) => {
    sendSuccess(
      res,
      await this.service.finishMatch(req.params.matchId, req.body?.winnerSide ?? null, userId(req)),
    );
  };

  timer = async (req: Request, res: Response) => {
    sendSuccess(res, await this.service.timerControl(req.params.matchId, req.body, userId(req)));
  };

  // ─── Judge scores ───────────────────────────────────────────
  createJudgeScore = async (req: Request, res: Response) => {
    sendSuccess(
      res,
      await this.service.createJudgeScore(req.params.id, req.body, userId(req), userName(req)),
      undefined,
      201,
    );
  };

  listJudgeScores = async (req: Request, res: Response) => {
    sendSuccess(res, await this.service.listJudgeScores(req.params.id));
  };

  // ─── Displays ───────────────────────────────────────────────
  listDisplays = async (req: Request, res: Response) => {
    sendSuccess(res, await this.service.listDisplays(req.params.id));
  };

  createDisplay = async (req: Request, res: Response) => {
    sendSuccess(
      res,
      await this.service.createDisplay(req.params.id, req.body, userId(req)),
      undefined,
      201,
    );
  };

  updateDisplay = async (req: Request, res: Response) => {
    sendSuccess(
      res,
      await this.service.updateDisplay(req.params.id, req.params.displayId, req.body, userId(req)),
    );
  };

  deleteDisplay = async (req: Request, res: Response) => {
    await this.service.deleteDisplay(req.params.id, req.params.displayId, userId(req));
    sendSuccess(res, null);
  };

  // ─── Public (no auth — token in path) ───────────────────────
  publicScoreboard = async (req: Request, res: Response) => {
    sendSuccess(res, await this.service.publicScoreboard(req.params.token));
  };
}
