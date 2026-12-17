// modules/vocab/dictation.ts
//
// «Диктант»: the pure part. A learner hears an English word and types it; this
// decides whether what they typed is right, nearly right (one letter off), or
// wrong. No React, no audio.

/** What a spelled word is compared as: case, punctuation and apostrophe style do not matter. */
interface Normalized {
  text: string;
  /** For each character of `text`, where it came from in the original string. */
  source: number[];
}

const APOSTROPHES = /[‘’‛ʼ`´]/;
const IGNORED = /[.,!?]/;

function normalizeWithSource(raw: string): Normalized {
  const chars: string[] = [];
  const source: number[] = [];
  let pendingSpace = false;
  for (let i = 0; i < raw.length; i++) {
    let ch = raw[i];
    if (IGNORED.test(ch)) continue;
    if (APOSTROPHES.test(ch)) ch = "'";
    if (/\s/.test(ch)) {
      pendingSpace = chars.length > 0;
      continue;
    }
    if (pendingSpace) {
      chars.push(" ");
      source.push(i);
      pendingSpace = false;
    }
    chars.push(ch.toLowerCase());
    source.push(i);
  }
  return { text: chars.join(""), source };
}

/** Trim, lowercase, collapse spaces, drop . , ! ? and make curly apostrophes straight. */
export const normalizeSpelling = (raw: string): string => normalizeWithSource(raw).text;

/** Levenshtein distance: the fewest single-letter inserts, deletes and swaps between two strings. */
export function editDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = row;
  }
  return prev[b.length];
}

/** Answers this long (letters, spaces not counted) may be one letter off and still count. */
export const TYPO_MIN_LETTERS = 5;

export type DictationKind = "exact" | "close" | "wrong";

export interface DictationVerdict {
  kind: DictationKind;
  /**
   * For "close": the index in the ORIGINAL expected string of the letter the
   * learner got wrong or left out, so it can be drawn highlighted. Null when
   * they typed an extra letter (there is nothing in the right spelling to point at).
   */
  mark: number | null;
}

/** Where two strings one edit apart first differ, as an index into `expected`; null for an extra letter in `answer`. */
function differingIndex(expected: string, answer: string): number | null {
  let p = 0;
  while (p < expected.length && p < answer.length && expected[p] === answer[p]) p++;
  return answer.length > expected.length ? null : p;
}

/** Judge what was typed against the word that was spoken. */
export function judgeDictation(answer: string, expected: string): DictationVerdict {
  const a = normalizeSpelling(answer);
  const e = normalizeWithSource(expected);
  if (a.length > 0 && a === e.text) return { kind: "exact", mark: null };
  const letters = e.text.replace(/ /g, "").length;
  if (a.length > 0 && letters >= TYPO_MIN_LETTERS && editDistance(a, e.text) === 1) {
    const at = differingIndex(e.text, a);
    return { kind: "close", mark: at === null ? null : (e.source[at] ?? null) };
  }
  return { kind: "wrong", mark: null };
}
