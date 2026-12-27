CREATE TABLE "economy_settings" (
	"id" integer PRIMARY KEY DEFAULT 1 NOT NULL,
	"economy" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" text,
	CONSTRAINT "economy_settings_one_row" CHECK ("economy_settings"."id" = 1)
);
--> statement-breakpoint
CREATE TABLE "part_listening" (
	"user_id" uuid NOT NULL,
	"difficulty" text NOT NULL,
	"story_id" text NOT NULL,
	"part_number" integer NOT NULL,
	"full_listens" integer DEFAULT 0 NOT NULL,
	"heard" integer[] DEFAULT '{}' NOT NULL,
	"listen_xp" integer DEFAULT 0 NOT NULL,
	"best" integer[] DEFAULT '{}' NOT NULL,
	"recorded" integer[] DEFAULT '{}' NOT NULL,
	"full_recordings" integer DEFAULT 0 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "part_listening_pkey" PRIMARY KEY("user_id","difficulty","story_id","part_number")
);
--> statement-breakpoint
CREATE TABLE "reward_paid" (
	"user_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"difficulty" text NOT NULL,
	"story_id" text NOT NULL,
	"part_number" integer NOT NULL,
	"paid_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "reward_paid_pkey" PRIMARY KEY("user_id","kind","difficulty","story_id","part_number")
);
--> statement-breakpoint
CREATE TABLE "xp_day" (
	"user_id" uuid NOT NULL,
	"day" date NOT NULL,
	"source" text NOT NULL,
	"xp" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "xp_day_pkey" PRIMARY KEY("user_id","day","source"),
	CONSTRAINT "xp_day_source" CHECK ("xp_day"."source" in ('listening', 'words', 'quizzes', 'recording'))
);
--> statement-breakpoint
ALTER TABLE "user_house" ADD COLUMN "room_look" text DEFAULT 'classic' NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "xp" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
-- Accounts that exist now have not seen the note about the new levels (false);
-- every account made after this has nothing to be told (the default is true).
ALTER TABLE "users" ADD COLUMN "levels_note_seen" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ALTER COLUMN "levels_note_seen" SET DEFAULT true;--> statement-breakpoint
ALTER TABLE "part_listening" ADD CONSTRAINT "part_listening_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reward_paid" ADD CONSTRAINT "reward_paid_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "xp_day" ADD CONSTRAINT "xp_day_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;