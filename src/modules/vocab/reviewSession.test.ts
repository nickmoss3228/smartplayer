import { describe, expect, it } from "vitest";
import type { VocabPlace } from "../../services/vocabProgressServices";
import { buildOptions, cardsFromPlaces, collectFirstAnswers, dueIn, type ReviewCard } from "./reviewSession";

const card = (key: string, meaning: string): ReviewCard => ({ key, meaning, audioUrl: null });
const place = (key: string, word: string, audioUrl: string | null = null) => ({ key, word, audioUrl }) as VocabPlace;

describe("cardsFromPlaces", () => {
  it("takes the first place per key and skips keys with none", () => {
    const cards = cardsFromPlaces(
      ["cat", "dog", "ghost"],
      [place("dog", "собака", "d.mp3"), place("cat", "кошка"), place("cat", "кот")],
    );
    expect(cards).toEqual([
      { key: "cat", meaning: "кошка", audioUrl: null },
      { key: "dog", meaning: "собака", audioUrl: "d.mp3" },
    ]);
  });
});

describe("buildOptions", () => {
  const all = [card("a", "A"), card("b", "B"), card("c", "C"), card("d", "D"), card("e", "E")];

  it("offers the right meaning plus three others", () => {
    const options = buildOptions(all[0], all);
    expect(options).toHaveLength(4);
    expect(options).toContain("A");
    expect(new Set(options).size).toBe(4);
  });

  it("uses what it has when fewer than four words exist", () => {
    expect(buildOptions(all[0], all.slice(0, 3)).sort()).toEqual(["A", "B", "C"]);
    expect(buildOptions(all[0], all.slice(0, 2)).sort()).toEqual(["A", "B"]);
  });

  it("gives nothing when there is no second meaning to offer", () => {
    expect(buildOptions(all[0], [all[0]])).toEqual([]);
    expect(buildOptions(all[0], [all[0], card("x", "A")])).toEqual([]);
  });

  it("never repeats a meaning", () => {
    const cards = [card("a", "A"), card("b", "B"), card("c", "B"), card("d", "A")];
    expect(buildOptions(cards[0], cards).sort()).toEqual(["A", "B"]);
  });
});

describe("collectFirstAnswers", () => {
  it("keeps only the first answer per word, in order", () => {
    expect(
      collectFirstAnswers([
        { word: "cat", correct: false },
        { word: "dog", correct: true },
        { word: "cat", correct: true },
      ]),
    ).toEqual([
      { word: "cat", correct: false },
      { word: "dog", correct: true },
    ]);
  });
});

describe("dueIn", () => {
  const now = Date.parse("2026-12-16T12:00:00Z");
  it("is null with no date", () => {
    expect(dueIn(null, now)).toBeNull();
    expect(dueIn("nonsense", now)).toBeNull();
  });
  it("says now for a past time", () => {
    expect(dueIn("2026-12-16T11:00:00Z", now)).toEqual({ kind: "now" });
  });
  it("counts hours under a day and days above", () => {
    expect(dueIn("2026-12-16T14:30:00Z", now)).toEqual({ kind: "hours", n: 3 });
    expect(dueIn("2026-12-17T12:00:00Z", now)).toEqual({ kind: "days", n: 1 });
    expect(dueIn("2026-12-19T13:00:00Z", now)).toEqual({ kind: "days", n: 4 });
  });
});
