CREATE TYPE "public"."ai_student_identification_decision" AS ENUM('auto_assigned', 'needs_confirmation', 'pending_created', 'pending_reused', 'no_name_found', 'teacher_confirmed', 'teacher_corrected');--> statement-breakpoint
CREATE TABLE "ai_student_identifications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"submission_id" uuid NOT NULL,
	"class_id" uuid NOT NULL,
	"extracted_name" varchar(100),
	"normalized_name" varchar(100),
	"matched_student_id" uuid,
	"pending_student_id" uuid,
	"previous_student_id" uuid,
	"actor_id" uuid,
	"decision" "ai_student_identification_decision" NOT NULL,
	"confidence" numeric(5, 2),
	"source" varchar(32),
	"provider" varchar(40),
	"model" varchar(80),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "ai_student_identifications" ADD CONSTRAINT "ai_student_identifications_submission_id_submissions_id_fk" FOREIGN KEY ("submission_id") REFERENCES "public"."submissions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_student_identifications" ADD CONSTRAINT "ai_student_identifications_class_id_classes_id_fk" FOREIGN KEY ("class_id") REFERENCES "public"."classes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_student_identifications" ADD CONSTRAINT "ai_student_identifications_matched_student_id_users_id_fk" FOREIGN KEY ("matched_student_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_student_identifications" ADD CONSTRAINT "ai_student_identifications_pending_student_id_pending_students_id_fk" FOREIGN KEY ("pending_student_id") REFERENCES "public"."pending_students"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_student_identifications" ADD CONSTRAINT "ai_student_identifications_previous_student_id_users_id_fk" FOREIGN KEY ("previous_student_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_student_identifications" ADD CONSTRAINT "ai_student_identifications_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ai_student_identifications_submission_id_idx" ON "ai_student_identifications" USING btree ("submission_id");--> statement-breakpoint
CREATE INDEX "ai_student_identifications_class_id_idx" ON "ai_student_identifications" USING btree ("class_id");