CREATE TABLE "user_house" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"layout" jsonb NOT NULL,
	"fed_through" date NOT NULL,
	"warm_through" date,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "user_penguin" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"look" jsonb NOT NULL,
	"owned_item_ids" text[] DEFAULT '{}'::text[] NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "cream" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "ice_cream" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "user_house" ADD CONSTRAINT "user_house_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_penguin" ADD CONSTRAINT "user_penguin_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_cream_non_negative" CHECK ("users"."cream" >= 0);--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_ice_cream_non_negative" CHECK ("users"."ice_cream" >= 0);--> statement-breakpoint
-- BitWord and BitPhrase become milk, 1:1 (the user's decision, 2026-12-06); 0015 drops their columns.
UPDATE "users" SET "bit_award" = "bit_award" + "bit_word" + "bit_phrase", "bit_word" = 0, "bit_phrase" = 0
  WHERE "bit_word" > 0 OR "bit_phrase" > 0;
