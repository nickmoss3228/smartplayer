// helpers/testItems.ts
//
// The rules for a listening-test item (db table test_item): what the Test Bank
// may save, and what an item needs before it can be approved. Pure: no
// database, no request, so both halves are unit-tested in testItems.test.ts.
//
// Two levels of strictness, on purpose:
//
//   readItemPatch  runs on every save. It refuses only what is malformed (a
//                  wrong type, an unknown kind, an answer index out of range,
//                  a field far too long), so half-written work can be saved.
//   itemProblems   lists what is still missing or wrong (a blank question, two
//                  identical options, a gap sentence with no gap, too few
//                  tasks, no audio). The Test Bank shows the list next to the
//                  item, and an item with any problem cannot be approved.
//
// A task, by kind (every kind carries a client-made `id`, unique in the item):
//
//   quiz       question, 4 options, answer (index of the right option)
//   gapFill    sentence with one gap written as ___, 4 options, answer
//   words      phrase as said in the recording, 4 meanings in Russian, answer
//   dictation  start and end (seconds) of the clip to play, answer (what is said)

import { TEST_ITEM_GENRES, TEST_LEVEL_IDS, TEST_TASK_KINDS, testLevel } from "../config/testLevels.js";
import type { TestItem, TestTask } from "../db/schema.js";
import type { TestItemPatch, TestItemStatus } from "../db/repos/testItems.repo.js";

export const OPTION_COUNT = 4;
export const MIN_TASKS = 4;
export const MAX_TASKS = 40;
export const GAP = "___";
/** A dictation clip longer than this is not dictation any more. */
export const MAX_DICTATION_SECONDS = 20;

const MAX: Record<"title" | "topic" | "script" | "id" | "text" | "option" | "answer", number> = { title: 120, topic: 120, script: 20000, id: 40, text: 500, option: 200, answer: 200 };

class PatchError extends Error {}

const fail: (message: string) => never = (message) => {
  throw new PatchError(message);
};

const isText = (value: unknown, max: number): value is string => typeof value === "string" && value.length <= max;

function readOptions(task: Record<string, unknown>, where: string): { options: string[]; answer: number } {
  const { options, answer } = task;
  if (!Array.isArray(options) || options.length !== OPTION_COUNT) {
    fail(`${where}: options must be a list of ${OPTION_COUNT}.`);
  }
  if (!options.every((o) => isText(o, MAX.option))) {
    fail(`${where}: every option must be text of at most ${MAX.option} characters.`);
  }
  if (!Number.isInteger(answer) || (answer as number) < 0 || (answer as number) >= OPTION_COUNT) {
    fail(`${where}: answer must be the index of one of the options (0 to ${OPTION_COUNT - 1}).`);
  }
  return { options: [...options], answer: answer as number };
}

function readTask(task: Record<string, unknown>, index: number): TestTask {
  const where = `Task ${index + 1}`;
  if (!task || typeof task !== "object" || Array.isArray(task)) fail(`${where}: not an object.`);
  if (typeof task.id !== "string" || !task.id.trim() || task.id.length > MAX.id) {
    fail(`${where}: id must be non-empty text of at most ${MAX.id} characters.`);
  }
  const base = { id: task.id };

  switch (task.kind) {
    case "quiz":
      if (!isText(task.question, MAX.text)) fail(`${where}: question must be text of at most ${MAX.text} characters.`);
      return { ...base, kind: "quiz", question: task.question, ...readOptions(task, where) };
    case "gapFill":
      if (!isText(task.sentence, MAX.text)) fail(`${where}: sentence must be text of at most ${MAX.text} characters.`);
      return { ...base, kind: "gapFill", sentence: task.sentence, ...readOptions(task, where) };
    case "words":
      if (!isText(task.phrase, MAX.option)) fail(`${where}: phrase must be text of at most ${MAX.option} characters.`);
      return { ...base, kind: "words", phrase: task.phrase, ...readOptions(task, where) };
    case "dictation": {
      const { start, end } = task;
      if (typeof start !== "number" || typeof end !== "number" || !Number.isFinite(start) || !Number.isFinite(end)) {
        fail(`${where}: start and end must be numbers of seconds.`);
      }
      if (start < 0 || end < 0) fail(`${where}: start and end cannot be negative.`);
      if (!isText(task.answer, MAX.answer)) fail(`${where}: answer must be text of at most ${MAX.answer} characters.`);
      return { ...base, kind: "dictation", start, end, answer: task.answer };
    }
    default:
      return fail(`${where}: kind must be one of ${TEST_TASK_KINDS.join(", ")}.`);
  }
}

/**
 * The fields of a save, checked and copied. Only the fields present in `body`
 * are returned, so a save can change one field without sending the rest.
 */
export function readItemPatch(body: unknown): { ok: true; patch: TestItemPatch } | { ok: false; error: string } {
  try {
    if (!body || typeof body !== "object" || Array.isArray(body)) fail("Body must be an object.");
    const patch: TestItemPatch = {};

    if ("level" in body) {
      if (!(TEST_LEVEL_IDS as readonly unknown[]).includes(body.level)) fail(`level must be one of ${TEST_LEVEL_IDS.join(", ")}.`);
      patch.level = body.level as string;
    }
    if ("genre" in body) {
      if (!(TEST_ITEM_GENRES as readonly unknown[]).includes(body.genre)) fail(`genre must be one of ${TEST_ITEM_GENRES.join(", ")}.`);
      patch.genre = body.genre as string;
    }
    for (const field of ["title", "topic", "script"] as const) {
      if (!(field in body)) continue;
      if (!isText((body as Record<string, unknown>)[field], MAX[field])) fail(`${field} must be text of at most ${MAX[field]} characters.`);
      patch[field] = (body as Record<string, unknown>)[field] as string;
    }
    if ("tasks" in body) {
      if (!Array.isArray(body.tasks)) fail("tasks must be a list.");
      if (body.tasks.length > MAX_TASKS) fail(`An item holds at most ${MAX_TASKS} tasks.`);
      const tasks = body.tasks.map(readTask);
      const ids = new Set(tasks.map((t) => t.id));
      if (ids.size !== tasks.length) fail("Every task needs its own id.");
      patch.tasks = tasks;
    }
    return { ok: true, patch };
  } catch (error) {
    if (error instanceof PatchError) return { ok: false, error: error.message };
    throw error;
  }
}

const blank = (value: unknown): boolean => typeof value !== "string" || !value.trim();
const same = (value: string): string => value.trim().toLowerCase().replace(/\s+/g, " ");

function optionProblems(task: { options: string[] }): Omit<ItemProblem, "task">[] {
  if (task.options.some(blank)) return [{ code: "optionEmpty" }];
  if (new Set(task.options.map(same)).size !== task.options.length) return [{ code: "optionsSame" }];
  return [];
}

/** One thing standing between an item and approval (see itemProblems). */
export interface ItemProblem {
  task: number | null;
  code: string;
  params?: Record<string, string | number>;
}

/**
 * What stands between this item and approval, as a list of
 * `{ task, code, params? }`: `task` is the task's index, or null for the item
 * as a whole; `code` is a key the Test Bank translates (studio testBank.problems).
 * Empty means the item can be approved.
 */
export function itemProblems(
  item: Pick<TestItem, "audioKey" | "durationSeconds" | "title" | "script" | "level" | "tasks">,
): ItemProblem[] {
  const problems: ItemProblem[] = [];
  const add = (task: number | null, code: string, params?: ItemProblem["params"]) => problems.push(params ? { task, code, params } : { task, code });

  if (!item.audioKey || item.durationSeconds == null) add(null, "noAudio");
  if (blank(item.title)) add(null, "noTitle");
  if (blank(item.script)) add(null, "noScript");

  const level = testLevel(item.level);
  const kinds: readonly string[] = level?.tasks ?? [];
  const tasks: TestTask[] = Array.isArray(item.tasks) ? item.tasks : [];
  const usable = tasks.filter((t) => kinds.includes(t.kind)).length;
  if (usable < MIN_TASKS) {
    add(null, "tooFewTasks", { min: MIN_TASKS, count: usable, level: item.level, kinds: kinds.join(", ") });
  }

  tasks.forEach((task, i) => {
    const found: Omit<ItemProblem, "task">[] = [];
    if (!kinds.includes(task.kind)) found.push({ code: "kindNotUsed", params: { level: item.level, kind: task.kind } });
    switch (task.kind) {
      case "quiz":
        if (blank(task.question)) found.push({ code: "questionEmpty" });
        found.push(...optionProblems(task));
        break;
      case "gapFill": {
        if (blank(task.sentence)) found.push({ code: "sentenceEmpty" });
        else {
          const gaps = task.sentence.split(GAP).length - 1;
          if (gaps !== 1) found.push({ code: "gapCount", params: { gap: GAP, count: gaps } });
        }
        found.push(...optionProblems(task));
        break;
      }
      case "words":
        if (blank(task.phrase)) found.push({ code: "phraseEmpty" });
        found.push(...optionProblems(task));
        break;
      case "dictation":
        if (blank(task.answer)) found.push({ code: "answerEmpty" });
        if (task.end <= task.start) found.push({ code: "clipBackwards" });
        else if (task.end - task.start > MAX_DICTATION_SECONDS) {
          found.push({ code: "clipTooLong", params: { max: MAX_DICTATION_SECONDS } });
        }
        if (item.durationSeconds != null && task.end > item.durationSeconds + 0.25) found.push({ code: "clipPastEnd" });
        break;
    }
    for (const { code, params } of found) add(i, code, params);
  });

  return problems;
}

/**
 * Which status changes the Test Bank may make. An approved item goes back to
 * draft to be edited, and is retired rather than deleted.
 */
export const STATUS_MOVES: Record<string, readonly TestItemStatus[] | undefined> = {
  draft: ["approved", "retired"],
  approved: ["draft", "retired"],
  retired: ["draft"],
};

export const canMove = (from: string, to: unknown): to is TestItemStatus =>
  (STATUS_MOVES[from] ?? []).includes(to as TestItemStatus);
