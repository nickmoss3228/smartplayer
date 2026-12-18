import { test } from "node:test";
import assert from "node:assert/strict";
import { creamForMastered, reviewOutcome } from "./vocabReview.js";
import { VOCAB_REVIEW_MILK } from "../config/currency.js";

const now = new Date("2026-12-16T10:00:00Z");
const days = (d: Date | null) => (d ?? assert.fail("no date")).getTime() / 86_400_000 - now.getTime() / 86_400_000;

test("a right answer moves the word along 1 → 3 → 7 days, then masters it", () => {
  const a = reviewOutcome(0, true, now);
  assert.equal(a.stage, 1);
  assert.equal(days(a.nextReviewAt), 3);
  assert.equal(a.milk, VOCAB_REVIEW_MILK[1]);

  const b = reviewOutcome(1, true, now);
  assert.equal(b.stage, 2);
  assert.equal(days(b.nextReviewAt), 7);

  const c = reviewOutcome(2, true, now);
  assert.equal(c.stage, 3);
  assert.equal(c.mastered, true);
  assert.equal(c.nextReviewAt, null);
  assert.equal(c.milk, VOCAB_REVIEW_MILK[3]);
});

test("a miss sends the word back to the start, due tomorrow, and pays nothing", () => {
  const r = reviewOutcome(2, false, now);
  assert.equal(r.stage, 0);
  assert.equal(days(r.nextReviewAt), 1);
  assert.equal(r.milk, 0);
  assert.equal(r.mastered, false);
});

test("3 cream for every 10 mastered words", () => {
  assert.equal(creamForMastered(0, 9), 0);
  assert.equal(creamForMastered(9, 10), 3);
  assert.equal(creamForMastered(8, 21), 6);
  assert.equal(creamForMastered(10, 10), 0);
});
