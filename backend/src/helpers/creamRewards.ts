// helpers/creamRewards.js
//
// The bigger achievements that pay cream straight away (config/currency.js
// CREAM_REWARDS), as pure rules so they can be tested without a database.
// Mastered words are in helpers/vocabReview.js (creamForMastered).

import { CREAM_REWARDS, STREAK_WEEK_DAYS } from "../config/currency.js";

/**
 * Cream for finishing a story: paid on the first pass of the part that makes
 * every part 1..totalParts passed. A part pays its first pass only once, so the
 * story pays once (unless parts are added to it later and passed).
 */
export function storyFinishedCream({
  firstPass,
  completedParts,
  totalParts,
}: {
  firstPass: boolean;
  completedParts?: Iterable<number> | null;
  totalParts?: number | null;
}): number {
  if (!firstPass || typeof totalParts !== "number" || !Number.isInteger(totalParts) || totalParts < 1) return 0;
  const done = new Set(completedParts ?? []);
  for (let p = 1; p <= totalParts; p++) if (!done.has(p)) return 0;
  return CREAM_REWARDS.storyFinished;
}

/**
 * Cream for a week of streak: paid when the streak moves onto a multiple of
 * STREAK_WEEK_DAYS. The streak moves at most once a Moscow day, so this pays
 * at most once a day, and only on the day the week is reached.
 */
export function streakWeekCream(before: number | null | undefined, after: number): number {
  if (!Number.isInteger(after) || after <= 0 || after === before) return 0;
  return after % STREAK_WEEK_DAYS === 0 ? CREAM_REWARDS.streakWeek : 0;
}
