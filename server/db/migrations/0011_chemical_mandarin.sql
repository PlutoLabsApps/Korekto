ALTER TABLE "published_criterion_evaluations" ADD COLUMN "name" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "published_criterion_evaluations" ADD COLUMN "max_points" numeric(6, 2) DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "published_evaluations" ADD COLUMN "max_points" numeric(6, 2) DEFAULT 0 NOT NULL;