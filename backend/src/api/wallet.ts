// backend/src/api/wallet.ts
//
// The wallet as it travels over the wire: what GET /api/progress/wallet and
// the payouts send, and what POST /api/progress/phrase-repeat accepts.
//
// This folder (backend/src/api) is the API's contract, shared three ways:
// - the backend validates request bodies with these schemas and types its
//   responses with them;
// - the frontend imports the TYPES only (`import type` through the `@api/*`
//   path alias), so zod never reaches the browser bundle;
// - test/api/api-contract.test.js parses real responses against them, so a
//   change that would break an installed copy of the mobile app fails a test
//   instead of a learner's screen.
//
// Rules for files here: import nothing but zod and each other (the frontend
// build sees this folder and nothing else of backend/), describe the JSON
// (dates are ISO strings), and only ever ADD optional fields to a response.
// Removing or renaming one breaks every app version already installed.

import { z } from "zod";

/** Milk and cream. `bitAward` is the key for MILK, kept for history. */
export const Wallet = z.object({
  bitAward: z.number().int(),
  cream: z.number().int(),
});
export type Wallet = z.infer<typeof Wallet>;

/** The next batch of a currency to go stale. */
export const StaleSoon = z.object({
  amount: z.number().int(),
  /** ISO time it goes stale. */
  expiresAt: z.string(),
});
export type StaleSoon = z.infer<typeof StaleSoon>;

/** GET /api/progress/wallet */
export const WalletResponse = z.object({
  wallet: Wallet,
  staleSoon: z.object({
    milk: StaleSoon.nullable(),
    cream: StaleSoon.nullable(),
  }),
});
export type WalletResponse = z.infer<typeof WalletResponse>;

/** A surprise reward the server rolled on top of a normal payout. */
export const RewardBonus = z.object({
  kind: z.enum(["surprise", "golden", "goldenWord"]),
  /** Always milk now; the amount is in milk. */
  currency: z.literal("bitAward"),
  amount: z.number().int(),
  /** goldenWord only: the (first) golden word guessed, and how many were. */
  word: z.string().optional(),
  count: z.number().int().optional(),
});
export type RewardBonus = z.infer<typeof RewardBonus>;

/**
 * POST /api/progress/phrase-repeat. The sentence it was is optional context
 * (it lets the server spot a golden phrase); `repeatCount` is the payout.
 * Unknown fields are allowed through, as they always were.
 */
export const PhraseRepeatBody = z.looseObject({
  repeatCount: z.union([z.literal(1), z.literal(2), z.literal(3)]),
});
export type PhraseRepeatBody = z.infer<typeof PhraseRepeatBody>;

/** The answer to POST /api/progress/phrase-repeat. */
export const PhraseRepeatResponse = z.object({
  wallet: Wallet,
  /** Milk paid for this cycle: 0 once the day's cap is reached. */
  milkAwarded: z.number().int(),
  bonus: RewardBonus.nullable(),
});
export type PhraseRepeatResponse = z.infer<typeof PhraseRepeatResponse>;
