// config/currency.js
//
// Three currencies, a ladder (the user's decision, 2026-12-06):
//   milk      the everyday one: EVERY payout below is milk. Stored as bitAward.
//   cream     mid tier, made by churning milk.
//   iceCream  top tier, made by churning cream (with some milk).
// Each can be fed to the penguin; each keeps him fed for longer (FEED_DAYS).
// BitWord and BitPhrase were folded into milk, 1:1 (migrations 0014/0015).
// The numbers are placeholders the user will tune.

/** What one unit of each upper tier costs to churn. */
export const CHURN_COST = Object.freeze({
  cream: Object.freeze({ bitAward: 10 }),
  iceCream: Object.freeze({ cream: 5, bitAward: 10 }),
});

/** Days one unit keeps the penguin fed. Milk is drunk daily on its own (helpers/penguinDrink.js). */
export const FEED_DAYS = Object.freeze({ bitAward: 1, cream: 3, iceCream: 7 });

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
// pays the most. Every VOCAB_MASTERED_PER_ICE_CREAM mastered words also pay an
// ice-cream (the user's ask, 2026-12-16: "if they repeat them after 7 days,
// give more milk or even ice-cream"). A miss pays nothing and the word starts
// over. Each word pays at most once per stage, so the total is bounded by the
// learned words, which the vocab game already limits. Placeholder numbers.
export const VOCAB_REVIEW_MILK = Object.freeze({ 1: 1, 2: 2, 3: 4 });
export const VOCAB_MASTERED_PER_ICE_CREAM = 10;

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
