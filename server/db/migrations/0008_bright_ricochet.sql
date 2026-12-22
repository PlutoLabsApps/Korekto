CREATE TYPE "public"."pending_student_status" AS ENUM('pending', 'linked', 'removed');--> statement-breakpoint
CREATE TABLE "pending_students" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"class_id" uuid NOT NULL,
	"name" varchar(100) NOT NULL,
	"status" "pending_student_status" DEFAULT 'pending' NOT NULL,
	"linked_student_id" uuid,
	"linked_member_id" uuid,
	"linked_by_id" uuid,
	"linked_at" timestamp with time zone,
	"removed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "pending_students" ADD CONSTRAINT "pending_students_class_id_classes_id_fk" FOREIGN KEY ("class_id") REFERENCES "public"."classes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pending_students" ADD CONSTRAINT "pending_students_linked_student_id_users_id_fk" FOREIGN KEY ("linked_student_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pending_students" ADD CONSTRAINT "pending_students_linked_member_id_class_members_id_fk" FOREIGN KEY ("linked_member_id") REFERENCES "public"."class_members"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pending_students" ADD CONSTRAINT "pending_students_linked_by_id_users_id_fk" FOREIGN KEY ("linked_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "pending_students_class_id_name_pending_idx" ON "pending_students" USING btree ("class_id",lower("name")) WHERE "pending_students"."status" = 'pending';--> statement-breakpoint
CREATE INDEX "pending_students_class_id_status_idx" ON "pending_students" USING btree ("class_id","status");