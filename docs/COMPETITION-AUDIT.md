# RadiantOps — Competition Module: Phase 1 Audit

Date: 2026-12-14 · Target codebase: `radiant-lucky-draw` (branded **RadiantOps** in UI) · Branch: `main` @ `fbcd02d`

## 1. Where RadiantOps actually lives

| Candidate | Verdict |
|---|---|
| `Lucky-Spin-Radiant-Group/` (session folder) | Docs-only skeleton (README + `docs/*.md`). **Not a git repo, no code.** |
| `ITSR RADIANT GROUP DURI/` | Separate Flutter application (HRIS-like). Not RadiantOps. |
| **`radiant-lucky-draw/`** | ✅ **RadiantOps.** Sidebar brand, Lucky Draw engine, Events/Participants/Users/Branding/Settings, Live TV, queue, booth — exactly the modules the spec references. Synced with `github.com/assyaref/radiant-lucky-draw` (0 ahead / 0 behind). |

## 2. Stack (do not replace)

- **Frontend:** React 19 + Vite 8 + TypeScript, react-router-dom 7, Zustand, Framer Motion, Tailwind CSS 4 (`@tailwindcss/vite`), react-icons (Heroicons). Aliases `@api @pages @features @services @layouts @router …` in `vite.config.ts`.
- **Backend:** Express 4 + TypeScript in `server/`. Deployed as a **Supabase Edge Function** (`supabase/functions/api`) bundled with Bun (`server/scripts/build-edge.ts`), also runnable as Node (`server/src/index.ts`, Dockerfile).
- **Database:** PostgreSQL on Supabase. **Prisma schema is the data-model source of truth** (`server/prisma/schema.prisma`), but at runtime the Edge Function cannot run Prisma engines, so `server/src/lib/prisma.ts` implements the used Prisma surface over the `postgres` driver, driven by generated metadata `server/src/lib/db-meta.ts` (regen: `bun scripts/gen-db-meta.ts`). SQL migrations live in `supabase/migrations/`.
- **Auth:** JWT access (Bearer, in-memory on FE) + httpOnly refresh cookie, `Session` model, bcryptjs. Roles/permissions: `server/src/auth/roles.ts` mirrored in `src/features/auth/types.ts`. Middleware: `authenticate`, `requireRole`, `requirePermission`.
- **Realtime:** **Supabase Realtime Broadcast** on channel `radiant` via `RealtimeService.broadcastNow(event, payload)` (FE `SocketService` keeps the old Socket.IO-shaped API over a Phoenix WebSocket). Persist-before-broadcast is already the house pattern (DrawService).
- **Existing audit:** `AuditLog` model + `AuditService` (`entity`, `action`, `metadata` JSON) — reused for competition audit, no duplicate table.
- **Tests:** Vitest on the frontend package (engine tests in `src/engine/__tests__`). Server package has no test runner; pure logic placed in `server/src/competition/` is exercised by the root Vitest run.
- **Rate limiting:** global `/api/` limiter + per-route limiters in `app.ts`; public GET monitors have skip rules.

## 3. Existing modules to reuse (not duplicate)

| Spec need | Reuse |
|---|---|
| Users & roles | `users` table, RBAC matrix extended with `competition_admin`, `match_operator`, `score_judge` (VarChar(20) fits) |
| Events | `events` table — `Competition.eventId` optionally links a competition to a Lucky-Draw event, so both run inside one event umbrella |
| Participants | `participants` pool — `CompetitionParticipant.participantId` optionally links; name/department snapshot allows standalone registration |
| Branding/Settings | Existing Branding page + Settings model; competition logo/banner columns follow `Event.logoUrl/bannerUrl` convention |
| Audit trail | `audit_logs` via `AuditService` |
| Realtime | Supabase Broadcast channel `radiant`, new `competition:*` events |
| TV display pattern | `/live-tv`, `/queue/tv`, `/monitor` public pages + polling-with-skip pattern |
| UI system | Dark glass design (`bg-dark-surface-secondary`, `border-dark-border`, design-system tokens), `AdminLayout` sidebar (the live one; `features/dashboard/components/Sidebar.tsx` is legacy) |

## 4. Database plan (backward-compatible, additive only)

New tables, **no changes to existing tables** (except optional FK relations in Prisma schema only):

`competitions`, `competition_courts`, `competition_teams`, `competition_participants`
(team membership = `competition_participants.team_id`, replacing a separate `team_members`
table without losing data), `competition_matches`, `match_score_events`
(event-sourced scoring: append-only, undo = compensating flag, idempotency key),
`judge_scores`, `scoreboard_displays` (public token).

Rankings are **derived** from finished matches at read time (league points + configurable
criteria) instead of a stored `competition_rankings` table that could go stale; bracket
progression is stored on the match (`next_match_id` / `next_slot`).

All status fields are `VarChar` strings, matching existing conventions. Migration:
`supabase/migrations/20261214000000_competition_module.sql` (`CREATE TABLE/INDEX IF NOT EXISTS`/FK-safe),
plus Prisma models + regenerated `db-meta.ts`.

## 5. Risks / constraints found

1. **Edge runtime:** any new model must be added to Prisma schema *and* `db-meta.ts` regenerated, or the lightweight client won't see it.
2. **Timer truth:** server timestamps (`period_ends_at`, pause = freeze remaining ms) — browser only renders `endsAt - now` and refetches on action.
3. **FE/BE role mirror:** adding roles in one place only breaks `ROLE_LABELS[role]` typing — both sides updated together.
4. **Public data:** scoreboard token endpoints must never select email/phone/user ids.
5. `server/dist` is **not** tracked in git — no need to commit build output. Frontend `dist/` likewise ignored.

## 6. Implementation order (per spec strategy)

Audit → Prisma+migration+db-meta → scoring engine (pure, tested) → CompetitionService/API (CRUD, matches, event-sourced scores, undo, timer, bracket advance, leaderboard, judge scores, displays/public) → RBAC → FE API client → sidebar group + admin pages → public scoreboard → tests/typecheck/build → docs.
