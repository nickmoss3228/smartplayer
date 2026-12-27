// modules/experience/visits.ts: when the penguin drops by, and what he says.

const MINUTE = 60_000;
/** The least time between two visits, wherever they happen. */
export const VISIT_GAP_MS = { player: 1.5 * MINUTE, page: 5 * MINUTE } as const;

const between = (min: number, max: number, random: () => number) => min + Math.floor(random() * (max - min + 1));

/** Finished sentences until the next visit in the player. */
export const nextPlayerVisit = (random: () => number = Math.random): number => between(5, 9, random);
/** Milliseconds until he looks in on a page. */
export const nextPageVisitMs = (random: () => number = Math.random): number => between(40, 100, random) * 1000;

// Kept for the page's lifetime only: a fresh visit to the site may start with one.
let last = 0;
export const visitedAt = (): number => last;
export const noteVisit = (now = Date.now()): void => {
  last = now;
};

const said: Record<string, number[]> = {};
/** A line he has not said until every other one has been heard. */
export const pickLine = (kind: string, lines: readonly string[], random: () => number = Math.random): string | null => {
  if (lines.length === 0) return null;
  const used = said[kind] ?? [];
  const fresh = lines.map((_, i) => i).filter((i) => !used.includes(i));
  const pool = fresh.length > 0 ? fresh : lines.map((_, i) => i).filter((i) => lines.length === 1 || i !== used[used.length - 1]);
  const pick = pool[Math.floor(random() * pool.length)];
  said[kind] = fresh.length > 0 ? [...used, pick] : [pick];
  return lines[pick];
};
