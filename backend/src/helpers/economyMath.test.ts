// The arithmetic of api/economyMath.ts. It lives here, not in src/api, because
// `npm test` does not look there.

import assert from "node:assert/strict";
import { test } from "node:test";

import {
  DEFAULT_ECONOMY as E,
  levelInfo,
  levelThresholds,
  listeningXp,
  partMaths,
  recordingXp,
  scaled,
  sentenceBase,
  sentenceSeconds,
  unlockedBy,
  type EconomyDifficulty,
  type Repeats,
} from "../api/economyMath.js";

const xp = (difficulty: EconomyDifficulty, seconds: number, repeats: Repeats, fullPay = true, random = 0) =>
  listeningXp(E, { difficulty, seconds, repeats, fullPay }, () => random);

test("a sentence of exactly 5 seconds is a long one", () => {
  assert.equal(sentenceBase(E, 4.999), 10);
  assert.equal(sentenceBase(E, 5), 20);
});

test("full pay is the base times the repeats times the difficulty", () => {
  for (const [difficulty, m] of [["easy", 1], ["medium", 1.5], ["hard", 2.5]] as const) {
    for (const r of [1, 2, 3] as const) {
      assert.equal(xp(difficulty, 3, r), 10 * r * m, `${difficulty} short x${r}`);
      assert.equal(xp(difficulty, 8, r), 20 * r * m, `${difficulty} long x${r}`);
    }
  }
});

test("later listens pay 2 to 4 per repetition, times the difficulty", () => {
  assert.equal(xp("easy", 8, 1, false, 0), 2);
  assert.equal(xp("easy", 8, 1, false, 0.999), 4);
  assert.equal(xp("easy", 3, 3, false, 0), 6);
  assert.equal(xp("easy", 3, 3, false, 0.999), 12);
  assert.equal(xp("medium", 3, 1, false, 0), 3);
  assert.equal(xp("hard", 3, 3, false, 0.999), 30);
  // 3 x 1.5 = 4.5: halves round up
  assert.equal(xp("medium", 3, 1, false, 0.5), 5);
});

test("recording pays the base times 3 times the difficulty", () => {
  assert.equal(recordingXp(E, { difficulty: "easy", seconds: 5, fullPay: true }), 60);
  assert.equal(recordingXp(E, { difficulty: "hard", seconds: 3, fullPay: true }), 75);
  assert.equal(recordingXp(E, { difficulty: "easy", seconds: 5, fullPay: false }, () => 0), 6);
  assert.equal(recordingXp(E, { difficulty: "easy", seconds: 5, fullPay: false }, () => 0.999), 12);
});

test("milk multiplies by the difficulty, halves rounding up", () => {
  assert.equal(scaled(E, 1, "easy"), 1);
  assert.equal(scaled(E, 1, "medium"), 2);
  assert.equal(scaled(E, 1, "hard"), 3);
  assert.equal(scaled(E, 5, "medium"), 8);
  assert.equal(scaled(E, 5, "hard"), 13);
});

test("levels: the edges of the default ladder", () => {
  assert.equal(levelThresholds(E).at(-1), 78_000);
  assert.deepEqual(levelInfo(E, 0), { level: 0, into: 0, needed: 1000, progress: 0, isMax: false });
  assert.deepEqual(levelInfo(E, 999), { level: 0, into: 999, needed: 1000, progress: 0.999, isMax: false });
  assert.deepEqual(levelInfo(E, 1000), { level: 1, into: 0, needed: 2000, progress: 0, isMax: false });
  const last = levelInfo(E, 77_999);
  assert.deepEqual([last.level, last.into, last.needed, last.isMax], [11, 11_999, 12_000, false]);
  assert.deepEqual(levelInfo(E, 78_000), { level: 12, into: 0, needed: 0, progress: 1, isMax: true });
  assert.deepEqual(levelInfo(E, 100_000), { level: 12, into: 22_000, needed: 0, progress: 1, isMax: true });
});

test("a level gives everything up to and including it", () => {
  assert.deepEqual(unlockedBy(E, 0), []);
  assert.deepEqual(unlockedBy(E, 2), ["scarf", "beanie"]);
});

test("sentence lengths run from marker to marker, the last to the end of the audio", () => {
  assert.deepEqual(sentenceSeconds([0, 3, 10], 20), [3, 7, 10]);
  assert.deepEqual(sentenceSeconds([0, 3], undefined), [3, Infinity]);
  assert.deepEqual(sentenceSeconds([0, 3], null), [3, Infinity]);
  // no markers: the whole audio is one sentence
  assert.deepEqual(sentenceSeconds([], 12), [12]);
  assert.deepEqual(sentenceSeconds([], null), [Infinity]);
});

test("the maths of a whole part", () => {
  const all = { audio: true, vocab: true, comic: true };
  assert.deepEqual(partMaths(E, { difficulty: "easy", short: 1, long: 2, quizzes: all }), {
    listen: { 1: 50, 2: 100, 3: 150 },
    laterListen: { min: 18, max: 36 },
    quizzes: 750,
    recording: 150,
    mostXp: 1200,
    mostMilk: 10,
  });
  const hard = partMaths(E, { difficulty: "hard", short: 1, long: 2, quizzes: all });
  assert.deepEqual([hard.listen[1], hard.quizzes, hard.mostMilk], [125, 1875, 28]);
  const none = partMaths(E, { difficulty: "easy", short: 0, long: 1, quizzes: { audio: false, vocab: false, comic: false } });
  assert.deepEqual([none.quizzes, none.mostMilk], [0, 7]);
});
