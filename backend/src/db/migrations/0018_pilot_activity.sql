CREATE TABLE "user_activity_day" (
	"user_id" uuid NOT NULL,
	"day" date NOT NULL,
	"heartbeats" integer DEFAULT 0 NOT NULL,
	"listening_seconds" integer DEFAULT 0 NOT NULL,
	"quiz_submissions" integer DEFAULT 0 NOT NULL,
	"parts_passed" integer DEFAULT 0 NOT NULL,
	"first_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_activity_day_pkey" PRIMARY KEY("user_id","day")
);
--> statement-breakpoint
ALTER TABLE "feedback" ADD COLUMN "user_id" uuid;--> statement-breakpoint
ALTER TABLE "feedback" ADD COLUMN "page" text;--> statement-breakpoint
ALTER TABLE "user_activity_day" ADD CONSTRAINT "user_activity_day_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "user_activity_day_day_idx" ON "user_activity_day" USING btree ("day");--> statement-breakpoint
ALTER TABLE "feedback" ADD CONSTRAINT "feedback_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;