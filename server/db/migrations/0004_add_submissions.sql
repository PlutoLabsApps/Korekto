CREATE TYPE "public"."submission_rejection_code" AS ENUM('file_quality', 'wrong_assignment', 'evaluation');--> statement-breakpoint
CREATE TYPE "public"."submission_status" AS ENUM('uploaded', 'queued', 'processing', 'failed', 'needs_review', 'approved', 'rejected', 'published');--> statement-breakpoint
CREATE TABLE "submission_files" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"submission_id" uuid NOT NULL,
	"object_key" varchar(1024) NOT NULL,
	"original_filename" varchar(255) NOT NULL,
	"mime_type" varchar(100) NOT NULL,
	"size_bytes" integer NOT NULL,
	"sha256" varchar(64),
	"page_order" integer DEFAULT 1 NOT NULL,
	"confirmed_at" timestamp with time zone,
	"deleted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "submission_files_object_key_unique" UNIQUE("object_key"),
	CONSTRAINT "submission_files_size_bytes_positive" CHECK ("submission_files"."size_bytes" > 0),
	CONSTRAINT "submission_files_confirmed_requires_sha256" CHECK ("submission_files"."confirmed_at" IS NULL OR "submission_files"."sha256" IS NOT NULL)
);
--> statement-breakpoint
CREATE TABLE "submissions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"assignment_id" uuid NOT NULL,
	"student_id" uuid,
	"uploaded_by_id" uuid NOT NULL,
	"status" "submission_status" DEFAULT 'uploaded' NOT NULL,
	"rejection_code" "submission_rejection_code",
	"rejection_reason" text,
	"approved_by_id" uuid,
	"approved_at" timestamp with time zone,
	"published_by_id" uuid,
	"published_at" timestamp with time zone,
	"publication_version" integer DEFAULT 0 NOT NULL,
	"retention_expires_at" timestamp with time zone,
	"deleted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "submission_files" ADD CONSTRAINT "submission_files_submission_id_submissions_id_fk" FOREIGN KEY ("submission_id") REFERENCES "public"."submissions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "submissions" ADD CONSTRAINT "submissions_assignment_id_assignments_id_fk" FOREIGN KEY ("assignment_id") REFERENCES "public"."assignments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "submissions" ADD CONSTRAINT "submissions_student_id_users_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "submissions" ADD CONSTRAINT "submissions_uploaded_by_id_users_id_fk" FOREIGN KEY ("uploaded_by_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "submissions" ADD CONSTRAINT "submissions_approved_by_id_users_id_fk" FOREIGN KEY ("approved_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "submissions" ADD CONSTRAINT "submissions_published_by_id_users_id_fk" FOREIGN KEY ("published_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "submission_files_submission_id_page_order_idx" ON "submission_files" USING btree ("submission_id","page_order");--> statement-breakpoint
CREATE INDEX "submissions_assignment_id_status_idx" ON "submissions" USING btree ("assignment_id","status");--> statement-breakpoint
CREATE INDEX "submissions_student_id_status_idx" ON "submissions" USING btree ("student_id","status");--> statement-breakpoint
CREATE INDEX "submissions_retention_expires_at_idx" ON "submissions" USING btree ("retention_expires_at");--> statement-breakpoint
CREATE UNIQUE INDEX "submissions_assignment_id_student_id_active_idx" ON "submissions" USING btree ("assignment_id","student_id") WHERE "submissions"."student_id" IS NOT NULL AND "submissions"."deleted_at" IS NULL;
