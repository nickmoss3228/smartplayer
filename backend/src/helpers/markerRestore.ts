// helpers/markerRestore.js
//
// The pure half of the durable-markers feature, split out of the old
// models/PartMarkers.js so it outlives the Mongoose model. The frontend's
// Vitest suite (src/modules/story/markerRestore.test.ts) tests it directly,
// because the rule it encodes decides whether hand-placed work survives.

export interface TimeMarker {
  time: number;
  label?: string;
  color?: string;
}
export interface PartLike {
  partNumber: number;
  timeMarkers?: TimeMarker[];
}

/**
 * Merge remembered markers into incoming parts. Pure, so the rule that decides
 * whether work is preserved or destroyed can be tested without a database.
 *
 * The rule is FILL A GAP, NEVER OVERWRITE: a part that already carries markers
 * is returned untouched, so a caller with an opinion — the static repo files in
 * src/modules/audiodata/markers — always wins. Only an empty part, which means
 * "no opinion", gets the remembered copy. That asymmetry is the whole safety
 * property: no code path can replace real markers with older ones.
 *
 * Returns `restoredCount`: parts changed, not markers added.
 */
export function restoreMarkersIntoParts(
  parts?: PartLike[] | null,
  remembered?: Record<number, TimeMarker[]> | null,
): { parts: PartLike[]; restoredCount: number } {
  let restoredCount = 0;
  const merged = (parts ?? []).map((part) => {
    if (part.timeMarkers?.length) return part;
    const saved = remembered?.[part.partNumber];
    if (!saved?.length) return part;
    restoredCount++;
    return { ...part, timeMarkers: saved };
  });
  return { parts: merged, restoredCount };
}
