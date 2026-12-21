import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { canMove, itemProblems, readItemPatch } from "./testItems.js";

const quiz = (over = {}) => ({
  id: "q1",
  kind: "quiz" as const,
  question: "Where are they?",
  options: ["At home", "At work", "In a shop", "On a bus"],
  answer: 2,
  ...over,
});

const ready = (over = {}) => ({
  level: "A1",
  title: "Buying bread",
  script: "A: Hello. B: Hi.",
  audioKey: "testbank/A1/x/abc.mp3",
  durationSeconds: 40,
  tasks: [quiz({ id: "a" }), quiz({ id: "b" }), quiz({ id: "c" }), quiz({ id: "d" })],
  ...over,
});

const codes = (item: Parameters<typeof itemProblems>[0]) => itemProblems(item).map((p) => p.code);

describe("readItemPatch", () => {
  it("copies only the fields that were sent", () => {
    assert.deepEqual(readItemPatch({ title: "T" }), { ok: true, patch: { title: "T" } });
  });

  it("accepts a half-written task, so work can be saved", () => {
    const result = readItemPatch({ tasks: [quiz({ question: "", options: ["", "", "", ""] })] });
    assert.equal(result.ok, true);
  });

  it("drops fields a task kind does not have", () => {
    const result = readItemPatch({ tasks: [{ ...quiz(), extra: 1 }] });
    assert.ok(result.ok);
    assert.equal("extra" in result.patch.tasks![0]!, false);
  });

  for (const [label, body] of [
    ["an unknown level", { level: "D1" }],
    ["an unknown genre", { genre: "song" }],
    ["a title too long", { title: "x".repeat(121) }],
    ["tasks that are not a list", { tasks: {} }],
    ["an unknown kind", { tasks: [{ ...quiz(), kind: "essay" }] }],
    ["three options", { tasks: [quiz({ options: ["a", "b", "c"] })] }],
    ["an answer out of range", { tasks: [quiz({ answer: 4 })] }],
    ["a task with no id", { tasks: [quiz({ id: "" })] }],
    ["two tasks with one id", { tasks: [quiz(), quiz()] }],
    ["a dictation without numbers", { tasks: [{ id: "d", kind: "dictation", start: "1", end: 2, answer: "x" }] }],
  ]) {
    it(`refuses ${label}`, () => {
      assert.equal(readItemPatch(body).ok, false);
    });
  }
});

describe("itemProblems", () => {
  it("is empty for a complete item", () => {
    assert.deepEqual(itemProblems(ready()), []);
  });

  it("asks for audio, a title, a script and enough tasks", () => {
    assert.deepEqual(codes(ready({ audioKey: null, title: " ", script: "", tasks: [] })), [
      "noAudio",
      "noTitle",
      "noScript",
      "tooFewTasks",
    ]);
  });

  it("does not count tasks of a kind the level does not use", () => {
    // A1 uses quiz and words, not dictation.
    const dictation = { id: "d", kind: "dictation" as const, start: 1, end: 3, answer: "hello" };
    const problems = itemProblems(ready({ tasks: [quiz({ id: "a" }), quiz({ id: "b" }), quiz({ id: "c" }), dictation] }));
    assert.deepEqual(
      problems.map((p) => [p.task, p.code]),
      [[null, "tooFewTasks"], [3, "kindNotUsed"]],
    );
  });

  it("finds empty and repeated options", () => {
    assert.deepEqual(codes(ready({ tasks: [...ready().tasks, quiz({ id: "e", options: ["a", "", "c", "d"] })] })), ["optionEmpty"]);
    assert.deepEqual(codes(ready({ tasks: [...ready().tasks, quiz({ id: "e", options: ["a", " A ", "c", "d"] })] })), ["optionsSame"]);
  });

  it("wants exactly one gap in a gap-fill sentence", () => {
    const gap = (sentence: string) => ({ id: "g", kind: "gapFill" as const, sentence, options: ["a", "b", "c", "d"], answer: 0 });
    const level = (sentence: string) => codes(ready({ level: "A2", tasks: [...ready().tasks, gap(sentence)] }));
    assert.deepEqual(level("I ___ bread."), []);
    assert.deepEqual(level("I need bread."), ["gapCount"]);
    assert.deepEqual(level("I ___ ___."), ["gapCount"]);
  });

  it("checks a dictation clip against the audio", () => {
    const clip = (start: number, end: number) => ({ id: "d", kind: "dictation" as const, start, end, answer: "hello" });
    const level = (start: number, end: number) => codes(ready({ level: "B1", tasks: [...ready().tasks, clip(start, end)] }));
    assert.deepEqual(level(1, 3), []);
    assert.deepEqual(level(3, 1), ["clipBackwards"]);
    assert.deepEqual(level(1, 30), ["clipTooLong"]);
    assert.deepEqual(level(35, 45), ["clipPastEnd"]);
  });
});

describe("canMove", () => {
  it("lets an approved item go back to draft or retire, never straight back from retired", () => {
    assert.equal(canMove("draft", "approved"), true);
    assert.equal(canMove("approved", "draft"), true);
    assert.equal(canMove("approved", "retired"), true);
    assert.equal(canMove("retired", "approved"), false);
    assert.equal(canMove("retired", "draft"), true);
    assert.equal(canMove("draft", "draft"), false);
  });
});
