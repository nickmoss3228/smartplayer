// modules/vocab/reviewSession.ts
//
// The pure parts of the «Повторить» session: which Russian meanings to offer,
// which answers to send, and how far away the next review is.

import type { VocabPlace } from "../../services/vocabProgressServices";

/** One word of a session, ready to ask: its clip and its Russian meaning. */
export interface ReviewCard {
  key: string;
  /** Russian meaning. */
  meaning: string;
  audioUrl: string | null;
}

export interface ReviewResult {
  word: string;
  correct: boolean;
}

export const MAX_OPTIONS = 4;
export const MIN_OPTIONS = 2;

/** The first place found for each key; keys with no place are left out. Order follows `keys`. */
export const cardsFromPlaces = (keys: string[], places: VocabPlace[]): ReviewCard[] => {
  const firstByKey = new Map<string, VocabPlace>();
  for (const p of places) if (!firstByKey.has(p.key)) firstByKey.set(p.key, p);
  const out: ReviewCard[] = [];
  for (const key of keys) {
    const place = firstByKey.get(key);
    if (place) out.push({ key, meaning: place.word, audioUrl: place.audioUrl });
  }
  return out;
};

const shuffled = <T>(list: readonly T[], random: () => number): T[] => {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
};

/**
 * The meanings to offer for `target`: its own plus up to three taken from the
 * other cards, shuffled. Duplicates of the right meaning (or of each other)
 * are not offered twice. Fewer than MIN_OPTIONS distinct meanings gives [].
 */
export const buildOptions = (
  target: ReviewCard,
  cards: readonly ReviewCard[],
  random: () => number = Math.random,
): string[] => {
  const seen = new Set([target.meaning]);
  const others: string[] = [];
  for (const c of shuffled(cards, random)) {
    if (c.key === target.key || seen.has(c.meaning)) continue;
    seen.add(c.meaning);
    others.push(c.meaning);
    if (others.length === MAX_OPTIONS - 1) break;
  }
  if (others.length + 1 < MIN_OPTIONS) return [];
  return shuffled([target.meaning, ...others], random);
};

/** The first answer per word, in the order given; later answers to the same word are ignored. */
export const collectFirstAnswers = (answers: readonly ReviewResult[]): ReviewResult[] => {
  const seen = new Set<string>();
  const out: ReviewResult[] = [];
  for (const a of answers) {
    if (seen.has(a.word)) continue;
    seen.add(a.word);
    out.push({ word: a.word, correct: a.correct });
  }
  return out;
};

export type DueIn = { kind: "now" } | { kind: "hours"; n: number } | { kind: "days"; n: number };

/** How far off `nextDueAt` is: now (or past), whole hours below a day, else whole days. Null when there is none. */
export const dueIn = (nextDueAt: string | null | undefined, now: number = Date.now()): DueIn | null => {
  if (!nextDueAt) return null;
  const at = Date.parse(nextDueAt);
  if (Number.isNaN(at)) return null;
  const ms = at - now;
  if (ms <= 0) return { kind: "now" };
  const hours = Math.ceil(ms / 3_600_000);
  if (hours < 24) return { kind: "hours", n: hours };
  return { kind: "days", n: Math.ceil(ms / 86_400_000) };
};
