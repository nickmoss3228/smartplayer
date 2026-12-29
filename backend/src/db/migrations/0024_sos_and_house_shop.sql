ALTER TABLE "part_listening" ADD COLUMN "sos_heard" integer[] DEFAULT '{}' NOT NULL;--> statement-breakpoint
ALTER TABLE "user_house" ADD COLUMN "owned_item_ids" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "user_house" ADD COLUMN "placed" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
-- Whoever already had a house was shown the big one: it stays theirs. Houses made after this start as the small cabin.
UPDATE "user_house" SET "owned_item_ids" = '{bigHouse}', "placed" = '{"home": "bigHouse"}'::jsonb;
