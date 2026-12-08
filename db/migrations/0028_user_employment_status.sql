CREATE TYPE "public"."user_employment_status" AS ENUM('active', 'on_leave', 'inactive');--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN "employment_status" "user_employment_status" DEFAULT 'active' NOT NULL;--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN "leave_ends_on" date;