import { test } from "node:test";
import assert from "node:assert/strict";
import { buildGapFill, readable } from "./gapFill.js";

const phrases = [
  { n: 1, start: 0.1, text: "Here I am. I am Leo." },
  { n: 2, start: 6.4, text: "I live in a smaaaall flat with my cat, Ginger." },
  { n: 3, start: 16.9, text: "A local shop. I work at a Local Shop." },
  { n: 4, start: 20.8, text: "I HATE my job. Okay, I’m joking..." },
];
const vocab = [
  { key: "local shop", word: "местный магазин" },
  { key: "flat", word: "квартира" },
  { key: "convenient", word: "удобный" },
  { key: "kind", word: "добрый" },
  { key: "near", word: "около" },
];

test("readable drops the voice's stress capitals and stretched letters", () => {
  assert.equal(readable("I HATE my smaaaall TV"), "I hate my small TV");
});

test("one item per word that occurs, in story order, with the gap where the word was", () => {
  const items = buildGapFill(phrases, vocab, 7);
  assert.deepEqual(items.map((i) => i.n), [2, 3]);
  const flat = items[0] ?? assert.fail("no first item");
  const shop = items[1] ?? assert.fail("no second item");
  assert.equal(flat.before, "I live in a small ");
  assert.equal(flat.answer, "flat");
  assert.equal(flat.after, " with my cat, Ginger.");
  assert.equal(flat.start, 6.4);
  assert.equal(flat.end, 16.9);
  assert.equal(flat.meaning, "квартира");
  assert.equal(shop.answer, "local shop");
  assert.equal(shop.end, 20.8);
});

test("four options with the answer among them, no duplicates", () => {
  for (const item of buildGapFill(phrases, vocab, 3)) {
    assert.equal(item.options.length, 4);
    assert.equal(new Set(item.options).size, 4);
    assert.ok(item.options.includes(item.answer.toLowerCase()));
  }
});

test("whole words only: 'kind' is not found inside 'kindness'", () => {
  const items = buildGapFill([{ n: 1, start: 0, text: "Such kindness." }], vocab, 1);
  assert.equal(items.length, 0);
});
