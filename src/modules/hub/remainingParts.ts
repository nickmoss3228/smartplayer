// modules/hub/remainingParts.ts
//
// Pure helpers for "you skipped parts 2 and 3": a learner may open part 4
// without finishing 2 and 3, and after passing 4 the app should still offer
// the ones left behind. Used by the hub's Continue card and the player's
// after-quiz prompt.

/** Parts 1..before-1 that are not completed, ascending. */
export const skippedParts = (completed: readonly number[] | null | undefined, before: number): number[] => {
  if (!Number.isInteger(before) || before <= 1) return [];
  const done = new Set(completed ?? []);
  const out: number[] = [];
  for (let p = 1; p < before; p++) if (!done.has(p)) out.push(p);
  return out;
};

/** First part after `part`, up to `total`, that is not completed; null when none. */
export const nextUndonePart = (
  completed: readonly number[] | null | undefined,
  part: number,
  total: number,
): number | null => {
  const done = new Set(completed ?? []);
  for (let p = part + 1; p <= total; p++) if (!done.has(p)) return p;
  return null;
};

/** "2 и 3" / "2, 3 and 4": the part numbers as the language writes a list. */
export const formatPartList = (parts: readonly number[], language: string): string => {
  if (parts.length < 2) return parts.join('');
  const and = language.startsWith('en') ? ' and ' : ' и ';
  return `${parts.slice(0, -1).join(', ')}${and}${parts[parts.length - 1]}`;
};
