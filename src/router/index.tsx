import { lazy, Suspense } from 'react';
import { createBrowserRouter, Navigate, Outlet, type RouteObject } from 'react-router-dom';
import { ProtectedRoute } from '@features/auth';

function LazyPage({ Component }: { Component: React.LazyExoticComponent<React.ComponentType> }) {
  return (
    <Suspense fallback={<div className="flex-center min-h-screen">Loading...</div>}>
      <Component />
    </Suspense>
  );
}

const Login = lazy(() => import('@pages/Login'));
const Register = lazy(() => import('@pages/Register'));
const NotFound = lazy(() => import('@pages/NotFound'));
const RegistrationPage = lazy(() => import('@pages/registration/RegistrationPage'));
const QueueTVPage = lazy(() => import('@pages/queue/QueueTVPage'));
const OperatorPage = lazy(() => import('@pages/queue/OperatorPage'));
const LiveTVPage = lazy(() => import('@pages/live-tv/LiveTVPage'));
const EnterpriseDashboard = lazy(() =>
  import('@features/dashboard/DashboardPage').then(({ DashboardPage }) => ({
    default: DashboardPage,
  })),
);
const SpinPage = lazy(() => import('@pages/SpinPage'));

// ─── Operator Pages ──────────────────────────────────────────────────
const AdminLayout = lazy(() => import('@layouts/AdminLayout'));
const OperatorParticipants = lazy(() => import('@pages/operator/ParticipantsPage'));
const OperatorQueue = lazy(() => import('@pages/operator/QueuePage'));
const OperatorDraws = lazy(() => import('@pages/operator/DrawsPage'));
const OperatorPrizes = lazy(() => import('@pages/operator/PrizesPage'));
const OperatorSettings = lazy(() => import('@pages/operator/SettingsPage'));
const OperatorUsers = lazy(() => import('@pages/operator/UsersPage'));
const NameSpinPage = lazy(() => import('@pages/operator/NameSpinPage'));
const OperatorAuditLogs = lazy(() => import('@pages/operator/AuditLogsPage'));

// ─── Booth Enterprise Pages ───────────────────────────────────────────
const PublicBoothPage = lazy(() => import('@pages/booth/PublicBoothPage'));
const BoothWinnersPage = lazy(() => import('@pages/booth/BoothWinnersPage'));
const WinnerWall = lazy(() => import('@pages/WinnerWallPage'));
const MonitorPage = lazy(() => import('@pages/monitor/MonitorPage'));

// ─── M3.3 Event Ready Pages ──────────────────────────────────────────
const EventConfigPage = lazy(() => import('@pages/operator/EventConfigPage'));
const BrandingSettingsPage = lazy(() => import('@pages/operator/BrandingSettingsPage'));
const MonitoringPage = lazy(() => import('@pages/operator/MonitoringPage'));
const EventsPage = lazy(() => import('@pages/operator/EventsPage'));
const BoothsPage = lazy(() => import('@pages/operator/BoothsPage'));

// ─── Competition Management ───────────────────────────────────
const CompetitionEventsPage = lazy(() => import('@pages/competition/CompetitionEventsPage'));
const CompetitionTeamsPage = lazy(() => import('@pages/competition/TeamsParticipantsPage'));
const MatchSchedulePage = lazy(() => import('@pages/competition/MatchSchedulePage'));
const MatchManagementPage = lazy(() => import('@pages/competition/MatchManagementPage'));
const ScoreConsolePage = lazy(() => import('@pages/competition/ScoreConsolePage'));
const ScoreboardAdminPage = lazy(() => import('@pages/competition/ScoreboardAdminPage'));
const CompetitionLeaderboardPage = lazy(() => import('@pages/competition/LeaderboardPage'));
const CompetitionReportsPage = lazy(() => import('@pages/competition/ReportsPage'));
const PublicScoreboardPage = lazy(() => import('@pages/scoreboard/PublicScoreboardPage'));

const routes: RouteObject[] = [
  // ─── Dashboard Routes ─────────────────────────────────────────────
  {
    path: '/dashboard',
    element: (
      <ProtectedRoute>
        <Outlet />
      </ProtectedRoute>
    ),
    children: [
      {
        element: (
          <Suspense
            fallback={<div className="flex-center min-h-screen bg-dark-surface">Loading...</div>}
          >
            <AdminLayout />
          </Suspense>
        ),
        children: [
          { index: true, element: <LazyPage Component={EnterpriseDashboard} /> },
          { path: 'participants', element: <LazyPage Component={OperatorParticipants} /> },
          { path: 'prizes', element: <LazyPage Component={OperatorPrizes} /> },
          { path: 'queue', element: <LazyPage Component={OperatorQueue} /> },
          { path: 'winners', element: <LazyPage Component={BoothWinnersPage} /> },
          { path: 'settings', element: <LazyPage Component={OperatorSettings} /> },
        ],
      },
    ],
  },
  // ─── Operator Routes ──────────────────────────────────────────────
  {
    path: '/operator',
    element: (
      <ProtectedRoute>
        <Suspense
          fallback={<div className="flex-center min-h-screen bg-dark-surface">Loading...</div>}
        >
          <AdminLayout />
        </Suspense>
      </ProtectedRoute>
    ),
    children: [
      { index: true, element: <Navigate to="/dashboard" replace /> },
      { path: 'participants', element: <LazyPage Component={OperatorParticipants} /> },
      { path: 'queue', element: <LazyPage Component={OperatorQueue} /> },
      { path: 'draws', element: <LazyPage Component={OperatorDraws} /> },
      { path: 'prizes', element: <LazyPage Component={OperatorPrizes} /> },
      { path: 'settings', element: <LazyPage Component={OperatorSettings} /> },
      { path: 'users', element: <LazyPage Component={OperatorUsers} /> },
      { path: 'name-spin', element: <LazyPage Component={NameSpinPage} /> },
      { path: 'audit-logs', element: <LazyPage Component={OperatorAuditLogs} /> },
      { path: 'event-config', element: <LazyPage Component={EventConfigPage} /> },
      { path: 'branding', element: <LazyPage Component={BrandingSettingsPage} /> },
      { path: 'monitoring', element: <LazyPage Component={MonitoringPage} /> },
      { path: 'events', element: <LazyPage Component={EventsPage} /> },
      { path: 'booths', element: <LazyPage Component={BoothsPage} /> },
      { path: 'competition/events', element: <LazyPage Component={CompetitionEventsPage} /> },
      { path: 'competition/teams', element: <LazyPage Component={CompetitionTeamsPage} /> },
      { path: 'competition/schedule', element: <LazyPage Component={MatchSchedulePage} /> },
      { path: 'competition/matches', element: <LazyPage Component={MatchManagementPage} /> },
      { path: 'competition/score', element: <LazyPage Component={ScoreConsolePage} /> },
      {
        path: 'competition/live-scoreboard',
        element: <LazyPage Component={ScoreboardAdminPage} />,
      },
      {
        path: 'competition/leaderboard',
        element: <LazyPage Component={CompetitionLeaderboardPage} />,
      },
      { path: 'competition/reports', element: <LazyPage Component={CompetitionReportsPage} /> },
    ],
  },
  // ─── Public Routes ────────────────────────────────────────────────
  {
    // The former landing page (mock data) was removed; '/' opens the dashboard
    // (ProtectedRoute sends visitors who are not logged in to /login).
    path: '/',
    element: <Navigate to="/dashboard" replace />,
  },
  {
    path: '/login',
    element: <LazyPage Component={Login} />,
  },
  {
    path: '/register',
    element: <LazyPage Component={Register} />,
  },
  {
    path: '/registration',
    element: <LazyPage Component={RegistrationPage} />,
  },
  {
    path: '/booth',
    element: <LazyPage Component={PublicBoothPage} />,
  },

  {
    path: '/queue/tv',
    element: <LazyPage Component={QueueTVPage} />,
  },
  {
    path: '/queue/operator',
    element: <LazyPage Component={OperatorPage} />,
  },
  {
    path: '/live-tv',
    element: <LazyPage Component={LiveTVPage} />,
  },
  {
    path: '/winner-wall',
    element: <LazyPage Component={WinnerWall} />,
  },
  {
    path: '/monitor',
    element: <LazyPage Component={MonitorPage} />,
  },
  {
    path: '/spin',
    element: <LazyPage Component={SpinPage} />,
  },
  {
    // Public TV/LED scoreboard — token auth only, no admin login, no sidebar.
    path: '/scoreboard/:token',
    element: <LazyPage Component={PublicScoreboardPage} />,
  },
  {
    path: '*',
    element: <LazyPage Component={NotFound} />,
  },
];

export const router = createBrowserRouter(routes);
