// components/Home/useHubData.ts
//
// What the hub reads, fetched once per visit.
//
// Progress is the dashboard's own request and cache (fetchAllDashboardData and
// sessionStorage "dashboardData", see auth/Dashboard/Dashboard.tsx), so going
// between the hub and the profile costs no second download and a repeat visit
// paints from the cache at once. The school is one more GET, read only for its
// name, its size and the advisor's line.

import { useEffect, useState } from 'react';
import { fetchAllDashboardData } from '../../services/dashboardServices';
import { type WalletBalances } from '../../services/schoolServices';
import { fetchAchievements } from '../../services/achievementServices';
import { fetchHouse, type HouseState } from '../../services/houseServices';
import { useWallet } from '../../context/WalletContext';
import { fetchPublishedStory } from '../../services/storyServices';
import { CHARACTER_COVER, type DifficultySlug } from '../../types/storyGroups';
import type { DetailedProgressMap, OverviewData } from '../../types/Dashboard';

const CACHE_KEY = 'dashboardData';

interface Progress {
  overview: OverviewData | null;
  detailed: DetailedProgressMap | null;
}

const readCache = (): Progress | null => {
  try {
    const raw = sessionStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const { overviewData, detailedProgress } = JSON.parse(raw);
    return { overview: overviewData ?? null, detailed: detailedProgress ?? null };
  } catch {
    return null;
  }
};

const token = () => {
  try {
    return localStorage.getItem('token');
  } catch {
    return null;
  }
};

export const useHubProgress = () => {
  const [cached] = useState(readCache);
  const [progress, setProgress] = useState<Progress>(cached ?? { overview: null, detailed: null });
  const [loading, setLoading] = useState(!cached);

  useEffect(() => {
    let alive = true;
    (async () => {
      const t = token();
      if (!t) {
        setLoading(false);
        return;
      }
      try {
        const { overviewData, detailedProgress } = await fetchAllDashboardData(t);
        if (!alive) return;
        setProgress({ overview: overviewData, detailed: detailedProgress });
        try {
          sessionStorage.setItem(CACHE_KEY, JSON.stringify({ overviewData, detailedProgress }));
        } catch {
          // The cache is a convenience.
        }
      } catch (error) {
        console.error('Failed to load hub progress:', error);
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  return { ...progress, loading };
};

/** Days in a row (the profile page's number); null until it is known, or if it never comes. */
export const useHubStreak = (): number | null => {
  const [streak, setStreak] = useState<number | null>(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      const t = token();
      if (!t) return;
      try {
        const { stats } = await fetchAchievements(t);
        if (alive) setStreak(stats?.currentStreak ?? 0);
      } catch {
        // The card simply leaves the line out.
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  return streak;
};

export const useHubHouse = () => {
  const [state, setState] = useState<{ house: HouseState; wallet: WalletBalances } | null>(null);
  const [failed, setFailed] = useState(false);
  // reading the house lets the penguin drink, so the balance in the navbar changes too
  const { setWalletDirect } = useWallet();

  useEffect(() => {
    let alive = true;
    (async () => {
      const t = token();
      if (!t) return;
      try {
        const res = await fetchHouse(t);
        if (!alive) return;
        setState({ house: res.house, wallet: res.wallet });
        setWalletDirect(res.wallet);
      } catch {
        // The card falls back to a plain way in.
        if (alive) setFailed(true);
      }
    })();
    return () => {
      alive = false;
    };
  }, [setWalletDirect]);

  return { ...state, failed };
};

/**
 * The picture behind the Continue card: that part's comic page, else the
 * story's cover, else its level's character art. Starts with the character
 * art, so the card never paints empty while the story loads.
 */
export const useContinueComic = (target: { difficulty: string; storyId: string; part: number } | null) => {
  const difficulty = target?.difficulty as DifficultySlug | undefined;
  const fallback = difficulty ? CHARACTER_COVER[difficulty] ?? null : null;
  const [comic, setComic] = useState<{ key: string; url: string | null } | null>(null);
  const key = target ? `${target.difficulty}/${target.storyId}/${target.part}` : '';

  useEffect(() => {
    if (!target) return;
    let alive = true;
    (async () => {
      const story = await fetchPublishedStory(target.difficulty, target.storyId);
      if (!alive || !story) return;
      const part = story.parts?.find((p) => p.partNumber === target.part);
      setComic({ key, url: part?.comicUrl || story.coverUrl || null });
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the key stands for the target
  }, [key]);

  return (comic?.key === key ? comic.url : null) ?? fallback;
};

/**
 * Titles of one story's parts, by part number, for the «which one next?»
 * buttons. Empty until the story arrives (or if it never does); the buttons
 * read fine with just the number.
 */
export const usePartTitles = (target: { difficulty: string; storyId: string } | null, enabled: boolean) => {
  const key = target && enabled ? `${target.difficulty}/${target.storyId}` : '';
  const [loaded, setLoaded] = useState<{ key: string; titles: Record<number, string> } | null>(null);

  useEffect(() => {
    if (!target || !key) return;
    let alive = true;
    (async () => {
      const story = await fetchPublishedStory(target.difficulty, target.storyId);
      if (!alive || !story) return;
      const titles: Record<number, string> = {};
      for (const p of story.parts ?? []) if (p.title?.trim()) titles[p.partNumber] = p.title.trim();
      setLoaded({ key, titles });
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the key stands for the target
  }, [key]);

  return loaded?.key === key ? loaded.titles : {};
};
