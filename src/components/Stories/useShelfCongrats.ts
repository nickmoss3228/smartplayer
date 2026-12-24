import { useEffect, useState } from 'react';
import {
  congratsKey,
  markCongratsShown,
  shouldShowCongrats,
} from '../LevelProgress/congratsFlags';

/** A story on the shelf whose progress is known. */
export interface ShelfProgress {
  slug: string;
  finished: boolean;
}

/**
 * Stories this tab has shown unfinished on the shelf. Only those are
 * congratulated here: a story finished last month, or on another device, is
 * not news, and a shelf holds many of them. The story's own page still
 * congratulates on its first visit, as it always has.
 */
const seenUnfinished = new Set<string>();

/**
 * "Congratulations" for a learner who finishes a story and comes back to the
 * shelf rather than to the story's page. Shares that page's memory
 * (congratsFlags), so nobody is congratulated twice.
 */
export function useShelfCongrats(difficulty: string, userId: string | undefined, stories: ShelfProgress[]) {
  /** The story to congratulate on, while the window is open. */
  const [shown, setShown] = useState<string | null>(null);
  // The array is new on every render; what it says rarely is.
  const state = stories.map((s) => `${s.slug}:${s.finished ? 1 : 0}`).join('|');

  useEffect(() => {
    let due: string | null = null;
    for (const entry of state ? state.split('|') : []) {
      const [slug, flag] = entry.split(':');
      const finished = flag === '1';
      const key = congratsKey(difficulty, slug, userId);
      if (!finished) seenUnfinished.add(key);
      if (finished && !seenUnfinished.has(key)) continue;
      if (shouldShowCongrats(difficulty, slug, userId, finished)) due ??= slug;
    }
    if (due === null) return;
    const slug = due;
    const timer = window.setTimeout(() => {
      setShown(slug);
      markCongratsShown(difficulty, slug, userId);
    }, 500);
    return () => window.clearTimeout(timer);
  }, [state, difficulty, userId]);

  return { slug: shown, close: () => setShown(null) };
}
