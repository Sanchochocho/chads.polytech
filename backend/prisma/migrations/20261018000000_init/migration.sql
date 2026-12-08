CREATE TYPE "BattleStatus" AS ENUM ('PENDING','ACCEPTED','WAITING','ACTIVE','EVALUATING','COMPLETED','DECLINED','EXPIRED','CANCELLED','FAILED');
CREATE TYPE "ResultType" AS ENUM ('WIN','DRAW','NO_RATING');
CREATE TYPE "EvaluationStatus" AS ENUM ('SUCCEEDED','FAILED');

CREATE TABLE "users" (
  "id" UUID NOT NULL, "username" VARCHAR(24) NOT NULL, "email" VARCHAR(254) NOT NULL,
  "password_hash" TEXT NOT NULL, "group_name" VARCHAR(80) NOT NULL,
  "avatar_url" TEXT, "model_url" TEXT, "rating" INTEGER NOT NULL DEFAULT 1000,
  "is_adult_confirmed" BOOLEAN NOT NULL DEFAULT false, "wins" INTEGER NOT NULL DEFAULT 0,
  "losses" INTEGER NOT NULL DEFAULT 0, "draws" INTEGER NOT NULL DEFAULT 0,
  "battles_played" INTEGER NOT NULL DEFAULT 0,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "users_username_key" ON "users"("username");
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");
CREATE INDEX "users_rating_wins_created_at_idx" ON "users"("rating" DESC, "wins" DESC, "created_at" ASC);

CREATE TABLE "sessions" (
  "id" UUID NOT NULL, "token_hash" VARCHAR(64) NOT NULL, "user_id" UUID NOT NULL,
  "expires_at" TIMESTAMPTZ(6) NOT NULL, "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "sessions_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "sessions_token_hash_key" ON "sessions"("token_hash");
CREATE INDEX "sessions_user_id_expires_at_idx" ON "sessions"("user_id", "expires_at");
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "battles" (
  "id" UUID NOT NULL, "challenger_id" UUID NOT NULL, "opponent_id" UUID NOT NULL,
  "status" "BattleStatus" NOT NULL DEFAULT 'PENDING', "ai_enabled" BOOLEAN NOT NULL DEFAULT false,
  "challenger_ai_consent" BOOLEAN NOT NULL DEFAULT false, "opponent_ai_consent" BOOLEAN NOT NULL DEFAULT false,
  "challenger_consent_at" TIMESTAMPTZ(6), "opponent_consent_at" TIMESTAMPTZ(6),
  "consent_version" VARCHAR(32), "winner_id" UUID, "result_type" "ResultType", "score_difference" INTEGER,
  "invitation_expires_at" TIMESTAMPTZ(6) NOT NULL, "started_at" TIMESTAMPTZ(6), "completed_at" TIMESTAMPTZ(6),
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "battles_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "battles_not_self_check" CHECK ("challenger_id" <> "opponent_id")
);
CREATE INDEX "battles_status_created_at_idx" ON "battles"("status", "created_at");
CREATE INDEX "battles_challenger_id_created_at_idx" ON "battles"("challenger_id", "created_at");
CREATE INDEX "battles_opponent_id_created_at_idx" ON "battles"("opponent_id", "created_at");
ALTER TABLE "battles" ADD CONSTRAINT "battles_challenger_id_fkey" FOREIGN KEY ("challenger_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "battles" ADD CONSTRAINT "battles_opponent_id_fkey" FOREIGN KEY ("opponent_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "battles" ADD CONSTRAINT "battles_winner_id_fkey" FOREIGN KEY ("winner_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE UNIQUE INDEX "battles_active_pair_key" ON "battles" (LEAST("challenger_id", "opponent_id"), GREATEST("challenger_id", "opponent_id")) WHERE "status" IN ('PENDING','ACCEPTED','WAITING','ACTIVE','EVALUATING');

CREATE TABLE "ai_evaluations" (
  "id" UUID NOT NULL, "battle_id" UUID NOT NULL, "user_id" UUID NOT NULL, "score" INTEGER,
  "breakdown" JSONB, "presentation_notes" TEXT, "provider" VARCHAR(80), "model" VARCHAR(120),
  "prompt_version" VARCHAR(40), "status" "EvaluationStatus" NOT NULL DEFAULT 'SUCCEEDED',
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ai_evaluations_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ai_evaluations_score_check" CHECK ("score" IS NULL OR ("score" >= 0 AND "score" <= 100))
);
CREATE UNIQUE INDEX "ai_evaluations_battle_id_user_id_key" ON "ai_evaluations"("battle_id", "user_id");
CREATE INDEX "ai_evaluations_user_id_created_at_idx" ON "ai_evaluations"("user_id", "created_at");
ALTER TABLE "ai_evaluations" ADD CONSTRAINT "ai_evaluations_battle_id_fkey" FOREIGN KEY ("battle_id") REFERENCES "battles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ai_evaluations" ADD CONSTRAINT "ai_evaluations_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "rating_events" (
  "id" UUID NOT NULL, "battle_id" UUID NOT NULL, "user_id" UUID NOT NULL,
  "old_rating" INTEGER NOT NULL, "new_rating" INTEGER NOT NULL, "delta" INTEGER NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "rating_events_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "rating_events_battle_id_user_id_key" ON "rating_events"("battle_id", "user_id");
CREATE INDEX "rating_events_user_id_created_at_idx" ON "rating_events"("user_id", "created_at");
ALTER TABLE "rating_events" ADD CONSTRAINT "rating_events_battle_id_fkey" FOREIGN KEY ("battle_id") REFERENCES "battles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "rating_events" ADD CONSTRAINT "rating_events_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
