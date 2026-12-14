/**
 * Express Application Setup
 *
 * Configures middleware, routes, and error handling.
 * DI-ready: all dependencies are injected from the entry point.
 */

import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';

import { env } from './config';

import { requestIdMiddleware } from './utils';
import { errorHandler } from './middlewares';
import {
  createAuthRoutes,
  createParticipantRoutes,
  createPrizeRoutes,
  createDrawRoutes,
  createQueueRoutes,
  createSettingsRoutes,
  createAnalyticsRoutes,
  createHealthRoutes,
  createBoothRoutes,
  createEventRoutes,
  createBoothMgmtRoutes,
  createUserRoutes,
  createNameSpinRoutes,
  createMonitorRoutes,
  createCompetitionRoutes,
  createPublicScoreboardRoutes,
} from './routes';
import {
  AuthController,
  ParticipantController,
  PrizeController,
  DrawController,
  QueueController,
  SettingsController,
  AnalyticsController,
  HealthController,
  BoothController,
  EventController,
  BoothMgmtController,
  UserController,
  NameSpinController,
  MonitorController,
  CompetitionController,
} from './controllers';
import {
  AuthService,
  TokenService,
  SessionService,
  AuditService,
  ParticipantService,
  PrizeService,
  DrawService,
  QueueService,
  SettingsService,
  AnalyticsService,
  BoothService,
  EventService,
  BoothMgmtService,
  UserService,
  NameSpinService,
  MonitorService,
  CompetitionService,
} from './services';
import {
  UserRepository,
  SessionRepository,
  AuditLogRepository,
  ParticipantRepository,
  PrizeRepository,
  DrawRepository,
  QueueRepository,
  SettingsRepository,
  WinnerRepository,
  EventRepository,
  BoothRepository,
} from './repositories';

import { RealtimeService } from './realtime';
import { createAuditLogRoutes } from './routes/auditLog.routes';

export interface AppInstance {
  app: express.Express;
  realtimeService: RealtimeService;
}

export function createApp(): AppInstance {
  const app = express();

  // =========================================================
  // Repositories (DI)
  // =========================================================
  const userRepository = new UserRepository();
  const sessionRepository = new SessionRepository();
  const auditLogRepository = new AuditLogRepository();
  const participantRepository = new ParticipantRepository();
  const prizeRepository = new PrizeRepository();
  const drawRepository = new DrawRepository();
  const queueRepository = new QueueRepository();
  const settingsRepository = new SettingsRepository();
  const winnerRepository = new WinnerRepository();
  const eventRepository = new EventRepository();
  const boothMgmtRepository = new BoothRepository();

  // =========================================================
  // Services (DI)
  // =========================================================
  const tokenService = new TokenService();
  const sessionService = new SessionService(sessionRepository, tokenService);
  const auditService = new AuditService(auditLogRepository);
  const authService = new AuthService(userRepository, tokenService, sessionService, auditService);
  const participantService = new ParticipantService(
    participantRepository,
    settingsRepository,
    queueRepository,
    drawRepository,
    winnerRepository,
  );

  const prizeService = new PrizeService(prizeRepository);
  const realtimeService = new RealtimeService();
  const drawService = new DrawService(
    drawRepository,
    prizeRepository,
    participantRepository,
    realtimeService,
  );
  const queueService = new QueueService(queueRepository, participantRepository, realtimeService);

  const settingsService = new SettingsService(settingsRepository);
  const analyticsService = new AnalyticsService(
    drawRepository,
    participantRepository,
    prizeRepository,
  );
  const boothService = new BoothService(
    participantRepository,
    prizeRepository,
    settingsRepository,
    winnerRepository,
    realtimeService,
  );
  const eventService = new EventService(eventRepository, auditService);
  const boothMgmtService = new BoothMgmtService(boothMgmtRepository, auditService);

  // =========================================================
  // Controllers (DI)
  // =========================================================
  const authController = new AuthController(authService);
  const participantController = new ParticipantController(participantService);
  const prizeController = new PrizeController(prizeService);
  const drawController = new DrawController(drawService);
  const queueController = new QueueController(queueService);
  const settingsController = new SettingsController(settingsService);
  const analyticsController = new AnalyticsController(analyticsService);
  const healthController = new HealthController();
  const boothController = new BoothController(boothService);
  const eventController = new EventController(eventService);
  const boothMgmtController = new BoothMgmtController(boothMgmtService);
  const userService = new UserService(userRepository, sessionService, auditService);
  const userController = new UserController(userService);
  const nameSpinController = new NameSpinController(
    new NameSpinService(prizeRepository, winnerRepository, participantRepository, realtimeService),
  );
  const monitorController = new MonitorController(
    new MonitorService(prizeRepository, realtimeService),
  );
  const competitionController = new CompetitionController(
    new CompetitionService(auditService, realtimeService),
  );

  // =========================================================
  // Global Middleware
  // =========================================================
  app.use(helmet({ contentSecurityPolicy: env.isProduction ? undefined : false }));
  // Behind Vercel rewrite + Supabase gateway: trust X-Forwarded-For for req.ip
  app.set('trust proxy', true);
  // Parse comma-separated CORS origins and automatically expand www/non-www
  // variants so both `https://example.com` and `https://www.example.com` work.
  const corsOrigins = env.CORS_ORIGIN.split(',').flatMap((s) => {
    const o = s.trim().replace(/\/+$/, '');
    const www = o.startsWith('https://')
      ? o.includes('://www.')
        ? o.replace('://www.', '://')
        : o.replace('://', '://www.')
      : null;
    return www && www !== o ? [o, www] : [o];
  });

  app.use(cors({ origin: corsOrigins, credentials: true }));
  app.use(express.json({ limit: '10mb' }));
  app.use(express.urlencoded({ extended: true }));
  app.use(cookieParser());
  app.use(requestIdMiddleware);

  // Rate limiting
  const limiter = rateLimit({
    windowMs: env.RATE_LIMIT_WINDOW_MS,
    max: env.RATE_LIMIT_MAX,
    standardHeaders: true,
    legacyHeaders: false,
    validate: false,
    // Monitors poll these continuously; never rate-limit them.
    skip: (req) =>
      req.method === 'GET' && /\/(draw-state|health|monitor\/state)/.test(req.originalUrl),
    message: { success: false, error: { code: 'RATE_LIMIT', message: 'Too many requests' } },
  });
  app.use('/api/', limiter);

  // ─── Registration rate limit (GO LIVE HOTFIX) ─────────────────────────
  // A single event venue shares one network (one public IP) for up to 300
  // participants. The general `/api/` limiter (default 100/15min) would
  // block legitimate registrations once the venue's shared IP exceeds it.
  // This dedicated limiter for the registration endpoint allows the full
  // 300-participant burst (plus headroom) from a single IP.
  const registrationLimiter = rateLimit({
    windowMs: env.REGISTRATION_RATE_LIMIT_WINDOW_MS,
    max: env.REGISTRATION_RATE_LIMIT_MAX,
    standardHeaders: true,
    legacyHeaders: false,
    validate: false,
    message: {
      success: false,
      error: { code: 'RATE_LIMIT', message: 'Too many registration attempts' },
    },
  });
  app.use('/api/participants/register', registrationLimiter);
  app.use('/api/participants', registrationLimiter);

  // =========================================================
  // Swagger Docs
  // =========================================================
  app.use('/api/health', createHealthRoutes(healthController));
  app.use('/api/auth', createAuthRoutes(authController, tokenService));

  app.use('/api/participants', createParticipantRoutes(participantController, tokenService));
  app.use('/api/prizes', createPrizeRoutes(prizeController, tokenService));
  app.use('/api/draws', createDrawRoutes(drawController, tokenService));
  app.use('/api/queue', createQueueRoutes(queueController, tokenService));
  app.use('/api/settings', createSettingsRoutes(settingsController, tokenService));
  app.use('/api/analytics', createAnalyticsRoutes(analyticsController, tokenService));
  app.use('/api/booth', createBoothRoutes(boothController, tokenService));
  app.use('/api/events', createEventRoutes(eventController, tokenService));
  app.use('/api/booths', createBoothMgmtRoutes(boothMgmtController, tokenService));
  app.use('/api/users', createUserRoutes(userController, tokenService));
  app.use('/api/name-spin', createNameSpinRoutes(nameSpinController, tokenService));
  app.use('/api/monitor', createMonitorRoutes(monitorController, tokenService));
  app.use('/api/audit-logs', createAuditLogRoutes(tokenService));
  app.use('/api/competitions', createCompetitionRoutes(competitionController, tokenService));
  app.use('/api/public/scoreboard', createPublicScoreboardRoutes(competitionController));

  // =========================================================
  // Root Route
  // =========================================================
  app.get('/', (_req, res) => {
    res.json({
      success: true,
      service: 'Radiant Lucky Draw API',
      version: '1.0.0',
      health: '/api/health',
    });
  });

  // =========================================================
  // Error Handler (must be last)
  // =========================================================
  app.use(errorHandler);

  return { app, realtimeService };
}
