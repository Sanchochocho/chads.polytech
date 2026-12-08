-- Mogg Battle v1.0 — схема по ERD (Diagrams v2.1 §05).
-- Feature Vector, кадры и landmark arrays НЕ хранятся (Implementation Decisions §8).

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE users (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email               TEXT NOT NULL,
  username            TEXT NOT NULL,
  password_hash       TEXT NOT NULL,
  group_name          TEXT,
  show_group          BOOLEAN NOT NULL DEFAULT TRUE,
  elo_rating          INTEGER NOT NULL DEFAULT 1000,
  rated_battles_count INTEGER NOT NULL DEFAULT 0,
  wins                INTEGER NOT NULL DEFAULT 0,
  losses              INTEGER NOT NULL DEFAULT 0,
  draws               INTEGER NOT NULL DEFAULT 0,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT users_username_format CHECK (username ~ '^[A-Za-z0-9_]{3,24}$')
);
CREATE UNIQUE INDEX users_email_uq ON users (lower(email));
CREATE UNIQUE INDEX users_username_uq ON users (lower(username));
-- Сортировка лидерборда: rating DESC, rated_wins DESC, created_at ASC, user_id ASC
CREATE INDEX users_leaderboard_idx ON users (elo_rating DESC, wins DESC, created_at ASC, id ASC);

CREATE TABLE battles (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  challenger_id      UUID NOT NULL REFERENCES users(id),
  opponent_id        UUID NOT NULL REFERENCES users(id),
  status             TEXT NOT NULL DEFAULT 'PENDING',
  resume_status      TEXT,
  outcome            TEXT,
  winner_id          UUID REFERENCES users(id),
  error_code         TEXT,
  rating_eligible    BOOLEAN NOT NULL DEFAULT FALSE,
  scoring_mode       TEXT NOT NULL DEFAULT 'mock',
  geometry_version   TEXT NOT NULL,
  quality_version    TEXT NOT NULL,
  scoring_version    TEXT NOT NULL,
  rating_rules_version TEXT NOT NULL,
  rtc_epoch          INTEGER NOT NULL DEFAULT 0,
  invite_expires_at  TIMESTAMPTZ NOT NULL,
  camera_deadline    TIMESTAMPTZ,
  connect_deadline   TIMESTAMPTZ,
  reconnect_deadline TIMESTAMPTZ,
  max_deadline       TIMESTAMPTZ,
  accepted_at        TIMESTAMPTZ,
  started_at         TIMESTAMPTZ,
  completed_at       TIMESTAMPTZ,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT battles_distinct_users CHECK (challenger_id <> opponent_id),
  CONSTRAINT battles_status_chk CHECK (status IN (
    'PENDING','ACCEPTED','DECLINED','EXPIRED','CONNECTING','ACTIVE','RECONNECTING',
    'SCANNING','EVALUATING','COMPLETED','COMPLETED_UNRANKED','CONNECT_FAILED',
    'CAMERA_ERROR','NO_VALID_SCAN','ABORTED','FAILED_PROCESSING')),
  CONSTRAINT battles_outcome_chk CHECK (outcome IS NULL OR outcome IN ('A_WIN','B_WIN','DRAW','NO_RATING'))
);
CREATE INDEX battles_challenger_idx ON battles (challenger_id, created_at DESC);
CREATE INDEX battles_opponent_idx ON battles (opponent_id, created_at DESC);
CREATE INDEX battles_open_idx ON battles (status) WHERE status NOT IN
  ('DECLINED','EXPIRED','COMPLETED','COMPLETED_UNRANKED','CONNECT_FAILED','CAMERA_ERROR','NO_VALID_SCAN','ABORTED','FAILED_PROCESSING');

CREATE TABLE battle_participants (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  battle_id           UUID NOT NULL REFERENCES battles(id) ON DELETE CASCADE,
  user_id             UUID NOT NULL REFERENCES users(id),
  role                TEXT NOT NULL CHECK (role IN ('challenger','opponent')),
  connection_status   TEXT NOT NULL DEFAULT 'INVITED',
  scan_status         TEXT NOT NULL DEFAULT 'NOT_STARTED',
  analysis_deadline   TIMESTAMPTZ,
  final_score         INTEGER CHECK (final_score BETWEEN 0 AND 100),
  selected_attempt_id UUID,
  UNIQUE (battle_id, user_id),
  UNIQUE (battle_id, role)
);

CREATE TABLE face_analysis_attempts (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  participant_id   UUID NOT NULL REFERENCES battle_participants(id) ON DELETE CASCADE,
  attempt_no       INTEGER NOT NULL CHECK (attempt_no BETWEEN 1 AND 2),
  status           TEXT NOT NULL DEFAULT 'IN_PROGRESS',
  error_code       TEXT,
  quality_summary  JSONB,           -- только коды качества и счётчики кадров
  feature_digest   TEXT,            -- sha256 агрегированного вектора, сам вектор не хранится
  challenge_nonce_hash TEXT NOT NULL,
  nonce_expires_at TIMESTAMPTZ NOT NULL,
  nonce_used_at    TIMESTAMPTZ,
  geometry_version TEXT,
  quality_version  TEXT,
  scoring_version  TEXT,
  model_hash       TEXT,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (participant_id, attempt_no),
  UNIQUE (challenge_nonce_hash)
);

CREATE TABLE rating_events (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  battle_id      UUID NOT NULL REFERENCES battles(id),
  user_id        UUID NOT NULL REFERENCES users(id),
  rating_before  INTEGER NOT NULL,
  rating_after   INTEGER NOT NULL,
  delta          INTEGER NOT NULL,
  result         TEXT NOT NULL CHECK (result IN ('WIN','LOSS','DRAW')),
  k_factor       INTEGER NOT NULL,
  rating_rules_version TEXT NOT NULL,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (battle_id, user_id)
);

CREATE TABLE security_events (
  id         BIGSERIAL PRIMARY KEY,
  user_id    UUID REFERENCES users(id),
  battle_id  UUID REFERENCES battles(id),
  code       TEXT NOT NULL,
  details    JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 3D-аватары (ERD); API загрузки GLB — следующий этап, таблицы заложены заранее.
CREATE TABLE avatars_3d (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id               UUID NOT NULL REFERENCES users(id),
  version               INTEGER NOT NULL,
  source_type           TEXT NOT NULL DEFAULT 'UPLOAD',
  status                TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN
    ('DRAFT','UPLOADING','VALIDATING','READY_FOR_PREVIEW','PUBLISHED','UNPUBLISHED','FAILED','DELETED')),
  public_avatar_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  storage_key           TEXT,
  preview_key           TEXT,
  file_hash             TEXT,
  file_size             BIGINT,
  triangle_count        INTEGER,
  error_code            TEXT,
  published_at          TIMESTAMPTZ,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, version)
);

CREATE TABLE avatar_generation_jobs (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID NOT NULL REFERENCES users(id),
  avatar_id   UUID REFERENCES avatars_3d(id),
  provider    TEXT NOT NULL,
  status      TEXT NOT NULL,
  retry_count INTEGER NOT NULL DEFAULT 0,
  input_key   TEXT,
  output_key  TEXT,
  error_code  TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
