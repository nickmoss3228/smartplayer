CREATE TABLE "test_attempt" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"level" text NOT NULL,
	"status" text DEFAULT 'in_progress' NOT NULL,
	"plan" jsonb NOT NULL,
	"plays" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"answers" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"score" integer,
	"max_score" integer,
	"passed" boolean,
	"timed_out" boolean DEFAULT false NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deadline_at" timestamp with time zone NOT NULL,
	"submitted_at" timestamp with time zone,
	CONSTRAINT "test_attempt_level_valid" CHECK (level IN ('A1', 'A2', 'B1', 'B2', 'C1')),
	CONSTRAINT "test_attempt_status_valid" CHECK (status IN ('in_progress', 'submitted'))
);
--> statement-breakpoint
CREATE TABLE "test_item_seen" (
	"user_id" uuid NOT NULL,
	"item_id" uuid NOT NULL,
	"attempt_id" uuid NOT NULL,
	"seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "test_item_seen_user_id_item_id_pk" PRIMARY KEY("user_id","item_id")
);
--> statement-breakpoint
ALTER TABLE "test_attempt" ADD CONSTRAINT "test_attempt_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "test_item_seen" ADD CONSTRAINT "test_item_seen_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "test_item_seen" ADD CONSTRAINT "test_item_seen_item_id_test_item_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."test_item"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "test_item_seen" ADD CONSTRAINT "test_item_seen_attempt_id_test_attempt_id_fk" FOREIGN KEY ("attempt_id") REFERENCES "public"."test_attempt"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "test_attempt_one_open_key" ON "test_attempt" USING btree ("user_id") WHERE status = 'in_progress';--> statement-breakpoint
CREATE INDEX "test_attempt_user_level_idx" ON "test_attempt" USING btree ("user_id","level","submitted_at");