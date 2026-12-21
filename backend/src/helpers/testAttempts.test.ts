import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  availableAt,
  buildPlan,
  markAttempt,
  markDictation,
  mergeAnswers,
  pickItems,
  readAnswers,
  readClip,
  recordingCount,
  studentView,
} from "./testAttempts.js";
import type { TestAttempt, TestTask } from "../db/schema.js";

/** A repeatable stand-in for Math.random. */
function seeded(seed = 1) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

const choice = (id: string, kind: "quiz" | "gapFill" | "words", answer = 0) => ({
  id,
  kind,
  ...(kind === "quiz" ? { question: `Q ${id}` } : {}),
  ...(kind === "gapFill" ? { sentence: `S ___ ${id}` } : {}),
  ...(kind === "words" ? { phrase: `P ${id}` } : {}),
  options: [`${id}-a`, `${id}-b`, `${id}-c`, `${id}-d`],
  answer,
}) as TestTask;

const item = (id: string, genre: string, tasks: TestTask[]) => ({
  id,
  genre,
  audioKey: `testbank/B2/${id}/x.mp3`,
  durationSeconds: 90,
  title: `Title ${id}`,
  script: `Script ${id}`,
  tasks,
});

const b2Item = (id: string, genre = "dialogue") =>
  item(id, genre, [
    choice(`${id}q1`, "quiz", 1),
    choice(`${id}q2`, "quiz", 2),
    choice(`${id}g1`, "gapFill", 3),
    choice(`${id}w1`, "words", 0),
    { id: `${id}d1`, kind: "dictation" as const, start: 10, end: 14, answer: "I left my keys at home" },
    choice(`${id}q3`, "quiz", 0),
  ]);

describe("recordingCount", () => {
  it("stays inside the level's range and never pads with heard items", () => {
    for (let i = 0; i < 50; i++) {
      const n = recordingCount("B2", 10, seeded(i + 1));
      assert.ok(n! >= 3 && n! <= 4);
    }
    assert.equal(recordingCount("B2", 2), null, "fewer unseen than the low end");
    assert.equal(recordingCount("B2", 3, seeded(5)), 3, "capped by what is available");
  });
});

describe("pickItems", () => {
  it("takes different genres first", () => {
    const candidates = [
      b2Item("a", "dialogue"),
      b2Item("b", "dialogue"),
      b2Item("c", "dialogue"),
      b2Item("d", "story"),
      b2Item("e", "interview"),
    ];
    for (let i = 0; i < 20; i++) {
      const picked = pickItems(candidates, 3, seeded(i + 1));
      assert.equal(new Set(picked.map((p) => p.genre)).size, 3);
    }
  });
});

describe("buildPlan", () => {
  const plan = buildPlan("B2", [b2Item("a"), b2Item("b", "story")], seeded(7));

  it("asks a mix of the level's kinds about each recording, with unique keys", () => {
    assert.equal(plan.sections.length, 2);
    for (const section of plan.sections) {
      assert.equal(section.tasks.length, 4);
      // B2 uses all four kinds, so four tasks taken in turn are one of each.
      assert.deepEqual(new Set(section.tasks.map((t) => t.kind)), new Set(["quiz", "gapFill", "dictation", "words"]));
    }
    const keys = plan.sections.flatMap((s) => s.tasks.map((t) => t.key));
    assert.equal(new Set(keys).size, keys.length);
  });

  it("keeps each answer on the same option after shuffling", () => {
    const original = new Map(b2Item("a").tasks.concat(b2Item("b").tasks).map((t) => ["options" in t ? t.options[t.answer] : undefined, true]));
    for (const task of plan.sections.flatMap((s) => s.tasks)) {
      if (task.kind === "dictation") continue;
      assert.ok(original.has(task.options[task.answer]), `${task.key} points at the right option`);
    }
  });

  it("only uses kinds the level tests", () => {
    // A1 uses quiz and words.
    const a1 = buildPlan("A1", [b2Item("a")], seeded(3));
    assert.ok(a1.sections[0]!.tasks.every((t) => t.kind === "quiz" || t.kind === "words"));
  });
});

describe("readClip", () => {
  const plan = buildPlan("B2", [b2Item("a")], seeded(2));
  const dictation = plan.sections[0]!.tasks.find((t) => t.kind === "dictation");
  const quiz = plan.sections[0]!.tasks.find((t) => t.kind === "quiz");

  it("names a recording or a dictation clip, nothing else", () => {
    assert.equal(readClip(plan, "s0")!.task, null);
    assert.equal(readClip(plan, `s0:${dictation!.key}`)!.task, dictation);
    assert.equal(readClip(plan, `s0:${quiz!.key}`), null, "a quiz has no clip");
    assert.equal(readClip(plan, "s1"), null);
    assert.equal(readClip(plan, "x"), null);
    assert.equal(readClip(plan, 0), null);
  });
});

describe("answers", () => {
  const plan = buildPlan("B2", [b2Item("a")], seeded(4));
  const quiz = plan.sections[0]!.tasks.find((t) => t.kind === "quiz");
  const dictation = plan.sections[0]!.tasks.find((t) => t.kind === "dictation");

  it("takes an option index or dictation text, and refuses the rest", () => {
    assert.equal(readAnswers(plan, { [quiz!.key]: 2, [dictation!.key]: "hello" }).ok, true);
    assert.equal(readAnswers(plan, { [quiz!.key]: 4 }).ok, false);
    assert.equal(readAnswers(plan, { [quiz!.key]: "2" }).ok, false);
    assert.equal(readAnswers(plan, { [dictation!.key]: 1 }).ok, false);
    assert.equal(readAnswers(plan, { t999: 1 }).ok, false);
    assert.equal(readAnswers(plan, []).ok, false);
  });

  it("merges a save and clears with null", () => {
    assert.deepEqual(mergeAnswers({ t1: 1, t2: 2 }, { t2: null, t3: "x" }), { t1: 1, t3: "x" });
  });
});

describe("markDictation", () => {
  it("gives 2 for right, whatever the case and punctuation", () => {
    assert.equal(markDictation("i left my keys at home", "I left my keys at home."), 2);
    assert.equal(markDictation("I don’t know!", "I don't know"), 2);
  });
  it("gives 1 for one letter or one word off", () => {
    assert.equal(markDictation("I left my keyz at home", "I left my keys at home"), 1);
    assert.equal(markDictation("I left keys at home", "I left my keys at home"), 1, "a word missing");
    assert.equal(markDictation("I left my car keys at home", "I left my keys at home"), 1, "a word extra");
  });
  it("gives 0 for more, and for nothing", () => {
    assert.equal(markDictation("I left keys home", "I left my keys at home"), 0);
    assert.equal(markDictation("", "I left my keys at home"), 0);
    assert.equal(markDictation(undefined, "hello"), 0);
    assert.equal(markDictation("help", "hello"), 0, "short answers get no letter of slack");
  });
});

describe("markAttempt and the student's view", () => {
  const plan = buildPlan("B2", [b2Item("a")], seeded(9));
  const tasks = plan.sections[0]!.tasks;
  const allRight = Object.fromEntries(tasks.map((t) => [t.key, t.answer]));

  it("adds up points against the level's pass mark", () => {
    const full = markAttempt("B2", plan, allRight);
    assert.equal(full.maxScore, 5, "three choices at 1, one dictation at 2");
    assert.equal(full.score, 5);
    assert.equal(full.passed, true);
    const none = markAttempt("B2", plan, {});
    assert.equal(none.score, 0);
    assert.equal(none.passed, false);
  });

  const attempt = {
    id: "x",
    level: "B2",
    status: "in_progress",
    plan,
    plays: { s0: 1 },
    answers: {},
    startedAt: new Date(),
    deadlineAt: new Date(),
  };

  it("hides answers, scripts, ids and keys while in progress", () => {
    const view = JSON.stringify(studentView(attempt as unknown as TestAttempt));
    assert.equal(view.includes("Script a"), false);
    assert.equal(view.includes("testbank/"), false);
    assert.equal(view.includes('"itemId"'), false);
    assert.equal(view.includes("I left my keys"), false);
    assert.equal(view.includes('"correct"'), false);
    assert.equal(view.includes('"answer"'), false);
    assert.equal(studentView(attempt as unknown as TestAttempt).sections[0]!.playsLeft, 1, "B2 allows 2 plays, one used");
  });

  it("shows everything once submitted", () => {
    const view = studentView({
      ...attempt,
      status: "submitted",
      answers: allRight,
      score: 5,
      maxScore: 5,
      passed: true,
      timedOut: false,
      submittedAt: new Date(),
    } as unknown as TestAttempt);
    assert.equal(view.sections[0]!.script, "Script a");
    assert.ok(view.sections[0]!.tasks.every((t) => "points" in t && t.points === t.maxPoints && "correct" in t));
    assert.equal(view.result!.percent, 100);
  });
});

describe("availableAt", () => {
  it("waits a day after the last attempt at a level", () => {
    const now = new Date("2026-12-18T12:00:00Z");
    assert.equal(availableAt(null, now), null);
    assert.equal(availableAt(new Date("2026-12-17T11:00:00Z"), now), null);
    assert.deepEqual(availableAt(new Date("2026-12-18T10:00:00Z"), now), new Date("2026-12-19T10:00:00Z"));
  });
});
