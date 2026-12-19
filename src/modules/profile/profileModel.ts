// modules/profile/profileModel.ts
//
// The numbers behind the Profile page (/dashboard): XP and the penguin's
// level, the streak week, today's parts against the daily goal, and the badge
// shelf. Everything is worked out from data the app already loads (the
// achievement stats and the per-part progress), so there is no XP column in
// the database and nothing to keep in sync.
//
// XP only ever grows: every source is a lifetime total (minutes listened,
// answers given, words mastered, different stories heard), so the level can
// never drop, not even when new stories come out. That is the whole point of
// replacing the old rank, which was a share of the catalogue.

import {
  ACHIEVEMENT_CATEGORIES,
  getEarnedTiers,
  getNextTier,
  getTierProgress,
  type AchievementCategory,
  type AchievementTier,
} from '../../config/achievementsConfig';
import type { DetailedProgressMap } from '../../types/Dashboard';

/** What one unit of each activity is worth. The XP sheet lists these. */
export const XP_RULES = {
  listeningMinute: 1,
  answer: 2,
  word: 5,
  story: 20,
} as const;

export interface XpStats {
  listeningSeconds: number;
  questionsAnswered: number;
  wordsLearned: number;
  uniqueStoriesCount: number;
}

export interface XpBreakdown {
  total: number;
  listening: number;
  answers: number;
  words: number;
  stories: number;
}

const n = (v: number | null | undefined) => (Number.isFinite(v) && (v as number) > 0 ? Math.floor(v as number) : 0);

export function xpFrom(stats: XpStats): XpBreakdown {
  const listening = Math.floor(n(stats.listeningSeconds) / 60) * XP_RULES.listeningMinute;
  const answers = n(stats.questionsAnswered) * XP_RULES.answer;
  const words = n(stats.wordsLearned) * XP_RULES.word;
  const stories = n(stats.uniqueStoriesCount) * XP_RULES.story;
  return { total: listening + answers + words + stories, listening, answers, words, stories };
}

/** XP needed to reach a level: 0, 100, 300, 600, 1000… (each step 100 more). */
export const levelStart = (level: number): number => 50 * level * (level - 1);

/** Penguin titles by the level they start at, lowest first (profile.titles.<key>). */
export const LEVEL_TITLES: { from: number; key: string }[] = [
  { from: 1, key: 'chick' },
  { from: 3, key: 'listener' },
  { from: 6, key: 'connoisseur' },
  { from: 10, key: 'master' },
  { from: 15, key: 'legend' },
];

export interface LevelInfo {
  level: number;
  titleKey: string;
  /** XP into this level, and the size of the step to the next one. */
  into: number;
  span: number;
  /** XP still missing for the next level. */
  toNext: number;
  /** 0–100 along the bar. */
  percent: number;
}

export function levelFor(xp: number): LevelInfo {
  const total = n(xp);
  let level = 1;
  while (levelStart(level + 1) <= total) level++;
  const start = levelStart(level);
  const span = levelStart(level + 1) - start;
  const into = total - start;
  const titleKey = [...LEVEL_TITLES].reverse().find((t) => level >= t.from)?.key ?? 'chick';
  return { level, titleKey, into, span, toNext: span - into, percent: Math.round((into / span) * 100) };
}

// ── Days ────────────────────────────────────────────────────────────────────
// The streak is counted in Moscow days on the server (helpers/moscowDay), so
// the week row uses Moscow days too: a part passed at 01:00 in Vladivostok
// lands on the same day the server counted.

const dayFmt = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Moscow',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** "2026-12-19", the Moscow calendar day of a moment. */
export const moscowDay = (at: Date): string => dayFmt.format(at);

/** Every Moscow day on which at least one part was passed, with its count. */
export function partsByDay(progress: DetailedProgressMap | null | undefined): Map<string, number> {
  const days = new Map<string, number>();
  if (!progress) return days;
  for (const diff of Object.values(progress)) {
    const results = diff?.levelResults;
    if (!results) continue;
    for (const result of Object.values(results)) {
      if (!result?.completed || !result.completedAt) continue;
      const at = new Date(result.completedAt);
      if (Number.isNaN(at.getTime())) continue;
      const key = moscowDay(at);
      days.set(key, (days.get(key) ?? 0) + 1);
    }
  }
  return days;
}

export interface WeekDay {
  day: string;
  /** 0 = Monday … 6 = Sunday. */
  weekday: number;
  parts: number;
  isToday: boolean;
  isFuture: boolean;
}

/** Monday to Sunday of the Moscow week that holds `now`. */
export function weekRow(byDay: Map<string, number>, now = new Date()): WeekDay[] {
  const today = moscowDay(now);
  // Noon UTC on today's Moscow date: whole-day steps from it never cross a
  // date line, whatever the browser's own zone is.
  const anchor = new Date(`${today}T12:00:00Z`);
  const weekday = (anchor.getUTCDay() + 6) % 7;
  const out: WeekDay[] = [];
  for (let i = 0; i < 7; i++) {
    const d = new Date(anchor);
    d.setUTCDate(anchor.getUTCDate() - weekday + i);
    const day = d.toISOString().slice(0, 10);
    out.push({ day, weekday: i, parts: byDay.get(day) ?? 0, isToday: day === today, isFuture: day > today });
  }
  return out;
}

// ── Badges ──────────────────────────────────────────────────────────────────
// A badge is one tier of one achievement category (5 × 5 = 25). The streak
// category counts the LONGEST streak, so a badge once shown is never taken
// back when a streak breaks.

export interface BadgeValues {
  listeningTime: number;
  questionsAnswered: number;
  studyStreak: number;
  storiesListened: number;
  wordsLearned: number;
}

export interface Badge {
  id: string;
  category: AchievementCategory;
  tier: AchievementTier;
}

export interface NextBadge extends Badge {
  percent: number;
  missing: number;
}

const valueOf = (values: BadgeValues, key: string): number =>
  n((values as unknown as Record<string, number>)[key]);

export function earnedBadges(values: BadgeValues): Badge[] {
  return ACHIEVEMENT_CATEGORIES.flatMap((category) =>
    getEarnedTiers(category.tiers, valueOf(values, category.key)).map((tier) => ({
      id: `${category.key}:${tier.tier}`,
      category,
      tier,
    })),
  );
}

/** The unearned badge closest to done, for the shelf's "next" ring. */
export function nextBadge(values: BadgeValues): NextBadge | null {
  let best: NextBadge | null = null;
  for (const category of ACHIEVEMENT_CATEGORIES) {
    const value = valueOf(values, category.key);
    const tier = getNextTier(category.tiers, value);
    if (!tier) continue;
    const percent = getTierProgress(category.tiers, value);
    if (!best || percent > best.percent) {
      best = { id: `${category.key}:${tier.tier}`, category, tier, percent, missing: tier.threshold - value };
    }
  }
  return best;
}

export const BADGE_TOTAL = ACHIEVEMENT_CATEGORIES.reduce((sum, c) => sum + c.tiers.length, 0);
