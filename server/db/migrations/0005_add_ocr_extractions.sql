CREATE TABLE "ocr_extractions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"submission_id" uuid NOT NULL,
	"file_id" uuid NOT NULL,
	"object_key" varchar(1024) NOT NULL,
	"text" text NOT NULL,
	"confidence" numeric(5, 2) NOT NULL,
	"engine" varchar(100) NOT NULL,
	"extracted_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ocr_extractions_object_key_unique" UNIQUE("object_key")
);
--> statement-breakpoint
ALTER TABLE "ocr_extractions" ADD CONSTRAINT "ocr_extractions_submission_id_submissions_id_fk" FOREIGN KEY ("submission_id") REFERENCES "public"."submissions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ocr_extractions" ADD CONSTRAINT "ocr_extractions_file_id_submission_files_id_fk" FOREIGN KEY ("file_id") REFERENCES "public"."submission_files"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "ocr_extractions_file_id_unique" ON "ocr_extractions" USING btree ("file_id");--> statement-breakpoint
CREATE INDEX "ocr_extractions_submission_id_idx" ON "ocr_extractions" USING btree ("submission_id");