import assert from "node:assert/strict";
import { test } from "node:test";

import { CREAM_REWARDS } from "../config/currency.js";
import { streakWeekCream } from "./creamRewards.js";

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
