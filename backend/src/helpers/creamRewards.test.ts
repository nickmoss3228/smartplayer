import assert from "node:assert/strict";
import { test } from "node:test";

import { CREAM_REWARDS } from "../config/currency.js";
import { storyFinishedCream, streakWeekCream } from "./creamRewards.js";

test("a story pays when its first pass completes every part", () => {
  assert.equal(storyFinishedCream({ firstPass: true, completedParts: [1, 2, 3], totalParts: 3 }), CREAM_REWARDS.storyFinished);
  assert.equal(storyFinishedCream({ firstPass: true, completedParts: [3, 1, 2], totalParts: 3 }), 2);
});

test("a story pays nothing while a part is missing or on a repeat pass", () => {
  assert.equal(storyFinishedCream({ firstPass: true, completedParts: [1, 3], totalParts: 3 }), 0);
  assert.equal(storyFinishedCream({ firstPass: false, completedParts: [1, 2, 3], totalParts: 3 }), 0);
});

test("a story with bad input pays nothing", () => {
  assert.equal(storyFinishedCream({ firstPass: true, completedParts: [], totalParts: 0 }), 0);
  assert.equal(storyFinishedCream({ firstPass: true, completedParts: [1], totalParts: undefined }), 0);
  assert.equal(storyFinishedCream({ firstPass: true, completedParts: undefined, totalParts: 1 }), 0);
});

test("one cream when the streak reaches a multiple of 7", () => {
  assert.equal(streakWeekCream(6, 7), CREAM_REWARDS.streakWeek);
  assert.equal(streakWeekCream(13, 14), 1);
  assert.equal(streakWeekCream(0, 7), 1);
});

test("no streak cream off a week, on a reset, or when the streak did not move", () => {
  assert.equal(streakWeekCream(5, 6), 0);
  assert.equal(streakWeekCream(7, 8), 0);
  assert.equal(streakWeekCream(7, 7), 0);
  assert.equal(streakWeekCream(9, 1), 0);
  assert.equal(streakWeekCream(3, 0), 0);
});
