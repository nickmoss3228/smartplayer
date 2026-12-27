// applySentences: what hearing sentences does to a learner's state in a part.
// Pure; no database is touched.

import assert from "node:assert/strict";
import { test } from "node:test";

import { DEFAULT_ECONOMY as E } from "../api/economyMath.js";
import { applySentences, freshListening, type HeardSentence, type ListeningState } from "./experience.js";

// short, long, long
const SECONDS = [3, 7, 10];

const once = (...indexes: number[]): HeardSentence[] => indexes.map((index) => ({ index, repeats: 1 }));

const apply = (before: ListeningState, sent: HeardSentence[], random = 0, seconds = SECONDS) =>
  applySentences(E, "easy", seconds, before, sent, () => random);

const paid = (out: ReturnType<typeof apply>) => out.perSentence.map((s) => s.xp);

test("hearing every sentence finishes the listen and starts the next one empty", () => {
  const out = apply(freshListening(), once(0, 1, 2));
  assert.deepEqual(paid(out), [10, 20, 20]);
  assert.equal(out.listening, 50);
  assert.equal(out.recording, 0);
  assert.deepEqual(out.finished, [{ listen: 1, xp: 50 }]);
  assert.deepEqual(out.state, { ...freshListening(), fullListens: 1, best: [1, 1, 1] });
});

test("a skipped sentence keeps the listen open until it is heard", () => {
  const part = apply(freshListening(), once(0, 2));
  assert.deepEqual(part.finished, []);
  assert.deepEqual(part.state.heard, [0, 2]);
  assert.equal(part.state.listenXp, 30);

  const rest = apply(part.state, once(1));
  assert.deepEqual(rest.finished, [{ listen: 1, xp: 50 }]);
  assert.deepEqual(rest.state.heard, []);
  assert.equal(rest.state.listenXp, 0);
});

test("the same sentence twice in one listen pays low the second time", () => {
  const out = apply(freshListening(), once(1, 1));
  assert.deepEqual(paid(out), [20, 2]);
  assert.deepEqual(out.state.heard, [1]);
});

test("the second listen pays in full, the third pays low", () => {
  const first = apply(freshListening(), once(0, 1, 2));
  const second = apply(first.state, once(0, 1, 2));
  assert.deepEqual(paid(second), [10, 20, 20]);
  assert.deepEqual(second.finished, [{ listen: 2, xp: 50 }]);

  const third = apply(second.state, once(0, 1, 2), 0.999);
  assert.deepEqual(paid(third), [4, 4, 4]);
  assert.deepEqual(third.finished, [{ listen: 3, xp: 12 }]);
});

test("best keeps the most repetitions a sentence was heard at", () => {
  const three = apply(freshListening(), [{ index: 0, repeats: 3 }]);
  assert.deepEqual(paid(three), [30]);
  assert.deepEqual(apply(three.state, once(0)).state.best, [3, 0, 0]);
});

test("a sentence that is not in the part pays nothing and is not counted", () => {
  const out = apply(freshListening(), once(3, 99));
  assert.deepEqual(paid(out), [0, 0]);
  assert.equal(out.listening, 0);
  assert.deepEqual(out.state.heard, []);
  assert.deepEqual(out.state.best, [0, 0, 0]);
});

test("when markers are removed, what is gone is dropped from the state", () => {
  const before = { ...freshListening(), heard: [0, 3], recorded: [3], best: [1, 0, 0, 1] };
  const out = apply(before, once(1), 0, [3, 7]);
  assert.deepEqual(out.finished, [{ listen: 1, xp: 20 }]);
  assert.deepEqual(out.state.heard, []);
  assert.deepEqual(out.state.recorded, []);
  assert.deepEqual(out.state.best, [1, 1]);
});

test("a recorded sentence adds three times its base on top of listening", () => {
  const out = apply(freshListening(), [{ index: 1, repeats: 1, recorded: true }]);
  assert.deepEqual(paid(out), [80]);
  assert.equal(out.listening, 20);
  assert.equal(out.recording, 60);
  assert.deepEqual(out.state.recorded, [1]);

  // said again before the recording is finished: both pay low
  const again = apply(out.state, [{ index: 1, repeats: 1, recorded: true }]);
  assert.deepEqual([again.listening, again.recording], [2, 6]);
});

test("after two finished recordings a recorded sentence pays low", () => {
  const out = apply({ ...freshListening(), fullRecordings: 2 }, [{ index: 0, repeats: 1, recorded: true }]);
  assert.deepEqual([out.listening, out.recording], [10, 6]);
  assert.equal(out.state.fullRecordings, 2);
});
