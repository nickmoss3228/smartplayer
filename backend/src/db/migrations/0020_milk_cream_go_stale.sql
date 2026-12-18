CREATE TABLE "wallet_lot" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"currency" text NOT NULL,
	"amount" integer NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "wallet_lot_currency" CHECK ("wallet_lot"."currency" in ('bitAward', 'cream')),
	CONSTRAINT "wallet_lot_amount_positive" CHECK ("wallet_lot"."amount" > 0)
);
--> statement-breakpoint
ALTER TABLE "user_house" ADD COLUMN "treat_day" date;--> statement-breakpoint
ALTER TABLE "wallet_lot" ADD CONSTRAINT "wallet_lot_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "wallet_lot_user_expires_idx" ON "wallet_lot" USING btree ("user_id","currency","expires_at");--> statement-breakpoint
-- Ice cream is no longer kept (config/currency.js ICE_CREAM): each one held is
-- given back as the 5 cream it was churned from.
UPDATE "users" SET "cream" = "cream" + 5 * "ice_cream", "ice_cream" = 0 WHERE "ice_cream" > 0;--> statement-breakpoint
-- What everyone holds today becomes one fresh batch per currency, with a full
-- shelf life (milk 7 days, cream 30), so nobody loses anything on the day
-- staleness arrives.
INSERT INTO "wallet_lot" ("id", "user_id", "currency", "amount", "expires_at")
SELECT gen_random_uuid(), "id", 'bitAward', "bit_award", now() + interval '7 days' FROM "users" WHERE "bit_award" > 0;--> statement-breakpoint
INSERT INTO "wallet_lot" ("id", "user_id", "currency", "amount", "expires_at")
SELECT gen_random_uuid(), "id", 'cream', "cream", now() + interval '30 days' FROM "users" WHERE "cream" > 0;
