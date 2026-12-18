// helpers/vocabReview.js
//
// Spaced repetition for the копилка: the rules, kept pure so they are tested
// without a database. A learned word is reviewed after 1, 3 and 7 days:
//
//   stage 0  learned, first review due 1 day after learning
//   stage 1  passed the 1-day review, next due in 3 days
//   stage 2  passed the 3-day review, next due in 7 days
//   stage 3  passed the 7-day review: mastered, never due again
//
// A miss at any stage sends the word back to stage 0, due again tomorrow.

import { CREAM_REWARDS, VOCAB_MASTERED_PER_CREAM, VOCAB_REVIEW_MILK } from "../config/currency.js";

export const MASTERED_STAGE = 3;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Days until the next review, once a word has reached `stage`. */
export const INTERVAL_DAYS = Object.freeze({ 0: 1, 1: 3, 2: 7 });

/** Most due words handed out in one review session. */
export const REVIEW_SESSION_SIZE = 15;

/**
 * Where a word goes after one review.
 * `stage` is its stage before the review (0..2; a mastered word is never reviewed).
 */
export function reviewOutcome(
  stage: number,
  correct: boolean,
  now: Date,
): { stage: number; nextReviewAt: Date | null; milk: number; mastered: boolean } {
  if (!correct) {
    return { stage: 0, nextReviewAt: new Date(now.getTime() + INTERVAL_DAYS[0] * DAY_MS), milk: 0, mastered: false };
  }
  const next = Math.min(stage + 1, MASTERED_STAGE);
  const mastered = next === MASTERED_STAGE;
  const milkByStage: Readonly<Record<number, number>> = VOCAB_REVIEW_MILK;
  return {
    stage: next,
    nextReviewAt: mastered ? null : new Date(now.getTime() + INTERVAL_DAYS[next as 0 | 1 | 2] * DAY_MS),
    milk: milkByStage[next] ?? 0,
    mastered,
  };
}

/**
 * Cream earned by going from `before` to `after` mastered words:
 * CREAM_REWARDS.masteredWords each time the count crosses a multiple of
 * VOCAB_MASTERED_PER_CREAM.
 */
export function creamForMastered(before: number, after: number): number {
  const per = VOCAB_MASTERED_PER_CREAM;
  return Math.max(0, Math.floor(after / per) - Math.floor(before / per)) * CREAM_REWARDS.masteredWords;
}
