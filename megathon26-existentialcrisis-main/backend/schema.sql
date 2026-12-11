-- StepUpFinance / Vanguard 20-Year Game PostgreSQL schema
-- Run once:  psql -U ExistentialCrisis -d vanguard_game -f schema.sql

CREATE EXTENSION IF NOT EXISTS pgcrypto;   -- for gen_random_uuid()

-- Players: nickname + session token (no passwords, privacy-friendly for minors)
CREATE TABLE IF NOT EXISTS players (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    nickname      VARCHAR(40) NOT NULL UNIQUE,
    language      VARCHAR(5)  NOT NULL DEFAULT 'en',
    token         VARCHAR(64) NOT NULL UNIQUE,           -- session token sent by the app
    knowledge     INTEGER     NOT NULL DEFAULT 0,        -- earned from reels/quizzes
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    last_seen_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Games: one row per playthrough; full engine state kept as JSONB
CREATE TABLE IF NOT EXISTS games (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    player_id     UUID        NOT NULL REFERENCES players(id) ON DELETE CASCADE,
    seed          BIGINT      NOT NULL,
    profile       VARCHAR(30) NOT NULL,                  -- daily_wage / gig / small_business / salaried
    year          INTEGER     NOT NULL DEFAULT 0,        -- 0 = Month 1 tutorial, 1-20 = full game years
    phase         VARCHAR(20) NOT NULL DEFAULT 'tutorial', -- tutorial, ready, year, report, finished
    net_worth     NUMERIC(14,2) NOT NULL DEFAULT 0,      -- denormalized for fast leaderboard queries
    happiness     NUMERIC(5,2)  NOT NULL DEFAULT 70.0,
    finished      BOOLEAN     NOT NULL DEFAULT FALSE,
    state         JSONB       NOT NULL,                  -- complete game_engine state dict
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ix_games_player   ON games(player_id);
CREATE INDEX IF NOT EXISTS ix_games_finished ON games(finished, net_worth DESC);

-- Snapshots: state saved before years/events, used for Rewind button
CREATE TABLE IF NOT EXISTS game_snapshots (
    id            BIGSERIAL PRIMARY KEY,
    game_id       UUID     NOT NULL REFERENCES games(id) ON DELETE CASCADE,
    year          INTEGER  NOT NULL,
    state         JSONB    NOT NULL,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT uq_snapshot_year UNIQUE (game_id, year)
);

-- Event log: records surprise cards, emergencies, and scam attempts
CREATE TABLE IF NOT EXISTS game_events (
    id            BIGSERIAL PRIMARY KEY,
    game_id       UUID        NOT NULL REFERENCES games(id) ON DELETE CASCADE,
    year          INTEGER     NOT NULL,
    event_id      VARCHAR(40) NOT NULL,                  -- id from events.json or scams.json
    kind          VARCHAR(20) NOT NULL,                  -- surprise / emergency / scam
    choice        VARCHAR(50),                           -- choice picked or user response
    correct       BOOLEAN,                               -- scams only
    outcome       JSONB,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ix_events_game ON game_events(game_id);

-- Quiz attempts: tests and mini-checks
CREATE TABLE IF NOT EXISTS quiz_attempts (
    id            BIGSERIAL PRIMARY KEY,
    player_id     UUID        NOT NULL REFERENCES players(id) ON DELETE CASCADE,
    quiz_id       VARCHAR(40) NOT NULL,                  -- id from quizzes.json
    phase         VARCHAR(10) NOT NULL DEFAULT 'reel'
                  CHECK (phase IN ('pre', 'post', 'reel')),
    score         SMALLINT    NOT NULL,
    max_score     SMALLINT    NOT NULL,
    answers       JSONB,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ix_quiz_player ON quiz_attempts(player_id, phase);

-- Reel progress: tracks educational content consumed
CREATE TABLE IF NOT EXISTS reel_progress (
    player_id     UUID        NOT NULL REFERENCES players(id) ON DELETE CASCADE,
    reel_id       VARCHAR(40) NOT NULL,                  -- id from reels.json
    viewed        BOOLEAN     NOT NULL DEFAULT TRUE,
    liked         BOOLEAN     NOT NULL DEFAULT FALSE,
    saved         BOOLEAN     NOT NULL DEFAULT FALSE,
    updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (player_id, reel_id)
);