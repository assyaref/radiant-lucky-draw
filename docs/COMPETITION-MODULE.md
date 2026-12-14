# Competition Management Module — RadiantOps

Integrated module (not a separate app) for **Futsal, Table Tennis, Badminton and Custom Games**,
with an admin dashboard and a public TV/LED live scoreboard. Lucky Draw is untouched.

## Roles & permissions (backend-enforced)

Existing roles preserved; three additive roles (`server/src/auth/roles.ts`, mirrored in FE):

| Role | Competition rights |
|---|---|
| `super_admin` | everything (existing behaviour) |
| `event_manager` | read/write/score/display/judge (existing role, extended) |
| `competition_admin` | read/write/score/display/judge, participants, reports, audit read |
| `match_operator` | read + score (score, undo, timer, finish, match status) |
| `score_judge` | read + judge scores |
| `operator` (legacy) | read + score |
| `registration_staff` | read + write (team registration) |
| `viewer` | read |
| Public display | token-only, read-only projection at `/api/public/scoreboard/:token` |

Permissions: `competition:read|write|score|display|judge`. Create users with the new roles
from **Users** page. Authorization is checked server-side on every route
(`requirePermission`), never only in the UI.

## Admin UI (sidebar group “COMPETITION MANAGEMENT”, under `/operator/competition/*`)

- **Competition Events** — CRUD + scoring-rules JSON per sport (presets), optional link to an existing Lucky-Draw Event, courts auto-created from `numCourts`.
- **Teams & Participants** — team CRUD (department, captain), participant CRUD + team assignment.
- **Match Schedule** — courts, manual matches, one-click **single-elimination bracket** (standard seeding, byes auto-advance, winners wire into next round) and **round-robin** fixtures.
- **Match Management** — table with status/court/operator/schedule editing, search + filters + pagination, confirm dialogs.
- **Score Management** — live scoring console (see engines below), server clock controls, undo, correction, finish, event history.
- **Live Scoreboard** — display CRUD; copy/open the public TV URL; deactivate / regenerate token.
- **Leaderboard & Winners** — standings table + bracket columns view.
- **Competition Reports** — summary, final standings, all results; CSV export + print.

## Scoring engines (`server/src/competition/scoring.ts`, pure + unit-tested)

State is **event-sourced**: each tap appends a `match_score_events` row in a transaction,
state is re-derived by replay, then broadcast. Undo flags the event undone and replays —
no history rewrite, no duplicate scores (optional `idempotencyKey` unique).

- **Futsal** — goals, fouls per half (foul-limit flag), timeouts, configurable half/break/extra-time durations, period flow, penalty shootout (early-decision math), draw only if rules allow.
- **Table Tennis** — points/games, best-of 3/5/7, points-per-game, service alternation every 2 points and every 1 at deuce, winner serves first next game, win-by-2.
- **Badminton** — rally scoring, best-of-3 games, 21 points win-by-2 with 30 cap, service to rally winner, change-ends at 11 in the deciding game.
- **Custom games (no code changes)** — configure via competition `rules.custom`: mode `points|rounds|timer|judge`, `pointsPerEvent`, `targetScore` + `winMargin`, `roundsToWin`, `penaltyPoints`, `bonusPoints`, `maxScore`, `allowDraw`. Judge-based scoring uses the judge-scores API (criteria + score per participant/team) from the Score Console.

Match statuses: `scheduled → ready → live ⇄ paused → finished | cancelled`.
Finishing auto-advances the winner into the next bracket slot in the same transaction;
undoing the finishing event clears that slot again.

## Timers (server-authoritative)

The server stores `period_ends_at` / frozen `remaining_ms` on pause. Displays render
`endsAt − now` corrected by the server's `serverNow` skew and refetch on every action —
browser intervals never decide the clock.

## Public scoreboard (`/scoreboard/:token`)

No login, no sidebar, read-only, fullscreen button, 16:9-friendly clamp typography,
team logos/branding from the competition, LIVE indicator, score animations.
Display modes: `single`, `multi`, `leaderboard`, `schedule`, `auto`
(auto rotates match → standings → schedule every 12 s; manual tabs pause rotation 30 s).
Updates arrive instantly via the existing Supabase broadcast channel
(`competition:score-updated` etc.) with a 15 s polling fallback and auto-reconnect on
visibility regain. The public payload is field-whitelisted — no emails, phones or user ids.

> Note: the global `/api/` rate limiter (default 100 / 15 min / IP) still applies to the
> public endpoint. One TV per venue IP polling at 15 s fits; for many TVs behind one NAT,
> raise `RATE_LIMIT_MAX` in the environment (config knob already exists).

## Database

Migration `supabase/migrations/20261214000000_competition_module.sql` — additive only
(`competitions`, `competition_courts`, `competition_teams`, `competition_participants`,
`competition_matches`, `match_score_events`, `judge_scores`, `scoreboard_displays`).
Prisma models appended to `server/prisma/schema.prisma`; `server/src/lib/db-meta.ts`
regenerated with `bun scripts/gen-db-meta.ts` (required — the Edge runtime reads it).
Rankings are derived from finished matches (configurable criteria + league points),
stored `competition_rankings` was intentionally not duplicated.
Audit trail reuses `audit_logs` (`entity = competition`).

## API summary (`/api/competitions`, JWT + permissions)

`GET /dashboard` · competitions CRUD · `/:id/courts|teams|participants` CRUD ·
`/:id/matches` GET/POST · `/:id/generate-fixtures` · `/:id/leaderboard|bracket|report` ·
`/:id/judge-scores` · `/:id/displays` CRUD ·
`GET /matches/:matchId` · `POST /matches/:matchId/score|undo-score|correct-score|finish|timer` ·
`PUT /matches/:matchId` · public `GET /api/public/scoreboard/:token`.

## Import Excel/CSV

Available on **Teams & Participants** (teams + participants) and **Match Schedule** (matches).
Pick an `.xlsx/.xls/.csv` file (library `xlsx` is lazy-loaded), preview is shown, then rows are
sent to bulk endpoints `POST /competitions/:id/teams/import`, `.../participants/import`,
`.../matches/import` (permission `competition:write`, max 1000 rows). Header names are
matched case/spacing-insensitively with common aliases (e.g. `nama`, `tim`, `dept`, `jadwal`);
a **Template CSV** download button is provided on each panel. Server behavior per row:
empty required fields and duplicates are *skipped* with row numbers, unexpected DB errors are
reported per row in `failed[]`. Participants/matches referencing a not-yet-existing team
(or court, for matches) auto-create it and count it in `createdTeams`/`createdCourts`.
Result summary (created/skipped/failed) is shown in the UI; every import is audit-logged.

## Deploy checklist

1. Apply the SQL migration to Supabase (or `supabase db push` with the repo linked).
2. `cd server && bun scripts/gen-db-meta.ts` (already committed in this change) → rebuild the Edge bundle with the existing pipeline (`bun scripts/build-edge.ts`) / redeploy the `api` function. Node/Docker path works unchanged.
3. Frontend: `npm run build` and deploy as usual. (In the implementing session the Vite build step was blocked by the local permission classifier; `tsc --noEmit` for both packages and all 27 unit tests — including Lucky Draw regression — pass. Run the build once locally to confirm.)
4. Create a `competition_admin` / `match_operator` user, create a competition, generate fixtures, open the scoreboard URL fullscreen on the TV.

## Known limitations / next steps

- Fixture auto-generation covers single-elimination and round-robin; double-elimination and group-stage formats can be planned manually via Match Schedule today (format field already supports them).
- Standalone `team_members` table was folded into `competition_participants.team_id`; `competition_rankings` is derived on read (always fresh, no stale rows).
- Real-time for TV relies on the existing Supabase broadcast channel + polling fallback (same transport as Lucky Draw live TV).
