CREATE TYPE "public"."visual_review_decision" AS ENUM('approved', 'rejected', 'needs_changes');--> statement-breakpoint
CREATE TYPE "public"."visual_review_run_source" AS ENUM('ci', 'manual', 'import');--> statement-breakpoint
CREATE TABLE "visual_review_approvals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"screenshot_id" uuid NOT NULL,
	"run_id" uuid NOT NULL,
	"actor_id" uuid,
	"decision" "visual_review_decision" NOT NULL,
	"reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "visual_review_comparisons" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"baseline_screenshot_id" uuid NOT NULL,
	"candidate_screenshot_id" uuid NOT NULL,
	"differing_pixels" integer NOT NULL,
	"diff_ratio" numeric(8, 6) NOT NULL,
	"width" integer NOT NULL,
	"height" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "visual_review_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"label" varchar(200) NOT NULL,
	"commit_sha" varchar(64),
	"source" "visual_review_run_source" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "visual_review_screenshots" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"run_id" uuid NOT NULL,
	"test_id" varchar(200) NOT NULL,
	"object_key" varchar(1024) NOT NULL,
	"sha256" varchar(64),
	"size_bytes" integer,
	"width" integer,
	"height" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "visual_review_approvals" ADD CONSTRAINT "visual_review_approvals_screenshot_id_visual_review_screenshots_id_fk" FOREIGN KEY ("screenshot_id") REFERENCES "public"."visual_review_screenshots"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "visual_review_approvals" ADD CONSTRAINT "visual_review_approvals_run_id_visual_review_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."visual_review_runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "visual_review_approvals" ADD CONSTRAINT "visual_review_approvals_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "visual_review_comparisons" ADD CONSTRAINT "visual_review_comparisons_baseline_screenshot_id_visual_review_screenshots_id_fk" FOREIGN KEY ("baseline_screenshot_id") REFERENCES "public"."visual_review_screenshots"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "visual_review_comparisons" ADD CONSTRAINT "visual_review_comparisons_candidate_screenshot_id_visual_review_screenshots_id_fk" FOREIGN KEY ("candidate_screenshot_id") REFERENCES "public"."visual_review_screenshots"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "visual_review_screenshots" ADD CONSTRAINT "visual_review_screenshots_run_id_visual_review_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."visual_review_runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "visual_review_approvals_screenshot_id_created_at_idx" ON "visual_review_approvals" USING btree ("screenshot_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "visual_review_comparisons_baseline_candidate_idx" ON "visual_review_comparisons" USING btree ("baseline_screenshot_id","candidate_screenshot_id");--> statement-breakpoint
CREATE INDEX "visual_review_runs_created_at_idx" ON "visual_review_runs" USING btree ("created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "visual_review_screenshots_run_id_test_id_idx" ON "visual_review_screenshots" USING btree ("run_id","test_id");--> statement-breakpoint
CREATE INDEX "visual_review_screenshots_test_id_idx" ON "visual_review_screenshots" USING btree ("test_id");