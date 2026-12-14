import { Router, type Request, type Response, type NextFunction } from 'express';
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

// Express 4 does not forward async rejections to the error handler; in the
// Edge runtime an unhandled rejection kills the isolate (gateway 503).
// Wrap every handler so AppErrors (404/400/401…) reach errorHandler as JSON —
// same pattern as BoothController's try/catch → next(error).
const wrap =
  (fn: (req: Request, res: Response, next: NextFunction) => Promise<void>) =>
  (req: Request, res: Response, next: NextFunction): void => {
    fn(req, res, next).catch(next);
  };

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
  router.get('/matches/:matchId', requirePermission(READ), wrap(controller.getMatch));
  router.put('/matches/:matchId', requirePermission(WRITE, SCORE), wrap(controller.updateMatch));
  router.post('/matches/:matchId/score', requirePermission(SCORE), wrap(controller.recordScore));
  router.post(
    '/matches/:matchId/undo-score',
    requirePermission(SCORE, WRITE),
    wrap(controller.undoScore),
  );
  router.post(
    '/matches/:matchId/correct-score',
    requirePermission(WRITE),
    wrap(controller.correctScore),
  );
  router.post('/matches/:matchId/finish', requirePermission(SCORE), wrap(controller.finishMatch));
  router.post('/matches/:matchId/timer', requirePermission(SCORE), wrap(controller.timer));

  // ─── Dashboard ──────────────────────────────────────────────
  router.get('/dashboard', requirePermission(READ), wrap(controller.dashboard));

  // ─── Competitions CRUD ──────────────────────────────────────
  router.get('/', requirePermission(READ), wrap(controller.listCompetitions));
  router.post('/', requirePermission(WRITE), wrap(controller.createCompetition));
  router.get('/:id', requirePermission(READ), wrap(controller.getCompetition));
  router.put('/:id', requirePermission(WRITE), wrap(controller.updateCompetition));
  router.delete('/:id', requirePermission(WRITE), wrap(controller.deleteCompetition));

  // ─── Courts ─────────────────────────────────────────────────
  router.get('/:id/courts', requirePermission(READ), wrap(controller.listCourts));
  router.post('/:id/courts', requirePermission(WRITE), wrap(controller.createCourt));
  router.delete('/:id/courts/:courtId', requirePermission(WRITE), wrap(controller.deleteCourt));

  // ─── Teams ──────────────────────────────────────────────────
  router.get('/:id/teams', requirePermission(READ), wrap(controller.listTeams));
  router.post('/:id/teams', requirePermission(WRITE), wrap(controller.createTeam));
  router.post('/:id/teams/import', requirePermission(WRITE), wrap(controller.importTeams));
  router.put('/:id/teams/:teamId', requirePermission(WRITE), wrap(controller.updateTeam));
  router.delete('/:id/teams/:teamId', requirePermission(WRITE), wrap(controller.deleteTeam));

  // ─── Participants ───────────────────────────────────────────
  router.get('/:id/participants', requirePermission(READ), wrap(controller.listParticipants));
  router.post('/:id/participants', requirePermission(WRITE), wrap(controller.createParticipant));
  router.post(
    '/:id/participants/import',
    requirePermission(WRITE),
    wrap(controller.importParticipants),
  );
  router.put(
    '/:id/participants/:participantId',
    requirePermission(WRITE),
    wrap(controller.updateParticipant),
  );
  router.delete(
    '/:id/participants/:participantId',
    requirePermission(WRITE),
    wrap(controller.deleteParticipant),
  );

  // ─── Matches / fixtures / standings ─────────────────────────
  router.get('/:id/matches', requirePermission(READ), wrap(controller.listMatches));
  router.post('/:id/matches', requirePermission(WRITE), wrap(controller.createMatch));
  router.post('/:id/matches/import', requirePermission(WRITE), wrap(controller.importMatches));
  router.post(
    '/:id/generate-fixtures',
    requirePermission(WRITE),
    wrap(controller.generateFixtures),
  );
  router.get('/:id/leaderboard', requirePermission(READ), wrap(controller.leaderboard));
  router.get('/:id/bracket', requirePermission(READ), wrap(controller.bracket));
  router.get('/:id/report', requirePermission(READ), wrap(controller.report));

  // ─── Judge scores ───────────────────────────────────────────
  router.get('/:id/judge-scores', requirePermission(READ), wrap(controller.listJudgeScores));
  router.post('/:id/judge-scores', requirePermission(JUDGE), wrap(controller.createJudgeScore));

  // ─── Scoreboard displays ────────────────────────────────────
  router.get('/:id/displays', requirePermission(READ), wrap(controller.listDisplays));
  router.post('/:id/displays', requirePermission(DISPLAY), wrap(controller.createDisplay));
  router.put(
    '/:id/displays/:displayId',
    requirePermission(DISPLAY),
    wrap(controller.updateDisplay),
  );
  router.delete(
    '/:id/displays/:displayId',
    requirePermission(DISPLAY),
    wrap(controller.deleteDisplay),
  );

  return router;
}

/** Public TV/LED scoreboard — token in path, no admin auth, read-only. */
export function createPublicScoreboardRoutes(controller: CompetitionController): Router {
  const router = Router();
  router.get('/:token', wrap(controller.publicScoreboard));
  return router;
}
