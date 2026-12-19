import { describe, expect, it } from "vitest";
import type { VocabPlace, VocabStage } from "../../services/vocabProgressServices";
import { bucketOf, countStages, jarProgress, keeps, onePlacePerWord, shelvesOf, sortFlat } from "./kopilkaModel";

const place = (key: string, word: string, storyId: string, partNumber: number, difficulty = "easy", audioUrl: string | null = "a.mp3"): VocabPlace => ({
  key,
  word,
  kind: "vocabulary",
  audioUrl,
  difficulty,
  storyId,
  storyName: storyId,
  storyTitle: { en: storyId.toUpperCase(), ru: storyId },
  partNumber,
  partTitle: "",
  partTitleLocalized: null,
});

const stage = (word: string, s: number, learnedAt: string): VocabStage => ({
  word,
  stage: s,
  learnedAt,
  nextReviewAt: null,
  due: false,
});

const stages = new Map([
  ["sunscreen", stage("sunscreen", 1, "2026-12-10T10:00:00Z")],
  ["stranger", stage("stranger", 3, "2026-12-01T10:00:00Z")],
  ["beach", stage("beach", 0, "2026-12-18T10:00:00Z")],
]);

const places = [
  place("sunscreen", "солнцезащитный крем", "leo", 6),
  place("stranger", "незнакомец", "leo", 3),
  place("beach", "пляж", "maya", 2, "medium"),
  place("beach", "пляж", "leo", 6, "easy", null),
];

describe("kopilka model", () => {
  it("folds the server's stages into three", () => {
    expect([undefined, 0, 1, 2, 3].map(bucketOf)).toEqual(["new", "new", "reviewing", "reviewing", "mastered"]);
    expect(countStages(["sunscreen", "stranger", "beach", "unknown"], stages)).toEqual({ new: 2, reviewing: 1, mastered: 1 });
  });

  it("fills the jar towards the next milestone", () => {
    expect(jarProgress(0)).toEqual({ goal: 50, left: 50, fill: 0, reached: [] });
    expect(jarProgress(132)).toMatchObject({ goal: 250, left: 118, reached: [50, 100] });
    expect(jarProgress(1200)).toMatchObject({ goal: 1000, left: 0, fill: 1 });
  });

  it("keeps words by filter and by search in English or Russian", () => {
    const base = { learned: new Set(["sunscreen", "stranger", "beach"]), marks: new Set(["stranger", "notlearned"]), stages, query: "" };
    const keys = (filter: Parameters<typeof keeps>[1]["filter"], query = "") =>
      places.filter((p) => keeps(p, { ...base, filter, query })).map((p) => p.key);
    expect(keys("mastered")).toEqual(["stranger"]);
    expect(keys("new")).toEqual(["beach", "beach"]);
    expect(keys("marks")).toEqual(["stranger"]);
    expect(keys("all", "SUN")).toEqual(["sunscreen"]);
    expect(keys("all", "пляж")).toEqual(["beach", "beach"]);
  });

  it("lists each word once, preferring a place with a clip", () => {
    const one = onePlacePerWord(places);
    expect(one.map((p) => p.key).sort()).toEqual(["beach", "stranger", "sunscreen"]);
    expect(one.find((p) => p.key === "beach")?.storyId).toBe("maya");
  });

  it("sorts newest by learnedAt, then A–Z by English", () => {
    expect(sortFlat(places, "newest", stages, []).map((p) => p.key)).toEqual(["beach", "sunscreen", "stranger"]);
    expect(sortFlat(places, "az", stages, []).map((p) => p.key)).toEqual(["beach", "stranger", "sunscreen"]);
    // A guest has no stages: the learned set's order, newest last.
    expect(sortFlat(places, "newest", new Map(), ["stranger", "beach", "sunscreen"]).map((p) => p.key)).toEqual([
      "sunscreen",
      "beach",
      "stranger",
    ]);
  });

  it("groups shelves by story in level order, rows in part order", () => {
    const shelves = shelvesOf(places, stages);
    expect(shelves.map((s) => s.id)).toEqual(["easy/leo", "medium/maya"]);
    expect(shelves[0].rows.map((r) => `${r.key}:${r.partNumber}`)).toEqual(["stranger:3", "sunscreen:6", "beach:6"]);
    expect(shelves[0].words).toBe(3);
    expect(shelves[0].counts).toEqual({ new: 1, reviewing: 1, mastered: 1 });
  });
});
