// helpers/gapFill.js
//
// The gap-fill exercise of a part: a phrase of the story with one of the
// part's vocabulary words taken out. The learner hears the phrase (the client
// plays it from the part's audio, marker to marker), reads it with the gap,
// and picks the missing words from four. Pure, so it is tested without a DB.

const MAX_ITEMS = 8;

export interface GapPhrase {
  n: number;
  start: number;
  text: string;
}
export interface GapVocab {
  key: string;
  word: string;
}
export interface GapFillItem {
  n: number;
  start: number;
  end: number | null;
  before: string;
  answer: string;
  after: string;
  meaning: string;
  options: string[];
}

/** Words the script writes in capitals for the voice ("I LOVE eating") read as normal words. */
const KEEP_CAPS = new Set(["I", "TV", "OK", "USA", "UK"]);

/**
 * The script is written for the voice generator: capitals for stress
 * ("HATE"), stretched letters ("smaaaall"). On screen those are noise.
 */
export function readable(text: string): string {
  return text
    .replace(/([A-Za-z])\1{2,}/g, "$1")
    .replace(/\b[A-Z]{2,}\b/g, (w) => (KEEP_CAPS.has(w) ? w : w.toLowerCase()))
    .replace(/\s+/g, " ")
    .trim();
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Where `key` occurs in `text` as whole words, case ignored; apostrophes match either kind. */
function findKey(text: string, key: string): { start: number; end: number; found: string } | null {
  const pattern = escape(key.trim()).replace(/'/g, "['’]").replace(/\s+/g, "\\s+");
  const re = new RegExp(`(^|[^A-Za-z0-9'’])(${pattern})(?=$|[^A-Za-z0-9'’])`, "i");
  const m = re.exec(text);
  if (!m) return null;
  const lead = m[1] ?? "";
  const found = m[2] ?? "";
  const start = m.index + lead.length;
  return { start, end: start + found.length, found };
}

/** Deterministic shuffle (seeded by the part), so the same part asks the same way. */
function shuffled<T>(items: readonly T[], seed: number): T[] {
  const out = [...items];
  let x = seed || 1;
  for (let i = out.length - 1; i > 0; i--) {
    x = (x * 1103515245 + 12345) & 0x7fffffff;
    const j = x % (i + 1);
    [out[i], out[j]] = [out[j] as T, out[i] as T];
  }
  return out;
}

/**
 * @param phrases the part's phrases, in order
 * @param vocab the part's vocabulary (English key, Russian)
 */
export function buildGapFill(phrases: GapPhrase[], vocab: GapVocab[], seed = 1): GapFillItem[] {
  const sorted = [...phrases].sort((a, b) => a.start - b.start);
  const keys = [...new Map(vocab.map((v) => [v.key.toLowerCase().trim(), v])).values()];
  const used = new Set<number>();
  const items: GapFillItem[] = [];

  for (const v of keys) {
    if (items.length >= MAX_ITEMS) break;
    for (let i = 0; i < sorted.length; i++) {
      const phrase = sorted[i];
      if (!phrase || used.has(i)) continue;
      const text = readable(phrase.text);
      const hit = findKey(text, v.key);
      if (!hit) continue;
      used.add(i);
      const others = keys.filter((o) => o.key.toLowerCase() !== v.key.toLowerCase()).map((o) => o.key);
      const options = shuffled([hit.found.toLowerCase(), ...shuffled(others, seed + i).slice(0, 3)], seed + items.length);
      items.push({
        n: phrase.n,
        start: phrase.start,
        end: sorted[i + 1]?.start ?? null,
        before: text.slice(0, hit.start),
        answer: hit.found,
        after: text.slice(hit.end),
        meaning: v.word,
        options,
      });
      break;
    }
  }
  // In story order, the way they were heard.
  return items.sort((a, b) => a.start - b.start);
}
