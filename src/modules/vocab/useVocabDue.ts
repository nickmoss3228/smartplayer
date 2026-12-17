// modules/vocab/useVocabDue.ts
//
// How many копилка words are due for review, and when the next ones come back.
// One GET; signed-in only (guests get null and the entry stays hidden).

import { useEffect, useState } from "react";
import { fetchVocabReview } from "../../services/vocabProgressServices";

export interface VocabDue {
  due: number;
  mastered: number;
  nextDueAt: string | null;
}

export const useVocabDue = (enabled: boolean): VocabDue | null => {
  const [state, setState] = useState<VocabDue | null>(null);

  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    (async () => {
      const token = localStorage.getItem("token");
      if (!token) return;
      try {
        const res = await fetchVocabReview(token);
        if (alive) setState({ due: res.due, mastered: res.mastered, nextDueAt: res.nextDueAt });
      } catch {
        // The entry simply stays out of the way.
      }
    })();
    return () => {
      alive = false;
    };
  }, [enabled]);

  return enabled ? state : null;
};
