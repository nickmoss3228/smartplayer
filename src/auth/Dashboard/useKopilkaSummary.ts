// auth/Dashboard/useKopilkaSummary.ts
//
// What a копилка card shows, shared by the Dashboard's card (KopilkaCard) and
// the hub's (components/Home/HubMonoCards).

import { useEffect, useMemo, useState } from "react";
import { useAuth } from "../../context/AuthContext";
import { useVocabProgress } from "../../components/Player/hooks/useVocabProgress";
import { useVocabBookmarks } from "../../modules/vocab/vocabBookmarks";
import { lookupVocabPlaces, type VocabPlace } from "../../services/vocabProgressServices";

const CHIPS = 4;
// Only the newest learned keys are looked up: a card shows a dozen chips at most.
const LOOKUP_KEYS = 40;

/**
 * What a копилка card shows: the count, the bookmarks, and the newest words
 * found again in their stories (up to `limit`). Shared by this card and the
 * hub's (components/Home/HubMonoCards.tsx).
 */
export const useKopilkaSummary = (limit = CHIPS) => {
  const { user } = useAuth();
  const { learnedWords } = useVocabProgress(!!user);
  const bookmarks = useVocabBookmarks();
  const [places, setPlaces] = useState<VocabPlace[]>([]);

  // Newest last in the set, so the chips come from its tail, newest first.
  const recentKeys = useMemo(() => Array.from(learnedWords).slice(-LOOKUP_KEYS).reverse(), [learnedWords]);

  useEffect(() => {
    if (recentKeys.length === 0) return;
    let cancelled = false;
    (async () => {
      try {
        const found = await lookupVocabPlaces(recentKeys, localStorage.getItem("token"));
        if (!cancelled) setPlaces(found);
      } catch {
        // The chips are decoration; the card still works without them.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [recentKeys]);

  const chips = useMemo(() => {
    const seen = new Set<string>();
    const out: VocabPlace[] = [];
    for (const key of recentKeys) {
      const p = places.find((x) => x.key === key);
      if (p && !seen.has(p.key)) {
        seen.add(p.key);
        out.push(p);
      }
    }
    return out.slice(0, limit);
  }, [places, recentKeys, limit]);

  const count = learnedWords.size;
  return { count, chips, rest: Math.max(0, count - chips.length), markCount: bookmarks.keys.length };
};

