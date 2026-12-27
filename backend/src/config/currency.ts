// config/currency.js
//
// Two currencies that keep, and one treat that does not (the user's decision,
// 2026-12-18, replacing the three-tier ladder of 2026-12-06):
//   milk   glasses, stored as bitAward. Earned for everything below. Feeds the
//          penguin and buys the small things. Goes stale after 7 days.
//   cream  bottles. Churned from milk, and paid for a few bigger achievements
//          (CREAM_REWARDS). Buys the big things. Goes stale after 30 days.
//   ice cream is not a currency: 5 cream churn ONE, and he eats it at once
//          (ICE_CREAM). There is no balance and no counter.
// Every amount is kept in dated batches (wallet_lot); the oldest is spent
// first and what outlives its days is lost. Stale milk is the point: it is
// wasted, which is a reason to come back and listen.
// BitWord and BitPhrase were folded into milk, 1:1 (migrations 0014/0015).

/** Days a batch keeps before it goes stale (db/repos/wallet.repo.ts). */
export const SHELF_LIFE_DAYS = Object.freeze({ bitAward: 7, cream: 30 });

/** What one cream costs to churn. */
export const CHURN_COST = Object.freeze({
  cream: Object.freeze({ bitAward: 10 }),
});

/** Days one unit keeps the penguin fed. Milk is drunk daily on its own (helpers/penguinDrink.js). */
export const FEED_DAYS = Object.freeze({ bitAward: 1, cream: 3 });

/** An ice cream: churned from cream and eaten on the spot; a happy penguin that day. */
export const ICE_CREAM = Object.freeze({ cost: Object.freeze({ cream: 5 }), feedDays: 7 });

/**
 * Cream paid straight for bigger achievements, on top of churning:
 *   masteredWords   per VOCAB_MASTERED_PER_CREAM words mastered in review
 *   streakWeek      each time the daily streak reaches a multiple of 7
 * (A finished story pays milk now: Economy.setMilk.)
 */
export const CREAM_REWARDS = Object.freeze({ masteredWords: 3, streakWeek: 1 });
export const STREAK_WEEK_DAYS = 7;

// Milk and XP for listening, quizzes and recording are not here: the admin
// panel sets them (api/economyMath.ts DEFAULT_ECONOMY, helpers/experience.ts).

// ── Spaced repetition of the копилка (helpers/vocabReview.js) ───────────────
// A learned word comes back after 1, 3 and 7 days. A review answered right pays
// milk by how far along the word is; the 7-day review (the word is mastered)
// pays the most. Every VOCAB_MASTERED_PER_CREAM mastered words also pay
// CREAM_REWARDS.masteredWords cream (it was one ice-cream until 2026-12-18).
// A miss pays nothing and the word starts
// over. Each word pays at most once per stage, so the total is bounded by the
// learned words, which the vocab game already limits. Placeholder numbers.
export const VOCAB_REVIEW_MILK = Object.freeze({ 1: 1, 2: 2, 3: 4 });
export const VOCAB_MASTERED_PER_CREAM = 10;
