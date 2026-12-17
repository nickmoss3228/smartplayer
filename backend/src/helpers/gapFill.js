// helpers/gapFill.js
//
// The gap-fill exercise of a part: a phrase of the story with one of the
// part's vocabulary words taken out. The learner hears the phrase (the client
// plays it from the part's audio, marker to marker), reads it with the gap,
// and picks the missing words from four. Pure, so it is tested without a DB.

const MAX_ITEMS = 8;

/** Words the script writes in capitals for the voice ("I LOVE eating") read as normal words. */
const KEEP_CAPS = new Set(["I", "TV", "OK", "USA", "UK"]);

/**
 * The script is written for the voice generator: capitals for stress
 * ("HATE"), stretched letters ("smaaaall"). On screen those are noise.
 */
export function readable(text) {
  return text
    .replace(/([A-Za-z])\1{2,}/g, "$1")
    .replace(/\b[A-Z]{2,}\b/g, (w) => (KEEP_CAPS.has(w) ? w : w.toLowerCase()))
    .replace(/\s+/g, " ")
    .trim();
}

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Where `key` occurs in `text` as whole words, case ignored; apostrophes match either kind. */
function findKey(text, key) {
  const pattern = escape(key.trim()).replace(/'/g, "['’]").replace(/\s+/g, "\\s+");
  const re = new RegExp(`(^|[^A-Za-z0-9'’])(${pattern})(?=$|[^A-Za-z0-9'’])`, "i");
  const m = re.exec(text);
  if (!m) return null;
  const start = m.index + m[1].length;
  return { start, end: start + m[2].length, found: m[2] };
}

/** Deterministic shuffle (seeded by the part), so the same part asks the same way. */
function shuffled(items, seed) {
  const out = [...items];
  let x = seed || 1;
  for (let i = out.length - 1; i > 0; i--) {
    x = (x * 1103515245 + 12345) & 0x7fffffff;
    const j = x % (i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/**
 * @param {{ n: number, start: number, text: string }[]} phrases  the part's phrases, in order
 * @param {{ key: string, word: string }[]} vocab  the part's vocabulary (English key, Russian)
 * @param {number} seed
 * @returns {{ n: number, start: number, end: number | null, before: string, answer: string,
 *            after: string, meaning: string, options: string[] }[]}
 */
export function buildGapFill(phrases, vocab, seed = 1) {
  const sorted = [...phrases].sort((a, b) => a.start - b.start);
  const keys = [...new Map(vocab.map((v) => [v.key.toLowerCase().trim(), v])).values()];
  const used = new Set();
  const items = [];

  for (const v of keys) {
    if (items.length >= MAX_ITEMS) break;
    for (let i = 0; i < sorted.length; i++) {
      if (used.has(i)) continue;
      const text = readable(sorted[i].text);
      const hit = findKey(text, v.key);
      if (!hit) continue;
      used.add(i);
      const others = keys.filter((o) => o.key.toLowerCase() !== v.key.toLowerCase()).map((o) => o.key);
      const options = shuffled([hit.found.toLowerCase(), ...shuffled(others, seed + i).slice(0, 3)], seed + items.length);
      items.push({
        n: sorted[i].n,
        start: sorted[i].start,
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
