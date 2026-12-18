// helpers/vocabKeyCatalog.js
//
// Answers one question: "is this string a real vocabulary key in this app?"
//
// POST /api/progress/vocab-complete used to mint one BitWord per string in the
// request body without ever checking that the string was a word. Posting a few
// thousand random values minted a few thousand coins and maxed the wordsLearned
// achievement in a single request. Grading is server-authoritative everywhere
// else (see helpers/applyLevelCompletion.js and the re-grade in completeLevel);
// this closes the same gap for vocabulary.
//
// Every story's vocabulary lives in the story_part_vocab table, so it is read
// live and cached briefly — a story edited in the builder must not need a
// redeploy before its words start counting. config/vocabKeys.js is a frozen
// snapshot of the keys the stories had when they still shipped in the
// frontend, kept so older progress reports keep being accepted.

import { stories } from "../db/index.js";
import { LEGACY_VOCAB_KEYS } from "../config/vocabKeys.js";

// Story content only changes when an admin saves in the Story Builder, so a
// short TTL is plenty. The cost of being stale is bounded and self-correcting:
// a brand-new word is ignored (no coin, no progress row) for at most this long.
const DB_KEY_TTL_MS = 5 * 60 * 1000;

interface KeyCache {
  keys: Set<string>;
  expiresAt: number;
  inflight: Promise<Set<string>> | null;
}

let cache: KeyCache = { keys: new Set(), expiresAt: 0, inflight: null };

async function loadDbKeys(): Promise<Set<string>> {
  const now = Date.now();
  if (now < cache.expiresAt) return cache.keys;
  // Collapse a stampede: several students finishing a vocab round at once must
  // not each fire their own pair of DISTINCT queries.
  if (cache.inflight) return cache.inflight;

  cache.inflight = (async () => {
    try {
      const [vocab, phrasal] = await Promise.all([
        stories.distinctVocabKeys("vocabulary"),
        stories.distinctVocabKeys("phrasal"),
      ]);
      const keys = new Set(
        [...vocab, ...phrasal]
          .filter((k) => typeof k === "string")
          .map((k) => k.toLowerCase().trim())
          .filter(Boolean)
      );
      cache = { keys, expiresAt: Date.now() + DB_KEY_TTL_MS, inflight: null };
      return keys;
    } catch (error) {
      // Don't poison the cache with a failure — let the next request retry.
      cache.inflight = null;
      throw error;
    }
  })();

  return cache.inflight;
}

/** Drop the DB half of the cache. Call after a Story write to skip the TTL. */
export function invalidateVocabKeyCache(): void {
  cache = { keys: new Set(), expiresAt: 0, inflight: null };
}

/**
 * Split already-normalised keys into those this app actually contains and
 * those it doesn't.
 *
 * The legacy set is checked first because it is in memory and covers most
 * traffic; the DB is only consulted when something isn't in it, so the common
 * case costs no query at all.
 *
 * `keys` are lowercased and trimmed.
 */
export async function partitionVocabKeys(keys: string[]): Promise<{ known: string[]; unknown: string[] }> {
  const needsDb = keys.some((k) => !LEGACY_VOCAB_KEYS.has(k));
  if (!needsDb) return { known: [...keys], unknown: [] };

  const dbKeys = await loadDbKeys();
  const known: string[] = [];
  const unknown: string[] = [];
  for (const key of keys) {
    if (LEGACY_VOCAB_KEYS.has(key) || dbKeys.has(key)) known.push(key);
    else unknown.push(key);
  }
  return { known, unknown };
}
