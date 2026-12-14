-- ============================================================
-- Competition Management module (additive, backward-compatible)
-- Adds competition tables only. No existing table is altered
-- except nothing — Lucky Draw data/functions remain untouched.
-- Safe to re-run (IF NOT EXISTS guards on tables/indexes).
-- ============================================================

create extension if not exists "pgcrypto";

-- ─── competitions ───────────────────────────────────────────
create table if not exists competitions (
  id uuid primary key default gen_random_uuid(),
  event_id uuid references events(id) on delete set null,
  name varchar(200) not null,
  description text,
  sport_type varchar(20) not null,
  category varchar(50) not null default 'general',
  format varchar(30) not null default 'single_elimination',
  mode varchar(10) not null default 'team',
  status varchar(20) not null default 'draft',
  competition_date timestamptz,
  venue varchar(300),
  num_courts int not null default 1,
  logo_url varchar(500),
  banner_url varchar(500),
  rules jsonb not null default '{}',
  created_by uuid references users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index if not exists competitions_sport_type_idx on competitions(sport_type);
create index if not exists competitions_status_idx on competitions(status);
create index if not exists competitions_event_id_idx on competitions(event_id);
create index if not exists competitions_deleted_at_idx on competitions(deleted_at);

-- ─── competition_courts ─────────────────────────────────────
create table if not exists competition_courts (
  id uuid primary key default gen_random_uuid(),
  competition_id uuid not null references competitions(id) on delete cascade,
  name varchar(100) not null,
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index if not exists competition_courts_competition_id_idx on competition_courts(competition_id);

-- ─── competition_teams ──────────────────────────────────────
create table if not exists competition_teams (
  id uuid primary key default gen_random_uuid(),
  competition_id uuid not null references competitions(id) on delete cascade,
  name varchar(200) not null,
  department varchar(100),
  logo_url varchar(500),
  captain_name varchar(100),
  status varchar(20) not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (competition_id, name)
);
create index if not exists competition_teams_competition_id_idx on competition_teams(competition_id);
create index if not exists competition_teams_deleted_at_idx on competition_teams(deleted_at);

-- ─── competition_participants ───────────────────────────────
create table if not exists competition_participants (
  id uuid primary key default gen_random_uuid(),
  competition_id uuid not null references competitions(id) on delete cascade,
  team_id uuid references competition_teams(id) on delete set null,
  participant_id uuid references participants(id) on delete set null,
  name varchar(100) not null,
  department varchar(100),
  gender varchar(10),
  status varchar(20) not null default 'registered',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index if not exists competition_participants_competition_id_idx on competition_participants(competition_id);
create index if not exists competition_participants_team_id_idx on competition_participants(team_id);
create index if not exists competition_participants_deleted_at_idx on competition_participants(deleted_at);

-- ─── competition_matches ────────────────────────────────────
create table if not exists competition_matches (
  id uuid primary key default gen_random_uuid(),
  competition_id uuid not null references competitions(id) on delete cascade,
  court_id uuid references competition_courts(id) on delete set null,
  round int not null default 1,
  match_number int not null,
  bracket_label varchar(50),
  team_a_id uuid references competition_teams(id) on delete set null,
  team_b_id uuid references competition_teams(id) on delete set null,
  participant_a_id uuid references competition_participants(id) on delete set null,
  participant_b_id uuid references competition_participants(id) on delete set null,
  side_a_label varchar(200),
  side_b_label varchar(200),
  scheduled_at timestamptz,
  status varchar(20) not null default 'scheduled',
  period int not null default 1,
  score_a int not null default 0,
  score_b int not null default 0,
  sets_a int not null default 0,
  sets_b int not null default 0,
  total_a int not null default 0,
  total_b int not null default 0,
  state jsonb,
  winner_side varchar(1),
  next_match_id uuid references competition_matches(id) on delete set null,
  next_slot varchar(1),
  operator_id uuid references users(id) on delete set null,
  timer_status varchar(10) not null default 'idle',
  period_ends_at timestamptz,
  remaining_ms int,
  started_at timestamptz,
  ended_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index if not exists competition_matches_competition_id_idx on competition_matches(competition_id);
create index if not exists competition_matches_status_idx on competition_matches(status);
create index if not exists competition_matches_court_id_idx on competition_matches(court_id);
create index if not exists competition_matches_scheduled_at_idx on competition_matches(scheduled_at);
create index if not exists competition_matches_deleted_at_idx on competition_matches(deleted_at);

-- ─── match_score_events (append-only scoring log) ───────────
create table if not exists match_score_events (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references competition_matches(id) on delete cascade,
  side varchar(1),
  type varchar(30) not null,
  points int not null default 1,
  period int,
  correction jsonb,
  metadata jsonb,
  idempotency_key varchar(100) unique,
  created_by uuid references users(id) on delete set null,
  undone_at timestamptz,
  undone_by uuid references users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists match_score_events_match_created_idx on match_score_events(match_id, created_at);

-- ─── judge_scores ───────────────────────────────────────────
create table if not exists judge_scores (
  id uuid primary key default gen_random_uuid(),
  competition_id uuid not null references competitions(id) on delete cascade,
  match_id uuid references competition_matches(id) on delete set null,
  participant_id uuid references competition_participants(id) on delete set null,
  team_id uuid references competition_teams(id) on delete set null,
  judge_id uuid references users(id) on delete set null,
  judge_name varchar(100),
  criteria varchar(100) not null,
  score double precision not null,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index if not exists judge_scores_competition_id_idx on judge_scores(competition_id);
create index if not exists judge_scores_match_id_idx on judge_scores(match_id);

-- ─── scoreboard_displays (public TV tokens) ─────────────────
create table if not exists scoreboard_displays (
  id uuid primary key default gen_random_uuid(),
  competition_id uuid not null references competitions(id) on delete cascade,
  token varchar(64) not null unique,
  name varchar(100) not null,
  mode varchar(20) not null default 'auto',
  match_id uuid references competition_matches(id) on delete set null,
  is_active boolean not null default true,
  settings jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index if not exists scoreboard_displays_competition_id_idx on scoreboard_displays(competition_id);
create index if not exists scoreboard_displays_deleted_at_idx on scoreboard_displays(deleted_at);

-- ─── Row Level Security (project convention: enabled, no policies) ──
-- Anon key gets nothing; all access goes through the Edge Function
-- connecting as the postgres/service role. See SUPABASE_MIGRATION.md.
alter table competitions enable row level security;
alter table competition_courts enable row level security;
alter table competition_teams enable row level security;
alter table competition_participants enable row level security;
alter table competition_matches enable row level security;
alter table match_score_events enable row level security;
alter table judge_scores enable row level security;
alter table scoreboard_displays enable row level security;
