// backend/src/api/vocab.ts
//
// Vocabulary on the wire: the learned set, bookmarks, the копилка's lookup,
// the spaced review, and the gap-fill of a passed part. See wallet.ts for what
// this folder is and the rules for files in it.

import { z } from "zod";
import { Reward, VocabRound } from "./economy.js";
import { RewardBonus, Wallet } from "./wallet.js";

// ── The learned set ─────────────────────────────────────────────────────────

/** GET /api/progress/vocab-learned: every word key the student has learned. */
export const LearnedWordsResponse = z.object({
  learnedWords: z.array(z.string()),
});
export type LearnedWordsResponse = z.infer<typeof LearnedWordsResponse>;

/** POST /api/progress/vocab-complete: the keys of a finished round (1..60, each up to 80 characters). */
export const VocabCompleteBody = z.object({
  words: z.array(z.string()),
  round: VocabRound.nullish(),
});
export type VocabCompleteBody = z.infer<typeof VocabCompleteBody>;

/** The answer to POST /api/progress/vocab-complete. */
export const VocabCompleteResponse = z.object({
  learnedWords: z.array(z.string()),
  /** The balance after the payout; null if the account has none to read. */
  wallet: Wallet.nullable(),
  bonus: RewardBonus.nullable(),
  /** What the part's word quiz paid; null for a round that was not one. */
  reward: Reward.nullable().optional(),
});
export type VocabCompleteResponse = z.infer<typeof VocabCompleteResponse>;

// ── Bookmarks ───────────────────────────────────────────────────────────────

/** GET and PUT /api/progress/vocab-bookmarks: the full list, newest first. */
export const VocabBookmarksResponse = z.object({
  bookmarks: z.array(z.string()),
});
export type VocabBookmarksResponse = z.infer<typeof VocabBookmarksResponse>;

/** PUT /api/progress/vocab-bookmarks: sets one word's bookmark to the given state. */
export const VocabBookmarkBody = z.object({
  key: z.string(),
  bookmarked: z.boolean(),
});
export type VocabBookmarkBody = z.infer<typeof VocabBookmarkBody>;

// ── Where words come from ───────────────────────────────────────────────────

const LocalizedTitle = z.object({ en: z.string(), ru: z.string() });

/** One place a word appears: a row of the копилка. */
export const VocabPlace = z.object({
  key: z.string(),
  /** Russian, as the student sees it. */
  word: z.string(),
  kind: z.enum(["vocabulary", "phrasal"]),
  audioUrl: z.string().nullable(),
  difficulty: z.string(),
  storyId: z.string(),
  storyName: z.string(),
  storyTitle: LocalizedTitle,
  partNumber: z.number().int(),
  partTitle: z.string(),
  partTitleLocalized: LocalizedTitle.nullable(),
});
export type VocabPlace = z.infer<typeof VocabPlace>;

/** POST /api/progress/vocab-lookup: up to 1500 word keys. Public; a token only widens what is visible. */
export const VocabLookupBody = z.object({
  keys: z.array(z.string()),
});
export type VocabLookupBody = z.infer<typeof VocabLookupBody>;

export const VocabLookupResponse = z.object({
  places: z.array(VocabPlace),
});
export type VocabLookupResponse = z.infer<typeof VocabLookupResponse>;

// ── Spaced review ───────────────────────────────────────────────────────────

/** GET /api/progress/vocab-review: the words due now (at most 15). */
export const VocabReviewSession = z.object({
  /** Lowercased English keys; stage 0..2 is the step they are on. */
  words: z.array(z.object({ word: z.string(), stage: z.number().int() })),
  due: z.number().int(),
  mastered: z.number().int(),
  /** ISO time the next word falls due. */
  nextDueAt: z.string().nullable(),
});
export type VocabReviewSession = z.infer<typeof VocabReviewSession>;

/** One learned word's place in the review. */
export const VocabStage = z.object({
  word: z.string(),
  /** 0 learned, 1..2 passed that many reviews, 3 mastered. */
  stage: z.number().int(),
  /** ISO time. */
  learnedAt: z.string(),
  /** ISO time; null once mastered. */
  nextReviewAt: z.string().nullable(),
  due: z.boolean(),
});
export type VocabStage = z.infer<typeof VocabStage>;

/** GET /api/progress/vocab-stages: every learned word, newest first. */
export const VocabStagesResponse = z.object({
  words: z.array(VocabStage),
});
export type VocabStagesResponse = z.infer<typeof VocabStagesResponse>;

/** POST /api/progress/vocab-review: right or wrong per word (1..30 entries). */
export const VocabReviewBody = z.object({
  results: z.array(z.object({ word: z.string(), correct: z.boolean() })),
});
export type VocabReviewBody = z.infer<typeof VocabReviewBody>;

/** The answer to POST /api/progress/vocab-review. */
export const VocabReviewResult = z.object({
  reviewed: z.number().int(),
  mastered: z.number().int(),
  /** Paid by this submit. */
  milk: z.number().int(),
  /** Cream for every 10 words mastered. */
  cream: z.number().int(),
  wallet: Wallet.nullable(),
  due: z.number().int(),
  nextDueAt: z.string().nullable(),
});
export type VocabReviewResult = z.infer<typeof VocabReviewResult>;

// ── Gap-fill ────────────────────────────────────────────────────────────────

/** One phrase of a part with a vocabulary word blanked out. */
export const GapFillItem = z.object({
  n: z.number().int(),
  /** Seconds in the part's own audio. */
  start: z.number(),
  /** null: to the end of the track. */
  end: z.number().nullable(),
  before: z.string(),
  /** The missing text, as written in the phrase. */
  answer: z.string(),
  after: z.string(),
  /** Russian translation of the phrase. */
  meaning: z.string(),
  /** Four lowercase strings; the right one equals `answer.toLowerCase()`. */
  options: z.array(z.string()),
});
export type GapFillItem = z.infer<typeof GapFillItem>;

/** GET /api/progress/gap-fill/:difficulty/:storyId/:partNumber */
export const GapFillResponse = z.object({
  items: z.array(GapFillItem),
});
export type GapFillResponse = z.infer<typeof GapFillResponse>;
