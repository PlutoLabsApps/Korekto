CREATE TABLE "submission_criterion_evaluations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"evaluation_id" uuid NOT NULL,
	"criterion_id" uuid NOT NULL,
	"points" numeric(6, 2) NOT NULL,
	"feedback" text DEFAULT '' NOT NULL,
	"uncertain_resolved" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE TABLE "submission_evaluations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"submission_id" uuid NOT NULL,
	"source_ai_run_id" uuid,
	"recognized_text" text DEFAULT '' NOT NULL,
	"overall_feedback" text DEFAULT '' NOT NULL,
	"total_points" numeric(6, 2) DEFAULT 0 NOT NULL,
	"reviewed_by_id" uuid,
	"reviewed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "submission_evaluations_submission_id_unique" UNIQUE("submission_id")
);
--> statement-breakpoint
ALTER TABLE "published_evaluations" ADD COLUMN "source_evaluation_id" uuid;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "avatar_object_key" varchar(1024);--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "contact_info" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "bio" text;--> statement-breakpoint
ALTER TABLE "submission_criterion_evaluations" ADD CONSTRAINT "submission_criterion_evaluations_evaluation_id_submission_evaluations_id_fk" FOREIGN KEY ("evaluation_id") REFERENCES "public"."submission_evaluations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "submission_criterion_evaluations" ADD CONSTRAINT "submission_criterion_evaluations_criterion_id_assignment_criteria_id_fk" FOREIGN KEY ("criterion_id") REFERENCES "public"."assignment_criteria"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "submission_evaluations" ADD CONSTRAINT "submission_evaluations_submission_id_submissions_id_fk" FOREIGN KEY ("submission_id") REFERENCES "public"."submissions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "submission_evaluations" ADD CONSTRAINT "submission_evaluations_source_ai_run_id_ai_grading_runs_id_fk" FOREIGN KEY ("source_ai_run_id") REFERENCES "public"."ai_grading_runs"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "submission_evaluations" ADD CONSTRAINT "submission_evaluations_reviewed_by_id_users_id_fk" FOREIGN KEY ("reviewed_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "submission_criterion_evaluations_evaluation_id_criterion_id_idx" ON "submission_criterion_evaluations" USING btree ("evaluation_id","criterion_id");--> statement-breakpoint
CREATE INDEX "submission_evaluations_submission_id_idx" ON "submission_evaluations" USING btree ("submission_id");--> statement-breakpoint
ALTER TABLE "published_evaluations" ADD CONSTRAINT "published_evaluations_source_evaluation_id_submission_evaluations_id_fk" FOREIGN KEY ("source_evaluation_id") REFERENCES "public"."submission_evaluations"("id") ON DELETE restrict ON UPDATE no action;