CREATE TABLE "test_item" (
	"id" uuid PRIMARY KEY NOT NULL,
	"level" text NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"source" text DEFAULT 'manual' NOT NULL,
	"title" text DEFAULT '' NOT NULL,
	"genre" text DEFAULT 'dialogue' NOT NULL,
	"topic" text DEFAULT '' NOT NULL,
	"script" text DEFAULT '' NOT NULL,
	"audio_key" text,
	"duration_seconds" double precision,
	"tasks" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"generator" jsonb,
	"checks" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"approved_at" timestamp with time zone,
	"approved_by" text,
	CONSTRAINT "test_item_level_valid" CHECK (level IN ('A1', 'A2', 'B1', 'B2', 'C1')),
	CONSTRAINT "test_item_status_valid" CHECK (status IN ('draft', 'approved', 'retired')),
	CONSTRAINT "test_item_source_valid" CHECK (source IN ('manual', 'generated')),
	CONSTRAINT "test_item_genre_valid" CHECK (genre IN ('dialogue', 'monologue', 'announcement', 'interview', 'story')),
	CONSTRAINT "test_item_approved_has_audio" CHECK ("test_item"."status" <> 'approved' OR ("test_item"."audio_key" IS NOT NULL AND "test_item"."duration_seconds" IS NOT NULL))
);
--> statement-breakpoint
CREATE INDEX "test_item_level_status_idx" ON "test_item" USING btree ("level","status");