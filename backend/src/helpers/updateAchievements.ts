// helpers/updateAchievements.js
import { users } from "../db/index.js";
import { computeHighestTier, isTierHigher } from "../config/achievements.js";
import type { AchievementCategory, AchievementTier } from "../config/achievements.js";
import type { User } from "../db/index.js";

// Achievement category -> the column holding its tier.
const COLUMN = {
  listeningTime: "achievementListeningTime",
  questionsAnswered: "achievementQuestionsAnswered",
  studyStreak: "achievementStudyStreak",
  storiesListened: "achievementStoriesListened",
  wordsLearned: "achievementWordsLearned",
} as const satisfies Record<AchievementCategory, keyof User>;

/**
 * Recomputes all achievement tiers for a user and persists any upgrades.
 *
 * Upgrades only, decided against the tiers read a moment earlier — the same
 * read-then-write the Mongo version did. Two concurrent recomputes from
 * different stats could in principle let the lower one land second; tiers are
 * cosmetic and re-derived on the next completion, so this keeps parity rather
 * than adding a guard nothing has needed.
 */
export async function updateAchievements(
  userId: string,
  stats: {
    listeningSeconds?: number;
    questionsAnswered?: number;
    currentStreak?: number;
    uniqueStoriesCount?: number;
    wordsLearned?: number;
  },
): Promise<void> {
  const user = await users.findById(userId);
  if (!user) return;

  const categories: Record<AchievementCategory, number | undefined> = {
    listeningTime:     stats.listeningSeconds,
    questionsAnswered: stats.questionsAnswered,
    studyStreak:       stats.currentStreak,
    storiesListened:   stats.uniqueStoriesCount,
    wordsLearned:      stats.wordsLearned,
  };

  const updates: Partial<Pick<User, (typeof COLUMN)[AchievementCategory]>> = {};

  for (const [category, value] of Object.entries(categories) as [AchievementCategory, number | undefined][]) {
    const newTier = computeHighestTier(category, value);
    // The column is plain text in the schema; only tiers are ever written to it.
    const currentTier = user[COLUMN[category]] as AchievementTier | null;
    if (isTierHigher(currentTier, newTier)) {
      updates[COLUMN[category]] = newTier;
    }
  }

  if (Object.keys(updates).length > 0) {
    await users.update(userId, updates);
  }
}
