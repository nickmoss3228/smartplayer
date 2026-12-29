// db/schema.ts
//
// The Postgres schema, and the source of truth for it — `drizzle-kit generate`
// derives the SQL migrations from this file, so nothing here is documentation
// of a schema that lives elsewhere. Change this, generate, review the SQL.
//
// ── How the document model was translated ──────────────────────────────────
//
// Three rules, applied consistently:
//
//   1. A nested object with a FIXED set of keys becomes flat columns with a
//      prefix (`wallet.bitAward` -> `bit_award`). The keys are known at compile
//      time, so a jsonb blob would only hide them from constraints and indexes.
//
//   2. An array of subdocuments becomes a CHILD TABLE whenever anything ever
//      addresses one element (sessions by jti, entitlements by sku).
//
//   3. A structure only ever read and written WHOLE stays jsonb
//      (`part_markers.time_markers`, `recent_ip_prefixes`). Exploding those
//      into rows buys constraints nobody would use and costs a join per read.
//
// The User document's own comments argue for embedding sessions and
// entitlements because "authenticateToken already loads this document on every
// request, so checking a session here costs zero extra queries". That argument
// survives the move intact: a LEFT JOIN is still one round trip. What it does
// not survive is the positional-`$` update — see repos/sessions.repo.ts.

import type { Economy } from "../api/economyMath.js";
import type { Placed } from "../api/houseShop.js";
import { sql } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import {
  boolean,
  check,
  date,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

// ── Shared column helpers ───────────────────────────────────────────────────

/**
 * Every primary key in this schema. Minted app-side by db/ids.ts, not by a
 * column default — see that file for why.
 */
const id = () => uuid();

/** A foreign key pointing at one of those. */
const fk = (name: string) => uuid(name);

/**
 * timestamptz everywhere, never bare `timestamp`.
 *
 * Mongo stores dates as UTC instants. A Postgres `timestamp` has no zone and
 * would silently reinterpret those as local time on any server whose TZ is not
 * UTC — the VM's is not guaranteed to be. `mode: "date"` keeps the driver
 * handing back JS Date objects, which is what every caller already expects.
 */
const ts = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });

const DIFFICULTIES = ["easy", "medium", "hard"] as const;
export type Difficulty = (typeof DIFFICULTIES)[number];

/** Mirrors TIER_ORDER in config/achievements.js. */
const TIERS = ["bronze", "silver", "gold", "platinum", "crown"] as const;

/** Mirror ENGLISH_LEVELS / LISTENING_EXPERIENCES in config/onboarding.js. */
const ENGLISH_LEVELS = ["beginner", "elementary", "intermediate", "upper_intermediate", "advanced"] as const;
const LISTENING_EXPERIENCES = ["none", "subtitles", "no_subtitles", "courses", "immersion"] as const;

const quoted = (values: readonly string[]) => values.map((v) => `'${v}'`).join(", ");

/** `CHECK (col IS NULL OR col IN (...))` — a Mongoose enum on a nullable field. */
const oneOf = (column: string, values: readonly string[]) =>
  sql.raw(`${column} IS NULL OR ${column} IN (${quoted(values)})`);

/** `CHECK (col IN (...))` — a Mongoose enum on a required field. */
const oneOfRequired = (column: string, values: readonly string[]) =>
  sql.raw(`${column} IN (${quoted(values)})`);

// ── users ───────────────────────────────────────────────────────────────────

export const users = pgTable(
  "users",
  {
    id: id().primaryKey(),

    username: text().notNull(),
    // Nullable, and unique. Mongo needed `sparse: true` to allow many docs
    // without an email; Postgres already treats NULLs as distinct in a unique
    // index, so the sparse half of that index simply disappears.
    email: text(),
    password: text().notNull(),
    phoneNumber: text("phone_number"),

    isPhoneVerified: boolean("is_phone_verified").notNull().default(false),
    pendingRegistration: boolean("pending_registration").notNull().default(false),
    banned: boolean().notNull().default(false),

    // ── 152-ФЗ consent ──
    // All three nullable, and that is the design. An account created before
    // this was recorded has NULL here, which is the honest answer; a default
    // would be a claim that somebody consented.
    legalConsentVersion: text("legal_consent_version"),
    legalConsentTermsAcceptedAt: ts("legal_consent_terms_accepted_at"),
    legalConsentDataAcceptedAt: ts("legal_consent_data_accepted_at"),

    // ── phone verification (short-lived, cleared on success) ──
    phoneVerificationCodeHash: text("phone_verification_code_hash"),
    phoneVerificationExpires: ts("phone_verification_expires"),
    phoneVerificationAttempts: integer("phone_verification_attempts").notNull().default(0),
    phoneVerificationLastSentAt: ts("phone_verification_last_sent_at"),
    phoneVerificationTicketHash: text("phone_verification_ticket_hash"),
    phoneVerificationTicketExpires: ts("phone_verification_ticket_expires"),

    passwordResetToken: text("password_reset_token"),
    passwordResetExpires: ts("password_reset_expires"),
    // Set by a change from the Dashboard and by a completed reset. NULL means
    // "not changed since this was recorded", not "never changed" — accounts
    // older than the column have no honest value to put here.
    passwordChangedAt: ts("password_changed_at"),

    // ── onboarding (the /welcome flow) ──
    // The two answers are the student's own words about themselves, NULL
    // until given. onboarded_at NULL means "has not been through the flow
    // yet" and is what sends a signed-in user to /welcome — new sign-ups and
    // accounts older than the column alike (deliberately NOT backfilled; see
    // migration 0007). A restart (Dashboard, or admin) clears all three.
    onboardingEnglishLevel: text("onboarding_english_level"),
    onboardingListeningExperience: text("onboarding_listening_experience"),
    onboardedAt: ts("onboarded_at"),

    createdAt: ts("created_at").notNull().defaultNow(),
    lastActiveAt: ts("last_active_at").notNull().defaultNow(),

    // Superseded by the character_* columns below but still read in places.
    avatar: text().notNull().default("cat"),
    nickname: text(),

    totalListeningSeconds: integer("total_listening_seconds").notNull().default(0),

    // ── wallet ──
    // Three columns rather than a (currency, amount) child table: the set is
    // closed, named in config/currency.js, and every read wants all three.
    //
    // The CHECKs are NEW. Mongo had nothing stopping a balance going negative;
    // the conditional-decrement in spendCurrency.js was the only guard, and a
    // guard living entirely in application code is one deploy from being wrong.
    //
    // Two currencies (config/currency.js): milk is earned for everything;
    // cream is churned from milk and paid for a few bigger achievements. Both
    // are kept in dated batches too (wallet_lot) and go stale.
    // ice_cream is no longer used (migration 0020 turned it into cream); it
    // stays until a later migration drops it, so a deploy in progress never
    // meets a missing column.
    // Milk keeps its historical column name, bit_award, and key, bitAward.
    // BitWord and BitPhrase were folded into it (migration 0014).
    bitAward: integer("bit_award").notNull().default(0),
    cream: integer("cream").notNull().default(0),
    iceCream: integer("ice_cream").notNull().default(0),

    // ── experience ──
    // The running total every level is worked out from (api/economyMath.ts);
    // xp_day holds the same XP split by day and source. levels_note_seen is
    // false only for accounts older than the 12 levels, who are told once that
    // everyone starts them from zero.
    xp: integer().notNull().default(0),
    levelsNoteSeen: boolean("levels_note_seen").notNull().default(true),

    // ── streak ──
    streakCurrent: integer("streak_current").notNull().default(0),
    streakLongest: integer("streak_longest").notNull().default(0),
    // Was a "YYYY-MM-DD" string in Mongo. A real `date`: the streak logic does
    // date arithmetic, and doing that on strings works only by the accident of
    // ISO-8601 sorting lexicographically.
    streakLastSubmittedDate: date("streak_last_submitted_date"),

    // ── achievements ──
    // Five nullable tier columns. NULL means "not earned", as `default: null`
    // did. Constrained below to the five tiers in config/achievements.js.
    achievementListeningTime: text("achievement_listening_time"),
    achievementQuestionsAnswered: text("achievement_questions_answered"),
    achievementStudyStreak: text("achievement_study_streak"),
    achievementStoriesListened: text("achievement_stories_listened"),
    achievementWordsLearned: text("achievement_words_learned"),

    // ── character ──
    characterSkinTone: text("character_skin_tone").notNull().default("#f2c48d"),
    characterOwnedItemIds: text("character_owned_item_ids").array().notNull().default([]),
    characterEquippedHairstyle: text("character_equipped_hairstyle"),
    characterEquippedOutfit: text("character_equipped_outfit"),
    characterEquippedHat: text("character_equipped_hat"),
    // The character made in the dashboard's creator (config/characterLook.js):
    // ten fields, read and written whole, so jsonb. NULL means "never made
    // one" — the client then dresses them from the old item columns above.
    characterLook: jsonb("character_look").$type<Record<string, string>>(),

    // ── school (the live save) ──
    // text[] rather than a child table: a set of catalog slugs read whole on
    // every load and never joined — schoolCatalog.js is a code constant, not
    // a table.
    schoolOwnedRoomIds: text("school_owned_room_ids").array().notNull().default([]),
    schoolStage: integer("school_stage").notNull().default(0),
    // No DB defaults on these four: the values come from SCHOOL_LAYOUTS[0] and
    // friends in config/schoolCatalog.js, and copying a derived constant into
    // DDL means the two drift the first time the catalog is reordered. The repo
    // supplies them on insert; a miss is a loud NOT NULL violation rather than
    // a quietly wrong wallpaper.
    schoolLayoutId: text("school_layout_id").notNull(),
    schoolWallpaperId: text("school_wallpaper_id").notNull(),
    schoolFloorId: text("school_floor_id").notNull(),
    schoolVariantId: text("school_variant_id").notNull(),
    // Per-room overrides of the three look ids, keyed by room id and SPARSE: a
    // room appears only once changed, carrying only the fields changed. jsonb
    // because it is read and written whole and its keys are catalog room ids.
    schoolPresets: jsonb("school_presets")
      .$type<Record<string, Record<string, string>>>()
      .notNull()
      .default({}),
    // The payroll clock. NULL is meaningful — "never opened the school" — and
    // school.controller.js sets it on first read so a new player is not born in
    // arrears. Do not give it a default.
    schoolPayrollLastPaidAt: ts("school_payroll_last_paid_at"),
    // The outside of the building. `owned` lists the exterior styles bought
    // (EXTERIOR_STYLES in config/schoolCatalog.js); the three ids are what is
    // being worn, and NULL means the free default for that slot — the look
    // every school had before the exterior could change, so existing rows need
    // no backfill.
    schoolExteriorOwned: text("school_exterior_owned").array().notNull().default([]),
    schoolFacadeId: text("school_facade_id"),
    schoolRoofId: text("school_roof_id"),
    schoolTrimId: text("school_trim_id"),
    // The sign over the gate. NULL shows a localized default; checked by
    // cleanSchoolName because every visitor reads it.
    schoolName: text("school_name"),

    // The retired office-decorator save (`room`), still read and written by the
    // /progress/room/* endpoints. Whole-object jsonb, as in Mongo. NULL means
    // "never touched", and the user loader fills in the same defaults Mongoose
    // applied on read (config/roomLayout.js DEFAULT_PLACEMENT).
    room: jsonb("room").$type<Record<string, unknown>>(),

    // ── login signals (inputs to the admin sharing heuristic) ──
    blockedLoginCount: integer("blocked_login_count").notNull().default(0),
    lastBlockedAt: ts("last_blocked_at"),
    // jsonb, not a child table: capped at MAX_TRACKED_NETWORKS, rewritten
    // wholesale by recordNetwork(), never queried by element.
    recentIpPrefixes: jsonb("recent_ip_prefixes")
      .$type<{ prefix: string; firstSeenAt: string; lastSeenAt: string; count: number }[]>()
      .notNull()
      .default([]),
  },
  (t) => [
    uniqueIndex("users_username_key").on(t.username),
    uniqueIndex("users_email_key").on(t.email),
    uniqueIndex("users_phone_number_key").on(t.phoneNumber),

    check("users_bit_award_non_negative", sql`${t.bitAward} >= 0`),
    check("users_cream_non_negative", sql`${t.cream} >= 0`),
    check("users_ice_cream_non_negative", sql`${t.iceCream} >= 0`),
    check("users_school_stage_non_negative", sql`${t.schoolStage} >= 0`),

    check("users_ach_listening_time_tier", oneOf("achievement_listening_time", TIERS)),
    check("users_ach_questions_answered_tier", oneOf("achievement_questions_answered", TIERS)),
    check("users_ach_study_streak_tier", oneOf("achievement_study_streak", TIERS)),
    check("users_ach_stories_listened_tier", oneOf("achievement_stories_listened", TIERS)),
    check("users_ach_words_learned_tier", oneOf("achievement_words_learned", TIERS)),

    check("users_onboarding_english_level", oneOf("onboarding_english_level", ENGLISH_LEVELS)),
    check(
      "users_onboarding_listening_experience",
      oneOf("onboarding_listening_experience", LISTENING_EXPERIENCES),
    ),
  ],
);

// ── user_session ────────────────────────────────────────────────────────────
//
// Was `User.sessions[]`, capped at MAX_DEVICES. As a child table the 3-device
// cap becomes an ordinary DELETE of the least-recently-seen row instead of
// rebuilding and reassigning a whole array — which sessionStore.js has a long
// comment about getting wrong (an in-place subdocument edit that fails to mark
// the path dirty silently signs the user out).

export const userSession = pgTable(
  "user_session",
  {
    id: id().primaryKey(),
    userId: fk("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),

    // Matches the JWT's jti claim. Globally unique, not merely per user: this
    // is what authenticateToken looks a token up by.
    jti: text().notNull(),
    // Client-generated, from localStorage. Forgeable by design — this deters
    // password sharing, it is not a defence against the account's own owner.
    deviceId: text("device_id").notNull(),
    deviceLabel: text("device_label"),
    // /24 or /48 only, never a full address.
    ipPrefix: text("ip_prefix"),

    createdAt: ts("created_at").notNull().defaultNow(),
    lastSeenAt: ts("last_seen_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("user_session_jti_key").on(t.jti),
    // Signing in again on a known device reuses its slot rather than burning a
    // second one. In Mongo that was find-then-mutate in application code; here
    // it is simply an upsert target.
    uniqueIndex("user_session_user_device_key").on(t.userId, t.deviceId),
    // Serves the device-cap eviction: oldest-seen row for this user.
    index("user_session_user_last_seen_idx").on(t.userId, t.lastSeenAt),
  ],
);

// ── user_entitlement ────────────────────────────────────────────────────────
//
// Was `User.entitlements[]`. UNIQUE (user_id, sku) is the important part:
// "re-buying a dated pass EXTENDS the existing row rather than pushing a second
// one" is stated as an invariant in models/User.js and enforced today by three
// separately-guarded conditional writes in settlePayment.js. Here the database
// enforces it and those collapse into one ON CONFLICT.

export const userEntitlement = pgTable(
  "user_entitlement",
  {
    id: id().primaryKey(),
    userId: fk("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),

    // A SKU from config/priceCatalog.js — deliberately NOT constrained to the
    // current catalog. models/User.js requires that an entitlement naming a
    // withdrawn SKU grants nothing and does not throw; a CHECK or FK here would
    // turn that into a failed write instead.
    sku: text().notNull(),

    grantedAt: ts("granted_at").notNull().defaultNow(),
    // NULL = perpetual. A date = access ends AT it, not through it.
    expiresAt: ts("expires_at"),
    source: text().notNull().default("purchase"),

    // Which payment bought it: load-bearing, not decorative — it is both the
    // idempotency latch for the grant and the handle a refund revokes by.
    //
    // ON DELETE SET NULL, never CASCADE: deleting a ledger row must not
    // silently revoke access somebody paid for. Losing the provenance of an
    // entitlement is recoverable from the payment table; losing the
    // entitlement is a support ticket from a paying customer.
    //
    // Forward reference to a table declared further down this file. The thunk
    // is what makes that legal — it is not evaluated until the schema is built.
    paymentId: fk("payment_id").references((): AnyPgColumn => payment.id, {
      onDelete: "set null",
    }),
  },
  (t) => [
    uniqueIndex("user_entitlement_user_sku_key").on(t.userId, t.sku),
    // Answers "who owns pack-easy?" without a scan, as Mongo's
    // { "entitlements.sku": 1 } multikey index did.
    index("user_entitlement_sku_idx").on(t.sku),
    index("user_entitlement_payment_idx").on(t.paymentId),
    check("user_entitlement_source_valid", oneOfRequired("source", ["purchase", "admin", "promo"])),
  ],
);

// ── user_learned_word ───────────────────────────────────────────────────────
//
// Was `User.learnedWords: [String]`, an unbounded array mutated with $addToSet.
//
// A child table here is not tidiness, it is a correctness fix.
// progress.controller.js currently snapshots the array, diffs it in JS to find
// which words are new, then $addToSets — and mints BitWord from that diff. Two
// submissions racing can both see the same word as new and both pay for it.
// `INSERT ... ON CONFLICT DO NOTHING RETURNING word` returns exactly the rows
// it actually inserted, so the diff and the write stop being two separate steps.

export const userLearnedWord = pgTable(
  "user_learned_word",
  {
    userId: fk("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    // Lowercased audioKey. Matches story_part_vocab.audio_key, but no FK: the
    // bundled stories live in the frontend bundle and have no rows here at all
    // (config/vocabKeys.js is the server's snapshot of them).
    word: text().notNull(),
    learnedAt: ts("learned_at").notNull().defaultNow(),
    // Spaced repetition (helpers/vocabReview.js): a learned word comes back
    // after 1, 3 and 7 days. review_stage counts the reviews passed in a row
    // (0..3; 3 = mastered, never due again); next_review_at is when the next
    // one is due, null once mastered. A miss sends the word back to stage 0.
    reviewStage: integer("review_stage").notNull().default(0),
    nextReviewAt: ts("next_review_at").default(sql`now() + interval '1 day'`),
    reviewedAt: ts("reviewed_at"),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.word] }),
    index("user_learned_word_due_idx").on(t.userId, t.nextReviewAt),
    check("user_learned_word_stage_range", sql`${t.reviewStage} BETWEEN 0 AND 3`),
  ],
);

// ── user_vocab_bookmark ─────────────────────────────────────────────────────
//
// Words a student chose to come back to. Separate from user_learned_word: that
// set is words the student has PROVEN they know (the копилка, and what BitWord
// pays for); a bookmark is a wish, and a word can be in both. Keyed the same
// way — the lowercased audioKey, global across stories — so a bookmark made in
// one story shows wherever the word appears. Pays nothing, so no ledger.

export const userVocabBookmark = pgTable(
  "user_vocab_bookmark",
  {
    userId: fk("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    word: text().notNull(),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.word] })],
);

// ── user_golden_phrase ──────────────────────────────────────────────────────
//
// NO LONGER USED: golden phrases were removed when XP replaced milk for
// repeated sentences. The table stays until a later migration drops it, so a
// deploy in progress never meets a missing one.
//
// Golden phrases a student has found. Which
// segments are golden is decided by an HMAC, so nothing about them is stored
// until one is caught. The primary key makes each one pay once, ever: the
// INSERT ... ON CONFLICT DO NOTHING RETURNING is the check and the record in one
// statement, the same idiom as user_learned_word. found_at counts the day's
// catches for the daily cap. No FK to story: keyed like part_markers, by
// identity, so a reimported story keeps its found phrases.

export const userGoldenPhrase = pgTable(
  "user_golden_phrase",
  {
    userId: fk("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    difficulty: text().notNull(),
    storyId: text("story_id").notNull(),
    partNumber: integer("part_number").notNull(),
    segmentIndex: integer("segment_index").notNull(),
    foundAt: ts("found_at").notNull().defaultNow(),
  },
  (t) => [
    primaryKey({
      name: "user_golden_phrase_pkey",
      columns: [t.userId, t.difficulty, t.storyId, t.partNumber, t.segmentIndex],
    }),
    index("user_golden_phrase_user_found_idx").on(t.userId, t.foundAt),
  ],
);

// ── user_activity_day ───────────────────────────────────────────────────────
//
// One row per learner per Moscow calendar day on which they did anything.
// users.last_active_at is overwritten and users.total_listening_seconds is a
// single running total, so neither can answer "on how many different days did
// this person use the app" — the main engagement question of the pilot. This
// table can.
//
// Written best-effort from three places (helpers/activityDay.js): the heartbeat
// (the app was open), the listening-time sync (seconds added that day) and
// the quiz completion. A failed write here never fails the request it rides on.
//
// `day` is the Moscow date, the same day helpers/moscowDay.js gives the streak.

export const userActivityDay = pgTable(
  "user_activity_day",
  {
    userId: fk("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    day: date().notNull(),
    heartbeats: integer().notNull().default(0),
    listeningSeconds: integer("listening_seconds").notNull().default(0),
    quizSubmissions: integer("quiz_submissions").notNull().default(0),
    partsPassed: integer("parts_passed").notNull().default(0),
    firstSeenAt: ts("first_seen_at").notNull().defaultNow(),
    lastSeenAt: ts("last_seen_at").notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ name: "user_activity_day_pkey", columns: [t.userId, t.day] }),
    // Cohort reports read a date range across everyone.
    index("user_activity_day_day_idx").on(t.day),
  ],
);

// ── experience: listening, payouts, the economy's numbers ───────────────────
//
// One row per learner and part they have listened to. Sentences are the spaces
// between the part's markers, counted from 0. `heard` is the listen going on
// now; once it holds every sentence the listen is finished, full_listens goes
// up and it is emptied. `best` keeps the most repetitions of each sentence,
// ever: that is what colours it gold. No FK to story, like part_markers: a
// reimported story keeps what was heard.
export const partListening = pgTable(
  "part_listening",
  {
    userId: fk("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    difficulty: text().notNull(),
    storyId: text("story_id").notNull(),
    partNumber: integer("part_number").notNull(),
    fullListens: integer("full_listens").notNull().default(0),
    heard: integer().array().notNull().default([]),
    /** XP gathered in the listen going on now, for the finish window. */
    listenXp: integer("listen_xp").notNull().default(0),
    best: integer().array().notNull().default([]),
    // The same for recording: sentences said in the recording going on now,
    // and how many recordings were finished by listening back.
    recorded: integer().array().notNull().default([]),
    fullRecordings: integer("full_recordings").notNull().default(0),
    /** Sentences whose SOS clip was heard to its end. */
    sosHeard: integer("sos_heard").array().notNull().default([]),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ name: "part_listening_pkey", columns: [t.userId, t.difficulty, t.storyId, t.partNumber] }),
  ],
);

// What has been paid once and must never be paid again: the INSERT ... ON
// CONFLICT DO NOTHING RETURNING is the check and the record in one statement.
// `kind` is RewardKind in repos/experience.repo.ts; part_number is 0 for a
// reward that belongs to the whole story, and story_id "" for the account.
export const rewardPaid = pgTable(
  "reward_paid",
  {
    userId: fk("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    kind: text().notNull(),
    difficulty: text().notNull(),
    storyId: text("story_id").notNull(),
    partNumber: integer("part_number").notNull(),
    paidAt: ts("paid_at").notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ name: "reward_paid_pkey", columns: [t.userId, t.kind, t.difficulty, t.storyId, t.partNumber] }),
  ],
);

// XP by Moscow day and source: the profile's breakdown.
export const xpDay = pgTable(
  "xp_day",
  {
    userId: fk("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    day: date().notNull(),
    source: text().notNull(),
    xp: integer().notNull().default(0),
  },
  (t) => [
    primaryKey({ name: "xp_day_pkey", columns: [t.userId, t.day, t.source] }),
    check("xp_day_source", sql`${t.source} in ('listening', 'words', 'quizzes', 'recording')`),
  ],
);

// The numbers the admin panel's Experience tab saved: one row, or none while
// everything is at the defaults (api/economyMath.ts DEFAULT_ECONOMY).
export const economySettings = pgTable(
  "economy_settings",
  {
    id: integer().primaryKey().default(1),
    economy: jsonb().$type<Economy>().notNull(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
    updatedBy: text("updated_by"),
  },
  (t) => [check("economy_settings_one_row", sql`${t.id} = 1`)],
);

// ── wallet batches: milk and cream go stale ─────────────────────────────────
//
// Every amount of milk (currency "bitAward") or cream credited to a learner is
// one batch with the moment it goes stale (config/currency.js
// SHELF_LIFE_DAYS). users.bit_award and users.cream stay the balances every
// read and every conditional debit uses; they always equal the sum of the
// learner's batches once db/repos/wallet.repo.ts has swept the stale ones.
// A debit eats the batches that go stale soonest first.
export const walletLot = pgTable(
  "wallet_lot",
  {
    id: id().primaryKey(),
    userId: fk("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    currency: text().notNull(),
    amount: integer().notNull(),
    expiresAt: ts("expires_at").notNull(),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [
    index("wallet_lot_user_expires_idx").on(t.userId, t.currency, t.expiresAt),
    check("wallet_lot_currency", sql`${t.currency} in ('bitAward', 'cream')`),
    check("wallet_lot_amount_positive", sql`${t.amount} > 0`),
  ],
);

// ── the penguin's house ─────────────────────────────────────────────────────

/** One thing in the house: which catalog item, where on the floor grid, turned how many quarters. */
export interface HouseEntry {
  uid: string;
  itemId: string;
  x: number;
  z: number;
  rot: number;
}

// One row per learner, made the first time the house is read
// (controllers/house.controller.js). The layout is checked against
// config/houseCatalog.js on every write, so it is a small JSON document
// rather than a table of its own: it is only ever read and written whole.
export const userHouse = pgTable("user_house", {
  userId: fk("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  layout: jsonb().$type<HouseEntry[]>().notNull(),
  // The last Moscow day the penguin has had his milk for (helpers/penguinDrink.js).
  fedThrough: date("fed_through").notNull(),
  // The last Moscow day the fireplace keeps the house warm (it burns milk,
  // config/houseCatalog.js FIRE); null: never lit.
  warmThrough: date("warm_through"),
  // The last Moscow day he ate an ice cream (config/currency.js ICE_CREAM):
  // that day he is visibly happy. null: never.
  treatDay: date("treat_day"),
  // Milk given back for the furniture of the old 3D house when it was replaced
  // by the new room (migration 0016_furniture_refund), so the house can say
  // once where that milk came from. 0: nothing was refunded.
  furnitureRefund: integer("furniture_refund").notNull().default(0),
  // The colours of the room (config/unlocks.ts ROOM_LOOKS); levels open them.
  roomLook: text("room_look").notNull().default("classic"),
  // The home as bought in the shop (api/houseShop.ts): the item ids owned, and
  // which of them stands in each slot, the house he lives in among them.
  // Accounts that already had a house when the shop opened own "bigHouse",
  // the one they were shown until then (migration 0024).
  ownedItemIds: text("owned_item_ids").array().notNull().default(sql`'{}'::text[]`),
  placed: jsonb().$type<Placed>().notNull().default({}),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

// The penguin's wardrobe, one row per learner (config/wardrobeCatalog.js):
// what he wears now and what has been bought. Replaced the voxel character
// (users.character_*), which stays stored but is no longer shown.
export const userPenguin = pgTable("user_penguin", {
  userId: fk("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  // { color, hat, shoes, outfit }: item ids, null for an empty slot
  look: jsonb().$type<{ color: string; hat: string | null; shoes: string | null; outfit: string | null }>().notNull(),
  ownedItemIds: text("owned_item_ids").array().notNull().default(sql`'{}'::text[]`),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

// ── progress ────────────────────────────────────────────────────────────────

export const progress = pgTable(
  "progress",
  {
    id: id().primaryKey(),
    userId: fk("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    difficulty: text().notNull(),

    completedLevels: integer("completed_levels").array().notNull().default([]),
    currentLevel: integer("current_level").notNull().default(1),

    createdAt: ts("created_at").notNull().defaultNow(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("progress_user_difficulty_key").on(t.userId, t.difficulty),
    check("progress_difficulty_valid", oneOfRequired("difficulty", DIFFICULTIES)),
  ],
);

// ── progress_level_result ───────────────────────────────────────────────────
//
// Was `Progress.levelResults`, a Mongo Map whose KEYS encoded a composite:
// `${storyId}:${partNumber}`. That is a two-column primary key wearing a string
// as a disguise, and this table takes the disguise off.
//
// Splitting the old keys is safe on the LAST colon — story slugs contain
// hyphens (news-roland-garros, leo-additional) but never colons.

export const progressLevelResult = pgTable(
  "progress_level_result",
  {
    progressId: fk("progress_id")
      .notNull()
      .references(() => progress.id, { onDelete: "cascade" }),
    storyId: text("story_id").notNull(),
    partNumber: integer("part_number").notNull(),

    completed: boolean().notNull().default(false),
    correctAnswers: integer("correct_answers").notNull().default(0),
    totalQuestions: integer("total_questions").notNull().default(0),
    completedAt: ts("completed_at"),
  },
  (t) => [primaryKey({ columns: [t.progressId, t.storyId, t.partNumber] })],
);

// ── story_progress ──────────────────────────────────────────────────────────
//
// Ported as-is, overlap with `progress` and all. Collapsing the two is a real
// improvement and explicitly NOT part of this migration: doing it here would
// mean a post-cutover bug could be either the storage swap or the model change,
// and telling those apart afterwards is expensive.

export const storyProgress = pgTable(
  "story_progress",
  {
    id: id().primaryKey(),
    userId: fk("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    difficulty: text().notNull(),
    // A slug, and deliberately NOT a foreign key to story: it may name one of
    // the built-in stories, which live in the frontend bundle and have no row.
    storyId: text("story_id").notNull(),

    completedParts: integer("completed_parts").array().notNull().default([]),
    currentPart: integer("current_part").notNull().default(1),

    createdAt: ts("created_at").notNull().defaultNow(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("story_progress_user_difficulty_story_key").on(t.userId, t.difficulty, t.storyId),
    check("story_progress_difficulty_valid", oneOfRequired("difficulty", DIFFICULTIES)),
  ],
);

// ── story ───────────────────────────────────────────────────────────────────
//
// DB-backed stories authored in the admin Story Builder. The built-in ones
// (leo, maya, daniel, the news set) are static config and have no row here —
// helpers/storyLookup.js merges the two sources at read time.

export const story = pgTable(
  "story",
  {
    id: id().primaryKey(),

    difficulty: text().notNull(),
    storyId: text("story_id").notNull(),

    // Admin-facing identifier, shown in the Story Builder lists.
    storyName: text("story_name").notNull(),
    description: text().notNull().default(""),

    // What STUDENTS see, per locale. Empty string means "fall back to
    // story_name/description", which is what keeps stories imported before
    // these columns existed rendering unchanged.
    titleEn: text("title_en").notNull().default(""),
    titleRu: text("title_ru").notNull().default(""),
    descriptionEn: text("description_en").notNull().default(""),
    descriptionRu: text("description_ru").notNull().default(""),

    characterIcon: text("character_icon").notNull().default("📖"),
    totalParts: integer("total_parts").notNull(),

    // NULL is a real third state — "no opinion, use the static entry's
    // category" — not a missing value. Do not make this NOT NULL.
    category: text(),
    coverUrl: text("cover_url"),
    published: boolean().notNull().default(false),

    // The story's characters, shown on its level page. Rule 3: written whole
    // by one Builder panel, read whole by one page, never queried by field.
    // Shape: CastMember in repos/stories.repo.ts. Array order is display
    // order. A child table would only earn its keep if a character were ever
    // shared between stories — that would be a registry, a different design.
    //
    // Not `cast` (a reserved word in SQL) and not `characters`: `character`
    // above is the bundle key, and "character" is the user's avatar too.
    castMembers: jsonb("cast_members")
      .$type<
        {
          key: string;
          name: { en: string; ru: string };
          role: { en: string; ru: string };
          bio: { en: string; ru: string };
          imageUrl: string | null;
          firstPart: number;
        }[]
      >()
      .notNull()
      .default([]),

    // ── Catalog ──────────────────────────────────────────────────────────
    //
    // These columns are why this table exists twice over: it holds the story's
    // CONTENT, and it is also the catalog the paywall prices against. A story
    // that is not a row here is refused (accessFor in config/entitlements.js),
    // so /admin is the only place a story becomes visible or purchasable.
    //
    // Which side of the DB/static split this story's parts come from.
    // 'builtin' means the row is a catalog entry ONLY — the audio, comics and
    // quizzes still load from src/assets and config/quizData.js. Publishing
    // leo/maya/daniel as 'db' would drop all their comic pages, which is the
    // whole reason this is a column rather than an inference from `published`.
    contentSource: text("content_source").notNull().default("db"),

    // Set grouping: "leo", "maya", "daniel". A set SKU sells every general
    // story sharing this value, so an empty string opts a story out of bundles.
    character: text().notNull().default(""),

    // Does it cost money? `false` is the ONLY way a story is free — the
    // catalog never gives content away by omission.
    paid: boolean().notNull().default(true),
    // Sellable NOW. False is the safety catch on a story whose audio does not
    // exist yet: it can be listed and previewed but not bought.
    ready: boolean().notNull().default(true),

    // Per-story overrides. NULL means "derive it" — the price from
    // parts × TRACK_PRICE_MINOR, the allowance from freeAllowanceFor(parts) —
    // which is what almost every row should carry.
    priceMinor: integer("price_minor"),
    freeParts: integer("free_parts"),
    previewSeconds: integer("preview_seconds"),

    // The Mongo _id this story was copied from, when it was. Provenance only —
    // nothing joins on it — so a migrated story can be traced back to its
    // document in the pre-migration backup.
    legacyMongoId: text("legacy_mongo_id"),

    createdAt: ts("created_at").notNull().defaultNow(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("story_difficulty_story_id_key").on(t.difficulty, t.storyId),
    index("story_published_idx").on(t.published),
    check("story_difficulty_valid", oneOfRequired("difficulty", DIFFICULTIES)),
    check("story_category_valid", oneOf("category", ["general", "news"])),
    check("story_total_parts_range", sql`${t.totalParts} BETWEEN 1 AND 20`),
    check("story_content_source_valid", oneOfRequired("content_source", ["db", "builtin"])),
    // Money is integer kopecks and never negative; a free story states it with
    // `paid`, not with a 0 price.
    check("story_price_minor_range", sql`${t.priceMinor} IS NULL OR ${t.priceMinor} >= 0`),
    check(
      "story_free_parts_range",
      sql`${t.freeParts} IS NULL OR (${t.freeParts} >= 0 AND ${t.freeParts} <= ${t.totalParts})`,
    ),
    check(
      "story_preview_seconds_range",
      sql`${t.previewSeconds} IS NULL OR ${t.previewSeconds} > 0`,
    ),
  ],
);

export const storyPart = pgTable(
  "story_part",
  {
    id: id().primaryKey(),
    storyPk: fk("story_pk")
      .notNull()
      .references(() => story.id, { onDelete: "cascade" }),

    partNumber: integer("part_number").notNull(),
    // Shown as the track name. Without it the adapter had to invent
    // `${storyName} — ${n}`, which renamed every track on publish.
    title: text().notNull().default(""),
    audioUrl: text("audio_url"),
    // Per-marker help clips.
    helpAudio: text("help_audio").array().notNull().default([]),
    comicUrl: text("comic_url"),
    // The "before you listen" card on the level page, in both locales. Rule 3:
    // written by one Builder panel and read by one dialog, always whole, never
    // queried by field. NULL means nothing has been written; the level page
    // then builds the card from the part's title, the story description and
    // the comic page. Shape: PartIntro in repos/stories.repo.ts.
    //
    // Not called `preview`: that word already means the timed audio sample a
    // non-owner hears (story.preview_seconds, and the `preview: true` flag the
    // public story endpoint sets on such a part), which would overwrite it.
    intro: jsonb("intro").$type<{
      title: { en: string; ru: string };
      description: { en: string; ru: string };
      grammar: { en: string[]; ru: string[] };
      tip: { en: string; ru: string };
      imageUrl: string | null;
      durationSeconds: number | null;
    }>(),
    // The "where did it happen?" game on the comic page: the page's panels as
    // boxes (fractions of the image, so they survive any display size), and
    // the stretches of the part's audio that belong to each one. Rule 3: the
    // Builder writes it whole and the player reads it whole. NULL means the
    // part has no such game, and the player shows no button for it. Shape:
    // PanelQuiz in repos/stories.repo.ts.
    panelQuiz: jsonb("panel_quiz").$type<{
      panels: { x: number; y: number; w: number; h: number }[];
      clips: { start: number; end: number; panel: number }[];
    }>(),
    // Pre-made slowed copies of `audio_url` (PSOLA, made by the audio-worker
    // service), which the player plays instead of stretching the audio itself.
    // `source` is the exact versioned audio_url they were made from: once the
    // audio is replaced they no longer match it and are never served. Rule 3:
    // written whole by one endpoint, read whole by the player. NULL means none
    // have been made. Shape: SlowAudio in repos/stories.repo.ts.
    slowAudio: jsonb("slow_audio").$type<{
      source: string;
      copies: Record<string, string>;
    }>(),
    // What is said in the part, as the author typed it (stage directions in
    // square brackets are allowed and ignored). Never sent to the player: the
    // word window draws only its SHAPE — a dot per letter, the sentence ends,
    // and the part's words where they are said (helpers/textShape.js). NULL
    // means no transcript, and the window falls back to an invented shape.
    transcript: text("transcript"),
    // The transcript in Russian, paragraph for paragraph (blank lines separate
    // paragraphs, as in the transcript, so the handout can set them side by
    // side). Only ever sent inside a part's handout, to a caller who may open
    // the part. NULL: no translation yet, and the handout leaves it out.
    translation: text("translation"),
  },
  (t) => [uniqueIndex("story_part_story_number_key").on(t.storyPk, t.partNumber)],
);

// One table for `vocabulary[]` and `phrasalVerbs[]`, discriminated by `kind`.
// They shared a Mongoose sub-schema and differ only in which list they sat in.
export const storyPartVocab = pgTable(
  "story_part_vocab",
  {
    id: id().primaryKey(),
    partPk: fk("part_pk")
      .notNull()
      .references(() => storyPart.id, { onDelete: "cascade" }),

    kind: text().notNull(),
    // Preserves the order the author arranged them in; a bare set would
    // reshuffle the deck on every read.
    ordinal: integer().notNull(),

    // Russian text shown to the student.
    word: text().notNull(),
    definition: text().notNull().default(""),
    // English filename stem, and also the progress key joined against
    // user_learned_word.word.
    audioKey: text("audio_key").notNull(),
    audioUrl: text("audio_url"),
    // A picture of the word, shown instead of its Russian text. `box` crops
    // it out of a bigger image — the part's comic page, or a sheet drawn with
    // one picture per word — and `aspect` is that crop's width / height in
    // pixels, so it can be drawn without loading the image first. No box
    // means the whole image. NULL: the word has no picture and shows as text.
    image: jsonb("image").$type<{
      url: string;
      box: { x: number; y: number; w: number; h: number } | null;
      aspect: number | null;
    }>(),
    // Where the word is said in the part's transcript, exactly as written there
    // ("didn’t start" is not findable from the key "start up"). NULL: found
    // automatically from audioKey, inflections included (helpers/textShape.js).
    anchor: text("anchor"),
  },
  (t) => [
    uniqueIndex("story_part_vocab_part_kind_ordinal_key").on(t.partPk, t.kind, t.ordinal),
    // Serves the anti-fraud vocab catalogue, which used to be
    // Story.distinct("parts.vocabulary.audioKey") over a doubly-nested array.
    index("story_part_vocab_audio_key_idx").on(t.kind, t.audioKey),
    check("story_part_vocab_kind_valid", oneOfRequired("kind", ["vocabulary", "phrasal"])),
  ],
);

export const storyPartQuiz = pgTable(
  "story_part_quiz",
  {
    id: id().primaryKey(),
    partPk: fk("part_pk")
      .notNull()
      .references(() => storyPart.id, { onDelete: "cascade" }),

    ordinal: integer().notNull(),
    question: text().notNull(),
    options: text().array().notNull(),
    correctAnswer: integer("correct_answer").notNull(),
    referenceTime: doublePrecision("reference_time").notNull().default(0),

    audioFast: text("audio_fast"),
    audioSlow: text("audio_slow"),
  },
  (t) => [
    uniqueIndex("story_part_quiz_part_ordinal_key").on(t.partPk, t.ordinal),
    // Both were Mongoose `validate` functions, which only ran on documents
    // saved through Mongoose. As CHECKs they also hold for the ETL and for
    // anything anyone runs by hand in psql.
    check("story_part_quiz_four_options", sql`cardinality(${t.options}) = 4`),
    check("story_part_quiz_answer_range", sql`${t.correctAnswer} BETWEEN 0 AND 3`),
  ],
);

export const storyPartMarker = pgTable(
  "story_part_marker",
  {
    id: id().primaryKey(),
    partPk: fk("part_pk")
      .notNull()
      .references(() => storyPart.id, { onDelete: "cascade" }),

    ordinal: integer().notNull(),
    time: doublePrecision().notNull(),
    label: text().notNull().default(""),
    color: text().notNull().default("red"),
  },
  (t) => [uniqueIndex("story_part_marker_part_ordinal_key").on(t.partPk, t.ordinal)],
);

// ── part_markers ────────────────────────────────────────────────────────────
//
// The durable copy of time markers, and the one table where the ABSENCE of a
// foreign key is the entire point.
//
// Markers are the only story content that can only be authored in the app — you
// need the waveform to place them — and the normal way to fix a stale story is
// delete-then-reimport. Keyed by (difficulty, story_id, part_number) rather
// than by a story row, these survive that. A well-meaning
// `REFERENCES story(...) ON DELETE CASCADE` here destroys exactly the property
// the table exists for. Do not add one.
//
// time_markers stays jsonb: written and read whole, never queried by element.

export const partMarkers = pgTable(
  "part_markers",
  {
    difficulty: text().notNull(),
    storyId: text("story_id").notNull(),
    partNumber: integer("part_number").notNull(),

    timeMarkers: jsonb("time_markers")
      .$type<{ time: number; label?: string; color?: string }[]>()
      .notNull()
      .default([]),

    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.difficulty, t.storyId, t.partNumber] }),
    check("part_markers_difficulty_valid", oneOfRequired("difficulty", DIFFICULTIES)),
  ],
);

// ── part_phrases ────────────────────────────────────────────────────────────
//
// The text of each phrase (marker to marker) of a part, from
// scripts/alignPhrases.py: the official transcript, split where the markers
// split the audio. Read by the gap-fill exercise (helpers/gapFill.js). Keyed by
// identity like part_markers, not by story_part row, so saving a story in the
// Story Builder (which rewrites its parts) keeps it.

export const partPhrases = pgTable(
  "part_phrases",
  {
    difficulty: text().notNull(),
    storyId: text("story_id").notNull(),
    partNumber: integer("part_number").notNull(),
    phrases: jsonb("phrases").$type<{ n: number; start: number; text: string }[]>().notNull().default([]),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.difficulty, t.storyId, t.partNumber] }),
    check("part_phrases_difficulty_valid", oneOfRequired("difficulty", DIFFICULTIES)),
  ],
);

// ── story_visibility ────────────────────────────────────────────────────────
//
// "Do not show this story to students", for ANY story — including built-in ones
// that have no story row. Same no-foreign-key reasoning as part_markers, for a
// different reason: you must be able to hide a story you have never imported.
// An absent row means visible, so losing this table makes everything visible
// rather than making the app look empty.

export const storyVisibility = pgTable(
  "story_visibility",
  {
    difficulty: text().notNull(),
    storyId: text("story_id").notNull(),
    hidden: boolean().notNull().default(false),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.difficulty, t.storyId] }),
    check("story_visibility_difficulty_valid", oneOfRequired("difficulty", DIFFICULTIES)),
  ],
);

// ── payment ─────────────────────────────────────────────────────────────────
//
// The financial ledger: one row per attempt to take money, kept forever.

export const payment = pgTable(
  "payment",
  {
    // Sent to the acquirer as the idempotence key before the provider is
    // called, which is why ids are minted app-side (db/ids.ts).
    id: id().primaryKey(),
    // RESTRICT, not CASCADE: deleting a user must not silently delete the
    // record of money they paid. If an account really has to go, the ledger
    // rows are anonymised deliberately, not swept away as a side effect.
    userId: fk("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),

    provider: text().notNull().default("fake"),
    providerPaymentId: text("provider_payment_id"),
    // Deterministic (the payment's own id), so a retried create cannot produce
    // two payments on the provider's side.
    idempotenceKey: text("idempotence_key"),

    status: text().notNull().default("pending"),
    amountMinor: integer("amount_minor").notNull(),
    currency: text().notNull().default("RUB"),

    confirmationUrl: text("confirmation_url"),
    cancellationReason: text("cancellation_reason"),

    // When the acquirer says the money moved. Distinct from granted_at, which
    // is when WE acted on it; the gap is the webhook latency.
    paidAt: ts("paid_at"),
    // THE idempotency latch, not a display timestamp. Set exactly once, by a
    // conditional UPDATE ... WHERE granted_at IS NULL.
    grantedAt: ts("granted_at"),
    // When the entitlement rows actually landed. Mongo needed this separately
    // from granted_at because the latch and the grant were two writes and a
    // crash could fall between them. Once settlement runs in one transaction
    // the two are set together and this column is redundant; it is kept so the
    // controller port can mirror models/Payment.js exactly and simplify after.
    grantAppliedAt: ts("grant_applied_at"),

    // Last payload the provider gave us, verbatim, for arguing with them later.
    raw: jsonb(),

    createdAt: ts("created_at").notNull().defaultNow(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [
    // PARTIAL unique. The row is created BEFORE the provider is called, so
    // provider_payment_id is briefly NULL and several NULLs must coexist — but
    // once set it must collide, because a replayed webhook colliding here is
    // the last line of defence against granting the same purchase twice.
    // Mongo needed a partialFilterExpression for this; Postgres does it
    // natively (and treats NULLs as distinct in a unique index anyway).
    uniqueIndex("payment_provider_payment_id_key")
      .on(t.providerPaymentId)
      .where(sql`${t.providerPaymentId} IS NOT NULL`),
    // The reconciliation job's query: pending, and old enough to chase.
    index("payment_status_created_idx").on(t.status, t.createdAt),
    // "Show me this user's orders", for the account page and for support.
    index("payment_user_created_idx").on(t.userId, t.createdAt.desc()),
    check(
      "payment_status_valid",
      oneOfRequired("status", ["pending", "succeeded", "canceled", "failed", "refunded"]),
    ),
  ],
);

export const paymentItem = pgTable(
  "payment_item",
  {
    id: id().primaryKey(),
    paymentId: fk("payment_id")
      .notNull()
      .references(() => payment.id, { onDelete: "cascade" }),

    ordinal: integer().notNull(),
    sku: text().notNull(),
    // PRICED SNAPSHOT, taken at order time and never recomputed. A later price
    // change must not rewrite what somebody actually paid, and support needs
    // the historical number to answer a dispute.
    amountMinor: integer("amount_minor").notNull(),
    durationDays: integer("duration_days"),
  },
  (t) => [uniqueIndex("payment_item_payment_ordinal_key").on(t.paymentId, t.ordinal)],
);

// ── admin_audit_log ─────────────────────────────────────────────────────────
//
// Append-only record of every mutating admin action.
//
// RETENTION: Mongo expired these with a TTL index. Postgres has no such thing,
// so the equivalent is a pg_cron job — see db/migrations/manual/. That is a
// scheduled DELETE, which means it is a thing that can silently stop running,
// unlike a TTL index. Check it whenever this table looks larger than it should.

export const adminAuditLog = pgTable(
  "admin_audit_log",
  {
    id: id().primaryKey(),

    // Identifies which code word was used, not a verified person.
    actorName: text("actor_name").notNull(),
    actorSessionId: text("actor_session_id"),
    actorTokenIssuedAt: ts("actor_token_issued_at"),

    ip: text(),
    userAgent: text("user_agent"),

    // Stable dotted label from the route table in middleware/auditLog.js,
    // e.g. "player.setBanned".
    action: text().notNull(),
    method: text().notNull(),
    path: text().notNull(),

    targetType: text("target_type"),
    // text, NOT a uuid column: this may hold an email address or a story slug
    // rather than an id. A uuid type would reject those rows outright.
    targetId: text("target_id"),

    statusCode: integer("status_code").notNull(),
    outcome: text().notNull(),
    durationMs: integer("duration_ms"),

    // Redacted, size-capped summary of the request. Arbitrary shape by design.
    summary: jsonb(),

    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [
    // Serves both the retention sweep and the default newest-first list view;
    // a btree index reads in either direction.
    index("admin_audit_log_created_idx").on(t.createdAt),
    index("admin_audit_log_actor_created_idx").on(t.actorName, t.createdAt.desc()),
    index("admin_audit_log_target_created_idx").on(t.targetType, t.targetId, t.createdAt.desc()),
    index("admin_audit_log_action_created_idx").on(t.action, t.createdAt.desc()),
    check("admin_audit_log_method_valid", oneOfRequired("method", ["POST", "PUT", "PATCH", "DELETE"])),
    check(
      "admin_audit_log_outcome_valid",
      oneOfRequired("outcome", ["success", "client_error", "server_error"]),
    ),
  ],
);

// ── feedback ────────────────────────────────────────────────────────────────
//
// Anonymous and publicly writable. The index is NEW: models/Feedback.js
// declares none, and the admin tab's unpaginated find().sort({createdAt:-1})
// hits Mongo's 32 MB in-memory sort ceiling somewhere past ~32k rows and then
// fails permanently. An index on the sort column retires that failure mode.
// Pagination is still worth adding, separately.

export const feedback = pgTable(
  "feedback",
  {
    id: id().primaryKey(),
    name: text().notNull(),
    message: text().notNull(),
    // Who sent it, when they were signed in, so a complaint can be read next to
    // that person's usage. Null for guests. SET NULL rather than CASCADE: the
    // message is still worth keeping after the account is deleted.
    userId: fk("user_id").references(() => users.id, { onDelete: "set null" }),
    // The app path the form was opened on (pathname only, no query or hash).
    page: text(),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [index("feedback_created_idx").on(t.createdAt.desc())],
);

// ── fake_payment ────────────────────────────────────────────────────────────
//
// The fake acquirer's OWN records — not part of our ledger. See
// models/FakePayment.js: the separation is the thing being tested, so this
// table deliberately has no foreign key to `payment`. The fake knows our order
// id only as an opaque string, exactly as a real acquirer would.

export const fakePayment = pgTable(
  "fake_payment",
  {
    // "fake_<uuid>", assigned by the driver: the acquirer's own id, which it
    // hands us as provider_payment_id. text, not uuid, because of the prefix.
    id: text().primaryKey(),
    orderId: text("order_id").notNull(),

    amountMinor: integer("amount_minor").notNull(),
    currency: text().notNull().default("RUB"),
    // The acquirer's own dialect — uppercase, and PAID rather than succeeded —
    // so the driver's translation layer is exercised on every run.
    status: text().notNull().default("PENDING"),

    // Captured at create time, so a later config change cannot retarget
    // callbacks for payments already in flight.
    callbackUrl: text("callback_url").notNull(),

    simDelayMs: integer("sim_delay_ms").notNull().default(2000),
    simDeliver: text("sim_deliver").notNull().default("once"),
    simAmount: text("sim_amount").notNull().default("correct"),

    // Every delivery attempt. jsonb: appended and displayed whole, never
    // queried by element.
    deliveries: jsonb()
      .$type<{ at: string; attempt: number; code: number | null; error: string | null }[]>()
      .notNull()
      .default([]),
    delivered: boolean().notNull().default(false),

    paidAt: ts("paid_at"),
    createdAt: ts("created_at").notNull().defaultNow(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [
    index("fake_payment_order_idx").on(t.orderId),
    // Boot recovery's query: decided, but never successfully delivered.
    index("fake_payment_delivered_status_idx").on(t.delivered, t.status),
    check(
      "fake_payment_status_valid",
      oneOfRequired("status", ["NEW", "PENDING", "PAID", "FAILED", "CANCELED"]),
    ),
    check("fake_payment_sim_deliver_valid", oneOfRequired("sim_deliver", ["once", "twice", "never"])),
    check("fake_payment_sim_amount_valid", oneOfRequired("sim_amount", ["correct", "wrong"])),
  ],
);

// ── test_item ───────────────────────────────────────────────────────────────
//
// One recording of the listening tests (/testing) and every task that can be
// asked about it. docs/testing-engine.md has the whole design; the short of it:
// a student's test is drawn from APPROVED items they have never been given,
// so an item is made once and heard by many students, never twice by one.
//
// Items are made by hand in the admin panel's Test Bank tab (source 'manual')
// or, later, by the generator job (source 'generated', which also fills
// `generator` and `checks`). A draft is invisible to students until approved.
//
// The audio is a PRIVATE object (no public-read ACL), addressed by key rather
// than by URL: it is only ever handed out as a short-lived signed URL, so a
// link copied out of a test does not keep working.
//
// `tasks` is jsonb under rule 3: the Test Bank writes the list whole and a
// test reads it whole. Its shape, and every rule about it, is in
// helpers/testItems.js, the one place that validates it.
//
// An item that was ever approved is never deleted, only retired: students'
// histories will point at it.

/** Mirror TEST_LEVEL_IDS / TEST_ITEM_GENRES in config/testLevels.js. */
const TEST_LEVELS = ["A1", "A2", "B1", "B2", "C1"] as const;
const TEST_ITEM_STATUSES = ["draft", "approved", "retired"] as const;
const TEST_ITEM_GENRES = ["dialogue", "monologue", "announcement", "interview", "story"] as const;

export type TestTask =
  | { id: string; kind: "quiz"; question: string; options: string[]; answer: number }
  | { id: string; kind: "gapFill"; sentence: string; options: string[]; answer: number }
  | { id: string; kind: "dictation"; start: number; end: number; answer: string }
  | { id: string; kind: "words"; phrase: string; options: string[]; answer: number };

export const testItem = pgTable(
  "test_item",
  {
    id: id().primaryKey(),
    level: text().notNull(),
    status: text().notNull().default("draft"),
    source: text().notNull().default("manual"),
    // For the people in the Test Bank, never shown to a student.
    title: text().notNull().default(""),
    genre: text().notNull().default("dialogue"),
    topic: text().notNull().default(""),
    // What is said, as voiced. Never sent to a student during a test.
    script: text().notNull().default(""),
    audioKey: text("audio_key"),
    durationSeconds: doublePrecision("duration_seconds"),
    tasks: jsonb().$type<TestTask[]>().notNull().default([]),
    // Generated items only: what made it, and what the automatic checks found.
    generator: jsonb().$type<Record<string, unknown>>(),
    checks: jsonb().$type<Record<string, unknown>>(),
    createdAt: ts("created_at").notNull().defaultNow(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
    // The admin code-word name that approved it (req.admin.name), as the audit
    // log records actors. Kept after a retire, as history.
    approvedAt: ts("approved_at"),
    approvedBy: text("approved_by"),
  },
  (t) => [
    // The test builder's query: approved items of one level.
    index("test_item_level_status_idx").on(t.level, t.status),
    check("test_item_level_valid", oneOfRequired("level", TEST_LEVELS)),
    check("test_item_status_valid", oneOfRequired("status", TEST_ITEM_STATUSES)),
    check("test_item_source_valid", oneOfRequired("source", ["manual", "generated"])),
    check("test_item_genre_valid", oneOfRequired("genre", TEST_ITEM_GENRES)),
    // An approved item can always be played: the Test Bank refuses to approve
    // one without audio, and this keeps a hand-run UPDATE from doing it either.
    check(
      "test_item_approved_has_audio",
      sql`${t.status} <> 'approved' OR (${t.audioKey} IS NOT NULL AND ${t.durationSeconds} IS NOT NULL)`,
    ),
  ],
);

// ── test_attempt / test_item_seen ───────────────────────────────────────────
//
// One student's sitting of a listening test, and the record that makes the
// tests never repeat (docs/testing-engine.md).
//
// `plan` is the test as built when it started: which items, which of their
// tasks, in what order, with the options shuffled and each answer remapped to
// the shuffled order. It is server-only: what the student sees is derived from
// it with every answer, the script and the audio key taken out
// (helpers/testAttempts.js). Rule 3: built whole, read whole.
//
// `plays` counts plays per clip ("s0", or "s0:<task key>" for a dictation
// clip), incremented by one conditional UPDATE so two quick taps cannot both
// get the last play. `answers` is keyed by task key and saved as the student
// goes, so a closed tab loses nothing.
//
// At most one attempt per student is in progress (the partial unique index),
// which is also what makes a double-tapped Start harmless.

export type TestPlanTask =
  | { key: string; kind: "quiz"; question: string; options: string[]; answer: number }
  | { key: string; kind: "gapFill"; sentence: string; options: string[]; answer: number }
  | { key: string; kind: "words"; phrase: string; options: string[]; answer: number }
  | { key: string; kind: "dictation"; start: number; end: number; answer: string };

export interface TestPlan {
  sections: {
    itemId: string;
    audioKey: string;
    durationSeconds: number;
    title: string;
    script: string;
    tasks: TestPlanTask[];
  }[];
}

export const testAttempt = pgTable(
  "test_attempt",
  {
    id: id().primaryKey(),
    userId: fk("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    level: text().notNull(),
    status: text().notNull().default("in_progress"),
    plan: jsonb().$type<TestPlan>().notNull(),
    plays: jsonb().$type<Record<string, number>>().notNull().default({}),
    answers: jsonb().$type<Record<string, number | string>>().notNull().default({}),
    score: integer(),
    maxScore: integer("max_score"),
    passed: boolean(),
    // Submitted by the clock rather than by the student.
    timedOut: boolean("timed_out").notNull().default(false),
    startedAt: ts("started_at").notNull().defaultNow(),
    deadlineAt: ts("deadline_at").notNull(),
    submittedAt: ts("submitted_at"),
  },
  (t) => [
    uniqueIndex("test_attempt_one_open_key").on(t.userId).where(sql`status = 'in_progress'`),
    index("test_attempt_user_level_idx").on(t.userId, t.level, t.submittedAt),
    check("test_attempt_level_valid", oneOfRequired("level", TEST_LEVELS)),
    check("test_attempt_status_valid", oneOfRequired("status", ["in_progress", "submitted"])),
  ],
);

export const testItemSeen = pgTable(
  "test_item_seen",
  {
    userId: fk("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    // RESTRICT: an item a student was given is never deleted (only retired);
    // the Test Bank only deletes drafts that were never approved.
    itemId: fk("item_id")
      .notNull()
      .references(() => testItem.id, { onDelete: "restrict" }),
    attemptId: fk("attempt_id")
      .notNull()
      .references(() => testAttempt.id, { onDelete: "cascade" }),
    seenAt: ts("seen_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.itemId] })],
);

// ── certificate ─────────────────────────────────────────────────────────────
//
// Proof that a student passed the listening test at a level
// (docs/testing-engine.md §7). One per student and level: a better pass
// updates it in place, so its code (and any link already shared) stays the
// same. Anyone with the code can check it at /certificate/:code, which shows
// the name, level, score and date, and whether it was revoked.
//
// `holder_name` is the name the student wants printed, asked for on their
// first certificate and offered again on later ones; null until given.

export const certificate = pgTable(
  "certificate",
  {
    id: id().primaryKey(),
    // Short, unambiguous and unguessable: "MLK-7Q4K-2M9X" (helpers/certificates.js).
    code: text().notNull(),
    userId: fk("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    level: text().notNull(),
    // The attempt the shown result comes from: the best pass.
    attemptId: fk("attempt_id")
      .notNull()
      // NO ACTION, not RESTRICT: deleting an account cascades to both
      // tables, and NO ACTION is checked only once the statement is done.
      .references(() => testAttempt.id, { onDelete: "no action" }),
    holderName: text("holder_name"),
    score: integer().notNull(),
    maxScore: integer("max_score").notNull(),
    percent: integer().notNull(),
    issuedAt: ts("issued_at").notNull().defaultNow(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
    revokedAt: ts("revoked_at"),
    revokedBy: text("revoked_by"),
    revokedReason: text("revoked_reason"),
  },
  (t) => [
    uniqueIndex("certificate_code_key").on(t.code),
    uniqueIndex("certificate_user_level_key").on(t.userId, t.level),
    check("certificate_level_valid", oneOfRequired("level", TEST_LEVELS)),
  ],
);

// ── inferred row types ──────────────────────────────────────────────────────
//
// Exported so repos and their callers share one definition of a row. These are
// derived from the tables above — never hand-write a parallel interface.

export type User = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;
export type UserSession = typeof userSession.$inferSelect;
export type NewUserSession = typeof userSession.$inferInsert;
export type UserEntitlement = typeof userEntitlement.$inferSelect;
export type Progress = typeof progress.$inferSelect;
export type ProgressLevelResult = typeof progressLevelResult.$inferSelect;
export type StoryProgress = typeof storyProgress.$inferSelect;
export type Story = typeof story.$inferSelect;
export type StoryPart = typeof storyPart.$inferSelect;
export type Payment = typeof payment.$inferSelect;
export type NewPayment = typeof payment.$inferInsert;
export type PaymentItem = typeof paymentItem.$inferSelect;
export type AdminAuditLog = typeof adminAuditLog.$inferSelect;
export type Feedback = typeof feedback.$inferSelect;
export type UserActivityDay = typeof userActivityDay.$inferSelect;
export type PartListeningRow = typeof partListening.$inferSelect;
export type UserHouse = typeof userHouse.$inferSelect;
export type UserPenguin = typeof userPenguin.$inferSelect;
export type FakePayment = typeof fakePayment.$inferSelect;
export type TestItem = typeof testItem.$inferSelect;
export type TestAttempt = typeof testAttempt.$inferSelect;
export type Certificate = typeof certificate.$inferSelect;
