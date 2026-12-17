CREATE TABLE "part_phrases" (
	"difficulty" text NOT NULL,
	"story_id" text NOT NULL,
	"part_number" integer NOT NULL,
	"phrases" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "part_phrases_difficulty_story_id_part_number_pk" PRIMARY KEY("difficulty","story_id","part_number"),
	CONSTRAINT "part_phrases_difficulty_valid" CHECK (difficulty IN ('easy', 'medium', 'hard'))
);
--> statement-breakpoint
ALTER TABLE "user_learned_word" ADD COLUMN "review_stage" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "user_learned_word" ADD COLUMN "next_review_at" timestamp with time zone DEFAULT now() + interval '1 day';--> statement-breakpoint
ALTER TABLE "user_learned_word" ADD COLUMN "reviewed_at" timestamp with time zone;--> statement-breakpoint
CREATE INDEX "user_learned_word_due_idx" ON "user_learned_word" USING btree ("user_id","next_review_at");--> statement-breakpoint
ALTER TABLE "user_learned_word" ADD CONSTRAINT "user_learned_word_stage_range" CHECK ("user_learned_word"."review_stage" BETWEEN 0 AND 3);--> statement-breakpoint
-- Spaced repetition for the копилка (helpers/vocabReview.js). Words learned
-- before this migration get their first review spread over the next week
-- instead of all at once tomorrow: a learner with hundreds of words would
-- otherwise open the app to a wall of due reviews. The spread is by the word's
-- age order per user, so it is stable if the statement runs twice.
WITH ranked AS (
  SELECT user_id, word,
         row_number() OVER (PARTITION BY user_id ORDER BY learned_at, word) AS n
  FROM user_learned_word
)
UPDATE user_learned_word w
SET next_review_at = date_trunc('hour', now()) + interval '1 day' + ((ranked.n - 1) % 7) * interval '1 day'
FROM ranked
WHERE w.user_id = ranked.user_id AND w.word = ranked.word AND w.review_stage = 0 AND w.reviewed_at IS NULL;
