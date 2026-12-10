CREATE TYPE "public"."totw_decision_method" AS ENUM('voted', 'sole_candidate', 'random_fallback');--> statement-breakpoint
CREATE TABLE "totw_vote" (
	"week_start" date NOT NULL,
	"voter_id" uuid NOT NULL,
	"rank" smallint NOT NULL,
	"toast_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "totw_vote_week_start_voter_id_rank_pk" PRIMARY KEY("week_start","voter_id","rank"),
	CONSTRAINT "totw_vote_monday" CHECK (extract(isodow from "totw_vote"."week_start") = 1),
	CONSTRAINT "totw_vote_rank_range" CHECK ("totw_vote"."rank" BETWEEN 1 AND 3)
);
--> statement-breakpoint
CREATE TABLE "totw_vote_email_log" (
	"week_start" date NOT NULL,
	"user_id" uuid NOT NULL,
	"sent_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "totw_vote_email_log_week_start_user_id_pk" PRIMARY KEY("week_start","user_id"),
	CONSTRAINT "totw_vote_email_log_monday" CHECK (extract(isodow from "totw_vote_email_log"."week_start") = 1)
);
--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN "totw_vote_email" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "toast_of_the_week" ADD COLUMN "decision_method" "totw_decision_method";--> statement-breakpoint
ALTER TABLE "toast_of_the_week" ADD COLUMN "winning_points" integer;--> statement-breakpoint
ALTER TABLE "toast_of_the_week" ADD COLUMN "voter_count" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "totw_vote" ADD CONSTRAINT "totw_vote_voter_id_user_id_fk" FOREIGN KEY ("voter_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "totw_vote" ADD CONSTRAINT "totw_vote_toast_id_toast_id_fk" FOREIGN KEY ("toast_id") REFERENCES "public"."toast"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "totw_vote_email_log" ADD CONSTRAINT "totw_vote_email_log_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "totw_vote_week_voter_toast_idx" ON "totw_vote" USING btree ("week_start","voter_id","toast_id");--> statement-breakpoint
CREATE INDEX "totw_vote_week_toast_idx" ON "totw_vote" USING btree ("week_start","toast_id");