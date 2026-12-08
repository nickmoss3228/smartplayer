ALTER TABLE "users" DROP CONSTRAINT "users_bit_word_non_negative";--> statement-breakpoint
ALTER TABLE "users" DROP CONSTRAINT "users_bit_phrase_non_negative";--> statement-breakpoint
ALTER TABLE "users" DROP COLUMN "bit_word";--> statement-breakpoint
ALTER TABLE "users" DROP COLUMN "bit_phrase";