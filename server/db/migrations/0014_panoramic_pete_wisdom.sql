ALTER TABLE "visual_review_approvals" DROP CONSTRAINT "visual_review_approvals_screenshot_id_visual_review_screenshots_id_fk";
--> statement-breakpoint
ALTER TABLE "visual_review_approvals" DROP CONSTRAINT "visual_review_approvals_run_id_visual_review_runs_id_fk";
--> statement-breakpoint
ALTER TABLE "visual_review_approvals" ALTER COLUMN "screenshot_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "visual_review_approvals" ALTER COLUMN "run_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "visual_review_approvals" ADD CONSTRAINT "visual_review_approvals_screenshot_id_visual_review_screenshots_id_fk" FOREIGN KEY ("screenshot_id") REFERENCES "public"."visual_review_screenshots"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "visual_review_approvals" ADD CONSTRAINT "visual_review_approvals_run_id_visual_review_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."visual_review_runs"("id") ON DELETE set null ON UPDATE no action;