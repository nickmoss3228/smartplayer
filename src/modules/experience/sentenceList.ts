/** Sentence indexes (from 0) as people read them: [3, 4, 5, 8] is "4–6, 9". */
export const sentenceList = (indexes: readonly number[]): string => {
  const sorted = [...indexes].sort((a, b) => a - b);
  const runs: [number, number][] = [];
  for (const i of sorted) {
    const last = runs[runs.length - 1];
    if (last && i === last[1] + 1) last[1] = i;
    else runs.push([i, i]);
  }
  return runs
    .map(([a, b]) => (a === b ? `${a + 1}` : b === a + 1 ? `${a + 1}, ${b + 1}` : `${a + 1}–${b + 1}`))
    .join(", ");
};
