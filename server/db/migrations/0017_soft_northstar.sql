ALTER TABLE "evaluation_history" DROP CONSTRAINT "evaluation_history_submission_id_submissions_id_fk";
--> statement-breakpoint
ALTER TABLE "evaluation_history" ADD CONSTRAINT "evaluation_history_submission_id_submissions_id_fk" FOREIGN KEY ("submission_id") REFERENCES "public"."submissions"("id") ON DELETE restrict ON UPDATE no action;