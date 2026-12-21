// config/testLevels.ts
//
// The listening tests' levels and the rules each is taken under: the server's
// copy, and the one that counts once tests run (plays are counted and scores
// marked here, never in the browser). docs/testing-engine.md has the design.
//
// src/modules/testing/testLevels.ts holds the same list for the page that
// explains the tests; src/modules/testing/testLevels.test.ts fails when the
// two disagree.

export const TEST_LEVEL_IDS = ["A1", "A2", "B1", "B2", "C1"] as const;
export type TestLevelId = (typeof TEST_LEVEL_IDS)[number];

export const TEST_TASK_KINDS = ["quiz", "gapFill", "dictation", "words"] as const;
export type TestTaskKind = (typeof TEST_TASK_KINDS)[number];

export const TEST_ITEM_GENRES = ["dialogue", "monologue", "announcement", "interview", "story"] as const;
export type TestItemGenre = (typeof TEST_ITEM_GENRES)[number];

/**
 * audios: recordings in one test, fewest to most. plays: how many times each
 * may be played, the first included. totalMinutes: the whole test, roughly.
 * passPercent: share of points needed for the certificate. tasks: the kinds a
 * test at this level mixes.
 */
export interface TestLevel {
  id: TestLevelId;
  audios: readonly [low: number, high: number];
  plays: number;
  totalMinutes: number;
  passPercent: number;
  tasks: readonly TestTaskKind[];
}

export const TEST_LEVELS: readonly TestLevel[] = [
  { id: "A1", audios: [1, 2], plays: 3, totalMinutes: 10, passPercent: 70, tasks: ["quiz", "words"] },
  { id: "A2", audios: [2, 3], plays: 3, totalMinutes: 15, passPercent: 70, tasks: ["quiz", "words", "gapFill"] },
  { id: "B1", audios: [3, 3], plays: 2, totalMinutes: 20, passPercent: 70, tasks: ["quiz", "gapFill", "dictation"] },
  { id: "B2", audios: [3, 4], plays: 2, totalMinutes: 25, passPercent: 75, tasks: ["quiz", "gapFill", "dictation", "words"] },
  { id: "C1", audios: [4, 5], plays: 1, totalMinutes: 30, passPercent: 75, tasks: ["quiz", "gapFill", "dictation", "words"] },
];

/** The level with this id, or null: `id` is often straight from a request. */
export const testLevel = (id: unknown): TestLevel | null => TEST_LEVELS.find((level) => level.id === id) ?? null;
