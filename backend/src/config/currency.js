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
 *   storyFinished   every part's quiz of a story passed, once per story
 *   streakWeek      each time the daily streak reaches a multiple of 7
 */
export const CREAM_REWARDS = Object.freeze({ masteredWords: 3, storyFinished: 2, streakWeek: 1 });
export const STREAK_WEEK_DAYS = 7;

// Flat BitAward payout when the main Quiz is passed (existing 70% threshold
// in applyLevelCompletion.js). Paid for the FIRST pass of each part only.
// It used to be paid on every passing submission, and since check-answer
// reveals the right option, a script could replay a learned quiz in a loop and
// mint coins without limit. Streak and achievements still recompute on every
// pass; only the coins are once per part.
export const QUIZ_PASS_BITAWARD = 5;

// Milk paid when a marker-to-marker segment finishes its full
// auto-repeat cycle, keyed by which repeat-count setting (1x/2x/3x) was
// active during that cycle. 1x mints nothing since nothing was repeated.
export const PHRASE_REPEAT_MILK = {
  1: 0,
  2: 1,
  3: 2,
};

// Most milk one user can earn from phrase repeats in a Moscow day. The
// longest story has about 170 segments, so playing all of it at 3x pays about
// 340, which a real learner stays under; scripted farming drops from ~9,600 to
// 400 a day.
export const PHRASE_REPEAT_DAILY_MILK_CAP = 400;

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

// ── Surprise rewards (helpers/surpriseRewards.js) ───────────────────────────
// Variable rewards on top of the fixed ones above, never instead of them: the
// base payout is always paid, the surprise only ever adds. Nothing is spent to
// roll, so this stays a bonus and never becomes a loot box.

// Chance that a paying quiz pass or vocab round pays its reward twice.
export const SURPRISE_BONUS_CHANCE = 0.2;

// Each phrase segment is golden with this chance, per student, decided by an
// HMAC so the client cannot work out which ones are golden in advance.
export const GOLDEN_PHRASE_CHANCE = 1 / 12;

// Milk for finding one (a 2x/3x repeat cycle on a golden segment). Paid
// once per segment, ever, and outside PHRASE_REPEAT_DAILY_MILK_CAP.
export const GOLDEN_PHRASE_MILK = 10;

// Most golden phrases one student can cash in per Moscow day. A script can post
// any segment index, so this, not the 1-in-12 odds, bounds what farming earns:
// 5 x 10 = 50 milk a day.
export const GOLDEN_PHRASE_DAILY_CAP = 5;

// Golden words: a vocabulary word is secretly golden for a student with this
// chance (an HMAC, like golden phrases), and a hard word (phrasal verb, a word
// from a hard story, a phrase of several words or 9+ letters) more often.
export const GOLDEN_WORD_CHANCE = 1 / 10;
export const GOLDEN_WORD_HARD_CHANCE = 1 / 4;
// Milk for guessing a golden word, on top of its ordinary 1. Paid once per
// word, ever: a word is learned once (user_learned_word), so no daily cap is
// needed — the whole catalogue bounds what it can pay.
export const GOLDEN_WORD_MILK = 5;
