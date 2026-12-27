// helpers/creamRewards.js
//
// The bigger achievements that pay cream straight away (config/currency.js
// CREAM_REWARDS), as pure rules so they can be tested without a database.
// Mastered words are in helpers/vocabReview.js (creamForMastered).

import { CREAM_REWARDS, STREAK_WEEK_DAYS } from "../config/currency.js";

/**
 * Cream for a week of streak: paid when the streak moves onto a multiple of
 * STREAK_WEEK_DAYS. The streak moves at most once a Moscow day, so this pays
 * at most once a day, and only on the day the week is reached.
 */
export function streakWeekCream(before: number | null | undefined, after: number): number {
  if (!Number.isInteger(after) || after <= 0 || after === before) return 0;
  return after % STREAK_WEEK_DAYS === 0 ? CREAM_REWARDS.streakWeek : 0;
}
