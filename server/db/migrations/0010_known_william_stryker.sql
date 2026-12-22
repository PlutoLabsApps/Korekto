CREATE TYPE "public"."appeal_status" AS ENUM('open', 'under_review', 'accepted', 'dismissed');--> statement-breakpoint
CREATE TABLE "appeals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"submission_id" uuid NOT NULL,
	"student_id" uuid NOT NULL,
	"status" "appeal_status" DEFAULT 'open' NOT NULL,
	"reason" text NOT NULL,
	"teacher_response" text,
	"resolved_by_id" uuid,
	"resolved_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "published_criterion_evaluations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"published_evaluation_id" uuid NOT NULL,
	"criterion_id" uuid NOT NULL,
	"points" numeric(6, 2) NOT NULL,
	"feedback" text DEFAULT '' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "published_evaluations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"submission_id" uuid NOT NULL,
	"publication_version" integer NOT NULL,
	"recognized_text" text DEFAULT '' NOT NULL,
	"overall_feedback" text DEFAULT '' NOT NULL,
	"total_points" numeric(6, 2) NOT NULL,
	"published_by_id" uuid,
	"published_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "appeals" ADD CONSTRAINT "appeals_submission_id_submissions_id_fk" FOREIGN KEY ("submission_id") REFERENCES "public"."submissions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "appeals" ADD CONSTRAINT "appeals_student_id_users_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "appeals" ADD CONSTRAINT "appeals_resolved_by_id_users_id_fk" FOREIGN KEY ("resolved_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "published_criterion_evaluations" ADD CONSTRAINT "published_criterion_evaluations_published_evaluation_id_published_evaluations_id_fk" FOREIGN KEY ("published_evaluation_id") REFERENCES "public"."published_evaluations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "published_criterion_evaluations" ADD CONSTRAINT "published_criterion_evaluations_criterion_id_assignment_criteria_id_fk" FOREIGN KEY ("criterion_id") REFERENCES "public"."assignment_criteria"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "published_evaluations" ADD CONSTRAINT "published_evaluations_submission_id_submissions_id_fk" FOREIGN KEY ("submission_id") REFERENCES "public"."submissions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "published_evaluations" ADD CONSTRAINT "published_evaluations_published_by_id_users_id_fk" FOREIGN KEY ("published_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "appeals_submission_id_idx" ON "appeals" USING btree ("submission_id");--> statement-breakpoint
CREATE INDEX "appeals_student_id_status_idx" ON "appeals" USING btree ("student_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "published_criterion_evaluations_published_evaluation_id_criterion_id_idx" ON "published_criterion_evaluations" USING btree ("published_evaluation_id","criterion_id");--> statement-breakpoint
CREATE UNIQUE INDEX "published_evaluations_submission_id_publication_version_idx" ON "published_evaluations" USING btree ("submission_id","publication_version");--> statement-breakpoint
CREATE INDEX "published_evaluations_submission_id_published_at_idx" ON "published_evaluations" USING btree ("submission_id","published_at");