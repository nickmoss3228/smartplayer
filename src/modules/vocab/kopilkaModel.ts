// modules/vocab/kopilkaModel.ts
//
// Pure decisions for the копилка page (pages/Kopilka.tsx): which stage a word
// is in, which words a filter and a search keep, how they are ordered, and how
// they group into story shelves. Kept free of React so it is tested directly.

import type { VocabPlace, VocabStage } from "../../services/vocabProgressServices";
import { englishSpelling } from "./spelling";

/** The three stages a learner sees; the server's 0..3 folds into them. */
export type StageBucket = "new" | "reviewing" | "mastered";

export type KopilkaFilter = "all" | StageBucket | "marks";
export type KopilkaSort = "newest" | "az" | "story";

export const MASTERED_STAGE = 3;

/** The jar's milestones: the next one is the jar being filled. */
export const MILESTONES = [50, 100, 250, 500, 1000] as const;

export const bucketOf = (stage: number | undefined): StageBucket =>
  stage === undefined || stage <= 0 ? "new" : stage >= MASTERED_STAGE ? "mastered" : "reviewing";

/** The milestone being filled and how full it is (0..1); past the last, the last one, full. */
export function jarProgress(count: number): { goal: number; left: number; fill: number; reached: number[] } {
  const goal = MILESTONES.find((m) => m > count) ?? MILESTONES[MILESTONES.length - 1];
  const reached = MILESTONES.filter((m) => m <= count);
  return { goal, left: Math.max(0, goal - count), fill: Math.min(1, count / goal), reached };
}

export interface StageCounts {
  new: number;
  reviewing: number;
  mastered: number;
}

export function countStages(keys: Iterable<string>, stages: Map<string, VocabStage>): StageCounts {
  const out: StageCounts = { new: 0, reviewing: 0, mastered: 0 };
  for (const key of keys) out[bucketOf(stages.get(key)?.stage)] += 1;
  return out;
}

const DIFFICULTY_ORDER: Record<string, number> = { easy: 0, medium: 1, hard: 2 };

export const bySpot = (a: VocabPlace, b: VocabPlace) =>
  (DIFFICULTY_ORDER[a.difficulty] ?? 9) - (DIFFICULTY_ORDER[b.difficulty] ?? 9) ||
  a.storyId.localeCompare(b.storyId) ||
  a.partNumber - b.partNumber;

/** Does a word match what was typed: its English, its key or its Russian. */
export function matchesSearch(place: VocabPlace, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const en = (englishSpelling(place.key) ?? "").toLowerCase();
  return en.includes(q) || place.key.toLowerCase().includes(q) || place.word.toLowerCase().includes(q);
}

interface Pick {
  learned: Set<string>;
  marks: Set<string>;
  stages: Map<string, VocabStage>;
  filter: KopilkaFilter;
  query: string;
}

/** Does a word belong on the page under this filter and search. */
export function keeps(place: VocabPlace, { learned, marks, stages, filter, query }: Pick): boolean {
  if (!matchesSearch(place, query)) return false;
  if (filter === "marks") return marks.has(place.key);
  if (!learned.has(place.key)) return false;
  return filter === "all" || bucketOf(stages.get(place.key)?.stage) === filter;
}

/**
 * One place per word for a flat list: its first place in story order, the one
 * with a clip when there is a choice.
 */
export function onePlacePerWord(places: VocabPlace[]): VocabPlace[] {
  const best = new Map<string, VocabPlace>();
  for (const p of [...places].sort(bySpot)) {
    const had = best.get(p.key);
    if (!had || (!had.audioUrl && p.audioUrl)) best.set(p.key, p);
  }
  return Array.from(best.values());
}

/**
 * A flat list in the chosen order. Newest goes by when the word was learned
 * (the server's stages), else by its place in `learnedOrder`, newest last as
 * the копилка set keeps them; A–Z by the English, else by the Russian.
 */
export function sortFlat(
  places: VocabPlace[],
  sort: Exclude<KopilkaSort, "story">,
  stages: Map<string, VocabStage>,
  learnedOrder: string[],
): VocabPlace[] {
  const list = onePlacePerWord(places);
  if (sort === "az") {
    const label = (p: VocabPlace) => (englishSpelling(p.key) ?? p.word).toLowerCase();
    return list.sort((a, b) => label(a).localeCompare(label(b)));
  }
  const rank = new Map(learnedOrder.map((k, i) => [k, i]));
  const when = (p: VocabPlace) => {
    const at = stages.get(p.key)?.learnedAt;
    return at ? Date.parse(at) : NaN;
  };
  return list.sort((a, b) => {
    const ta = when(a);
    const tb = when(b);
    if (!Number.isNaN(ta) && !Number.isNaN(tb) && ta !== tb) return tb - ta;
    return (rank.get(b.key) ?? -1) - (rank.get(a.key) ?? -1);
  });
}

export interface Shelf {
  id: string;
  difficulty: string;
  storyId: string;
  title: { en: string; ru: string };
  /** One row per word and part, in part order. */
  rows: VocabPlace[];
  /** Distinct words on the shelf. */
  words: number;
  counts: StageCounts;
}

/** The words grouped by story, stories in level order, rows in part order. */
export function shelvesOf(places: VocabPlace[], stages: Map<string, VocabStage>): Shelf[] {
  const map = new Map<string, Shelf>();
  for (const p of [...places].sort(bySpot)) {
    const id = `${p.difficulty}/${p.storyId}`;
    let shelf = map.get(id);
    if (!shelf) {
      shelf = {
        id,
        difficulty: p.difficulty,
        storyId: p.storyId,
        title: p.storyTitle,
        rows: [],
        words: 0,
        counts: { new: 0, reviewing: 0, mastered: 0 },
      };
      map.set(id, shelf);
    }
    if (shelf.rows.some((r) => r.key === p.key && r.partNumber === p.partNumber)) continue;
    shelf.rows.push(p);
  }
  for (const shelf of map.values()) {
    const keys = new Set(shelf.rows.map((r) => r.key));
    shelf.words = keys.size;
    shelf.counts = countStages(keys, stages);
  }
  return Array.from(map.values());
}
