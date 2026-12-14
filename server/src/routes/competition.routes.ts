import { Router } from 'express';
import { CompetitionController } from '../controllers/CompetitionController';
import { createAuthenticate, requirePermission } from '../middlewares';
import { TokenService } from '../services';
import { PERMISSIONS } from '../auth';

const {
  COMPETITION_READ: READ,
  COMPETITION_WRITE: WRITE,
  COMPETITION_SCORE: SCORE,
  COMPETITION_DISPLAY: DISPLAY,
  JUDGE_SCORE: JUDGE,
} = PERMISSIONS;

/**
 * Admin competition routes (JWT + permission gated).
 * Match-action routes are registered before `/:id` so literal segments win.
 */
export function createCompetitionRoutes(
  controller: CompetitionController,
  tokenService: TokenService,
): Router {
  const router = Router();
  const authenticate = createAuthenticate(tokenService);
  router.use(authenticate);

  // ─── Match actions (by match id) ────────────────────────────
  router.get('/matches/:matchId', requirePermission(READ), controller.getMatch);
  router.put('/matches/:matchId', requirePermission(WRITE, SCORE), controller.updateMatch);
  router.post('/matches/:matchId/score', requirePermission(SCORE), controller.recordScore);
  router.post(
    '/matches/:matchId/undo-score',
    requirePermission(SCORE, WRITE),
    controller.undoScore,
  );
  router.post('/matches/:matchId/correct-score', requirePermission(WRITE), controller.correctScore);
  router.post('/matches/:matchId/finish', requirePermission(SCORE), controller.finishMatch);
  router.post('/matches/:matchId/timer', requirePermission(SCORE), controller.timer);

  // ─── Dashboard ──────────────────────────────────────────────
  router.get('/dashboard', requirePermission(READ), controller.dashboard);

  // ─── Competitions CRUD ──────────────────────────────────────
  router.get('/', requirePermission(READ), controller.listCompetitions);
  router.post('/', requirePermission(WRITE), controller.createCompetition);
  router.get('/:id', requirePermission(READ), controller.getCompetition);
  router.put('/:id', requirePermission(WRITE), controller.updateCompetition);
  router.delete('/:id', requirePermission(WRITE), controller.deleteCompetition);

  // ─── Courts ─────────────────────────────────────────────────
  router.get('/:id/courts', requirePermission(READ), controller.listCourts);
  router.post('/:id/courts', requirePermission(WRITE), controller.createCourt);
  router.delete('/:id/courts/:courtId', requirePermission(WRITE), controller.deleteCourt);

  // ─── Teams ──────────────────────────────────────────────────
  router.get('/:id/teams', requirePermission(READ), controller.listTeams);
  router.post('/:id/teams', requirePermission(WRITE), controller.createTeam);
  router.put('/:id/teams/:teamId', requirePermission(WRITE), controller.updateTeam);
  router.delete('/:id/teams/:teamId', requirePermission(WRITE), controller.deleteTeam);

  // ─── Participants ───────────────────────────────────────────
  router.get('/:id/participants', requirePermission(READ), controller.listParticipants);
  router.post('/:id/participants', requirePermission(WRITE), controller.createParticipant);
  router.put(
    '/:id/participants/:participantId',
    requirePermission(WRITE),
    controller.updateParticipant,
  );
  router.delete(
    '/:id/participants/:participantId',
    requirePermission(WRITE),
    controller.deleteParticipant,
  );

  // ─── Matches / fixtures / standings ─────────────────────────
  router.get('/:id/matches', requirePermission(READ), controller.listMatches);
  router.post('/:id/matches', requirePermission(WRITE), controller.createMatch);
  router.post('/:id/generate-fixtures', requirePermission(WRITE), controller.generateFixtures);
  router.get('/:id/leaderboard', requirePermission(READ), controller.leaderboard);
  router.get('/:id/bracket', requirePermission(READ), controller.bracket);
  router.get('/:id/report', requirePermission(READ), controller.report);

  // ─── Judge scores ───────────────────────────────────────────
  router.get('/:id/judge-scores', requirePermission(READ), controller.listJudgeScores);
  router.post('/:id/judge-scores', requirePermission(JUDGE), controller.createJudgeScore);

  // ─── Scoreboard displays ────────────────────────────────────
  router.get('/:id/displays', requirePermission(READ), controller.listDisplays);
  router.post('/:id/displays', requirePermission(DISPLAY), controller.createDisplay);
  router.put('/:id/displays/:displayId', requirePermission(DISPLAY), controller.updateDisplay);
  router.delete('/:id/displays/:displayId', requirePermission(DISPLAY), controller.deleteDisplay);

  return router;
}

/** Public TV/LED scoreboard — token in path, no admin auth, read-only. */
export function createPublicScoreboardRoutes(controller: CompetitionController): Router {
  const router = Router();
  router.get('/:token', controller.publicScoreboard);
  return router;
}
