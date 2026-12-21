// helpers/testAttempts.ts
//
// The pure half of taking a listening test (docs/testing-engine.md §5): how a
// test is put together from items, what the student is shown of it, how plays
// are limited and how it is marked. No database and no request, so all of it
// is unit-tested in testAttempts.test.ts; controllers/testing.controller.ts
// does the reading and writing.
//
// Secrets stay in the plan. The student's view never carries an answer, a
// script, an item id or an audio key until the attempt is submitted; after
// that it shows everything, which is safe because the student will never be
// given those items again.

import { testLevel, type TestTaskKind } from "../config/testLevels.js";
import type { TestAttempt, TestItem, TestPlan, TestPlanTask, TestTask } from "../db/schema.js";

type Rng = () => number;
type PlanSection = TestPlan["sections"][number];
type DictationTask = Extract<TestPlanTask, { kind: "dictation" }>;
/** Answers by task key: an option index, or a dictation's text. */
export type Answers = Record<string, number | string>;

// Every level id these functions get is a stored attempt's or one the
// controller already checked with testLevel(), so `testLevel(...)!` below
// cannot be null.

/** Tasks asked about one recording. */
export const TASKS_PER_SECTION = 4;
/** The level's time, times this, is the deadline: room to think, not to stall. */
export const DEADLINE_FACTOR = 1.5;
/** Answers that reach the server this late after the deadline still count (a slow network). */
export const DEADLINE_GRACE_MS = 30 * 1000;
/** Hours after a submitted attempt before the same level can be taken again. */
export const COOLDOWN_HOURS = 24;
export const MAX_DICTATION_ANSWER = 300;

// ── building a test ─────────────────────────────────────────────────────────

/** A shuffled copy (Fisher–Yates). `rng` returns [0, 1), like Math.random. */
export function shuffle<T>(list: readonly T[], rng: Rng = Math.random): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

/**
 * How many recordings this test has: a random count in the level's range,
 * or null when the student has fewer unseen items than the range's low end
 * (a test is never padded with something heard before).
 */
export function recordingCount(level: string, available: number, rng: Rng = Math.random): number | null {
  const [low, high] = testLevel(level)!.audios;
  if (available < low) return null;
  const top = Math.min(high, available);
  return low + Math.floor(rng() * (top - low + 1));
}

/** `count` items, as many different genres first as there are. */
export function pickItems<T extends { genre: string }>(candidates: readonly T[], count: number, rng: Rng = Math.random): T[] {
  const shuffled = shuffle(candidates, rng);
  const picked: T[] = [];
  const genres = new Set<string>();
  for (const item of shuffled) {
    if (picked.length === count) break;
    if (!genres.has(item.genre)) {
      picked.push(item);
      genres.add(item.genre);
    }
  }
  for (const item of shuffled) {
    if (picked.length === count) break;
    if (!picked.includes(item)) picked.push(item);
  }
  return picked;
}

/** Up to `count` tasks, taking the level's kinds in turn so a section is mixed. */
function pickTasks(tasks: TestTask[], kinds: readonly TestTaskKind[], count: number, rng: Rng): TestTask[] {
  const byKind = new Map(shuffle(kinds, rng).map((k) => [k, shuffle(tasks.filter((t) => t.kind === k), rng)]));
  const picked: TestTask[] = [];
  while (picked.length < count && [...byKind.values()].some((list) => list.length > 0)) {
    for (const list of byKind.values()) {
      if (picked.length < count && list.length > 0) picked.push(list.shift()!);
    }
  }
  return shuffle(picked, rng);
}

/** Options in a new order, with the answer pointing at the same option. */
function shuffleOptions(task: { options: string[]; answer: number }, rng: Rng): { options: string[]; answer: number } {
  const order = shuffle(task.options.map((_, i) => i), rng);
  return { options: order.map((i) => task.options[i]!), answer: order.indexOf(task.answer) };
}

/** The plan of a new attempt (see TestPlan in db/schema.ts). */
export function buildPlan(
  level: string,
  items: Pick<TestItem, "id" | "audioKey" | "durationSeconds" | "title" | "script" | "tasks">[],
  rng: Rng = Math.random,
): TestPlan {
  const { tasks: kinds } = testLevel(level)!;
  let n = 0;
  return {
    sections: items.map((item) => ({
      itemId: item.id,
      // Only approved items reach a test, and an approved item always has its
      // recording (the test_item_approved_has_audio check).
      audioKey: item.audioKey!,
      durationSeconds: item.durationSeconds!,
      title: item.title,
      script: item.script,
      tasks: pickTasks(item.tasks, kinds, TASKS_PER_SECTION, rng).map((task): TestPlanTask => {
        const key = `t${++n}`;
        switch (task.kind) {
          case "quiz":
            return { key, kind: "quiz", question: task.question, ...shuffleOptions(task, rng) };
          case "gapFill":
            return { key, kind: "gapFill", sentence: task.sentence, ...shuffleOptions(task, rng) };
          case "words":
            return { key, kind: "words", phrase: task.phrase, ...shuffleOptions(task, rng) };
          case "dictation":
            return { key, kind: "dictation", start: task.start, end: task.end, answer: task.answer };
        }
        throw new Error(`unknown task kind ${(task as TestTask).kind}`);
      }),
    })),
  };
}

export function deadlineFor(level: string, startedAt: Date): Date {
  return new Date(startedAt.getTime() + testLevel(level)!.totalMinutes * DEADLINE_FACTOR * 60 * 1000);
}

/** When the level can be taken again after `lastSubmittedAt`, or null if it can now. */
export function availableAt(lastSubmittedAt: Date | null, now: Date = new Date()): Date | null {
  if (!lastSubmittedAt) return null;
  const at = new Date(lastSubmittedAt.getTime() + COOLDOWN_HOURS * 60 * 60 * 1000);
  return at > now ? at : null;
}

// ── plays ───────────────────────────────────────────────────────────────────

/**
 * What a clip id names: "s0" is section 0's recording, "s0:t3" the dictation
 * clip of task t3 in section 0. Null for anything else.
 */
export function readClip(plan: TestPlan, clip: unknown): { section: PlanSection; task: DictationTask | null } | null {
  if (typeof clip !== "string") return null;
  const match = /^s(\d+)(?::(t\d+))?$/.exec(clip);
  if (!match) return null;
  const section = plan.sections[Number(match[1])];
  if (!section) return null;
  if (!match[2]) return { section, task: null };
  const task = section.tasks.find((t): t is DictationTask => t.key === match[2] && t.kind === "dictation");
  return task ? { section, task } : null;
}

const playsLeft = (attempt: Pick<TestAttempt, "level" | "plays">, clip: string): number =>
  Math.max(0, testLevel(attempt.level)!.plays - (attempt.plays[clip] ?? 0));

// ── answers ─────────────────────────────────────────────────────────────────

/**
 * The answers in a save, checked against the plan: a choice is an option
 * index, a dictation is text. `null` clears an answer.
 */
export function readAnswers(
  plan: TestPlan,
  body: unknown,
): { ok: true; answers: Record<string, number | string | null> } | { ok: false; error: string } {
  if (!body || typeof body !== "object" || Array.isArray(body)) return { ok: false, error: "answers must be an object." };
  const tasks = new Map(plan.sections.flatMap((s) => s.tasks).map((t) => [t.key, t]));
  const answers: Record<string, number | string | null> = {};
  for (const [key, value] of Object.entries(body)) {
    const task = tasks.get(key);
    if (!task) return { ok: false, error: `No task ${key} in this test.` };
    if (value === null) {
      answers[key] = null;
    } else if (task.kind === "dictation") {
      if (typeof value !== "string" || value.length > MAX_DICTATION_ANSWER) {
        return { ok: false, error: `${key}: a dictation answer is text of at most ${MAX_DICTATION_ANSWER} characters.` };
      }
      answers[key] = value;
    } else {
      if (!Number.isInteger(value) || value < 0 || value >= task.options.length) {
        return { ok: false, error: `${key}: the answer is the index of an option.` };
      }
      answers[key] = value;
    }
  }
  return { ok: true, answers };
}

/** Saved answers with a new save merged in; a null removes one. */
export function mergeAnswers(saved: Answers, update: Record<string, number | string | null>): Answers {
  const out = { ...saved };
  for (const [key, value] of Object.entries(update)) {
    if (value === null) delete out[key];
    else out[key] = value;
  }
  return out;
}

// ── marking ─────────────────────────────────────────────────────────────────

/** Points for each kind of task, right. */
export const POINTS: Record<TestTaskKind, number> = { quiz: 1, gapFill: 1, words: 1, dictation: 2 };

const APOSTROPHES = /[‘’‛ʼ`´]/g;

/**
 * What a typed answer is compared as: lowercase, straight apostrophes, no
 * . , ! ? and single spaces. The same as normalizeSpelling in the app's
 * src/modules/vocab/dictation.ts (a test there keeps them equal), plus the
 * other punctuation a sentence brings (; : " and dashes).
 */
export function normalizeTyped(raw: unknown): string {
  return String(raw)
    .replace(APOSTROPHES, "'")
    .replace(/[.,!?]/g, "")
    .replace(/[;:"“”«»—–]/g, " ")
    .replace(/(^|\s)-+|-+(?=\s|$)/g, " ")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

function editDistance(a: string | readonly string[], b: string | readonly string[]): number {
  if (a === b) return 0;
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;
  let prev: number[] = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row: number[] = [i];
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(prev[j]! + 1, row[j - 1]! + 1, prev[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = row;
  }
  return prev[b.length]!;
}

/**
 * Points for a dictation, out of 2:
 *   2  exactly right, once case and punctuation are set aside;
 *   1  nearly: one letter off in an answer of 5 letters or more (the app's own
 *      dictation rule), or one word wrong, missing or extra in a sentence of
 *      4 words or more;
 *   0  anything else, and an empty answer.
 */
export function markDictation(answer: unknown, expected: string): number {
  const a = normalizeTyped(answer ?? "");
  const e = normalizeTyped(expected);
  if (!a) return 0;
  if (a === e) return 2;
  if (e.replace(/ /g, "").length >= 5 && editDistance(a, e) === 1) return 1;
  const expectedWords = e.split(" ");
  if (expectedWords.length >= 4 && editDistance(a.split(" "), expectedWords) === 1) return 1;
  return 0;
}

/** Marks every task. `answers` keyed by task key. */
export function markAttempt(
  level: string,
  plan: TestPlan,
  answers: Answers,
): { score: number; maxScore: number; percent: number; passed: boolean; results: Record<string, number> } {
  const results: Record<string, number> = {};
  let score = 0;
  let maxScore = 0;
  for (const task of plan.sections.flatMap((s) => s.tasks)) {
    const max = POINTS[task.kind];
    const given = answers[task.key];
    const points =
      task.kind === "dictation" ? markDictation(given, task.answer) : given === task.answer ? max : 0;
    results[task.key] = points;
    score += points;
    maxScore += max;
  }
  const percent = maxScore === 0 ? 0 : Math.round((score / maxScore) * 100);
  return { score, maxScore, percent, passed: percent >= testLevel(level)!.passPercent, results };
}

// ── what the student sees ───────────────────────────────────────────────────

/**
 * An attempt as the student may see it. In progress: the tasks without their
 * answers, plays left per clip, the saved answers and the deadline. Submitted:
 * the same with the right answers, the points per task, the scripts and the
 * score added.
 */
export function studentView(attempt: TestAttempt) {
  const level = testLevel(attempt.level)!;
  const done = attempt.status === "submitted";
  const marks = done ? markAttempt(attempt.level, attempt.plan, attempt.answers).results : null;

  return {
    id: attempt.id,
    level: attempt.level,
    status: attempt.status,
    startedAt: attempt.startedAt,
    deadlineAt: attempt.deadlineAt,
    playsPerClip: level.plays,
    answers: attempt.answers,
    sections: attempt.plan.sections.map((section, i) => ({
      clip: `s${i}`,
      durationSeconds: section.durationSeconds,
      playsLeft: playsLeft(attempt, `s${i}`),
      ...(done ? { title: section.title, script: section.script } : {}),
      tasks: section.tasks.map((task) => {
        const shown =
          task.kind === "dictation"
            ? {
                key: task.key,
                kind: task.kind,
                clip: `s${i}:${task.key}`,
                clipSeconds: Math.round((task.end - task.start) * 10) / 10,
                playsLeft: playsLeft(attempt, `s${i}:${task.key}`),
              }
            : {
                key: task.key,
                kind: task.kind,
                ...(task.kind === "quiz" ? { question: task.question } : {}),
                ...(task.kind === "gapFill" ? { sentence: task.sentence } : {}),
                ...(task.kind === "words" ? { phrase: task.phrase } : {}),
                options: task.options,
              };
        return done
          ? { ...shown, correct: task.answer, points: marks![task.key], maxPoints: POINTS[task.kind] }
          : shown;
      }),
    })),
    result: done
      ? {
          score: attempt.score,
          maxScore: attempt.maxScore,
          percent: attempt.maxScore ? Math.round((attempt.score! / attempt.maxScore) * 100) : 0,
          passed: attempt.passed,
          passPercent: level.passPercent,
          timedOut: attempt.timedOut,
          submittedAt: attempt.submittedAt,
        }
      : null,
  };
}
