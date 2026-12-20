-- Convergent migration: the ai_grading tables may already exist from #15's
-- 0005_add_ai_grading (sibling branch / shared dev DB). Every object is guarded
-- so 0006 applies on a fresh chain, on a DB that already ran #15's 0005, and on
-- the integration chain where #15's 0005 runs first; the raw_payload column is
-- added last so it lands in all three worlds.
DO $$ BEGIN
	CREATE TYPE "public"."ai_grading_run_status" AS ENUM('succeeded', 'failed');
EXCEPTION
	WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "ai_criterion_suggestions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"run_id" uuid NOT NULL,
	"criterion_id" uuid NOT NULL,
	"suggested_points" numeric(6, 2) NOT NULL,
	"feedback" text DEFAULT '' NOT NULL,
	"uncertain" boolean DEFAULT false NOT NULL,
	"uncertainty_reason" text
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "ai_grading_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"submission_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"provider" varchar(40) NOT NULL,
	"model" varchar(80) NOT NULL,
	"status" "ai_grading_run_status" NOT NULL,
	"recognized_text" text DEFAULT '' NOT NULL,
	"overall_feedback" text DEFAULT '' NOT NULL,
	"prompt_tokens" integer DEFAULT 0 NOT NULL,
	"completion_tokens" integer DEFAULT 0 NOT NULL,
	"estimated_cost_cents" integer DEFAULT 0 NOT NULL,
	"raw_payload" text DEFAULT '' NOT NULL,
	"latency_ms" integer,
	"error_code" varchar(64),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
DO $$ BEGIN
	ALTER TABLE "ai_criterion_suggestions" ADD CONSTRAINT "ai_criterion_suggestions_run_id_ai_grading_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."ai_grading_runs"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
	WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
	ALTER TABLE "ai_criterion_suggestions" ADD CONSTRAINT "ai_criterion_suggestions_criterion_id_assignment_criteria_id_fk" FOREIGN KEY ("criterion_id") REFERENCES "public"."assignment_criteria"("id") ON DELETE restrict ON UPDATE no action;
EXCEPTION
	WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
	ALTER TABLE "ai_grading_runs" ADD CONSTRAINT "ai_grading_runs_submission_id_submissions_id_fk" FOREIGN KEY ("submission_id") REFERENCES "public"."submissions"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
	WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "ai_criterion_suggestions_run_id_criterion_id_idx" ON "ai_criterion_suggestions" USING btree ("run_id","criterion_id");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "ai_grading_runs_submission_id_version_idx" ON "ai_grading_runs" USING btree ("submission_id","version");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ai_grading_runs_created_at_idx" ON "ai_grading_runs" USING btree ("created_at");--> statement-breakpoint
ALTER TABLE "ai_grading_runs" ADD COLUMN IF NOT EXISTS "raw_payload" text DEFAULT '' NOT NULL;