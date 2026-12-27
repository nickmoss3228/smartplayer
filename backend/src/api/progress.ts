// backend/src/api/progress.ts
//
// Learner progress as it travels over the wire: the quiz, the part-completion
// payout, the overview and per-story progress, achievements, listening time and
// the guest-to-account migration. The wallet and the reward bonus come from
// ./wallet.js. See that file's header for what this folder is and its rules.
//
// Request bodies (`*Body`) are exported for the mobile app's types; the
// controllers do not validate with them, they keep their own checks.

import { z } from "zod";
import { Reward } from "./economy.js";
import { LocalizedText } from "./story.js";
import { RewardBonus, Wallet } from "./wallet.js";

export const Difficulty = z.enum(["easy", "medium", "hard"]);
export type Difficulty = z.infer<typeof Difficulty>;

// ── Quiz ────────────────────────────────────────────────────────────────────

/** Quiz audio, absolute URLs for this environment. A DB story may lack either clip. */
export const QuizAudio = z.object({
  fast: z.string().nullable(),
  slow: z.string().nullable(),
});
export type QuizAudio = z.infer<typeof QuizAudio>;

/** One question as a learner sees it: never the answer key. */
export const QuizQuestion = z.object({
  question: z.string(),
  options: z.array(z.string()),
  /** Seconds into the part's audio where the answer is said; null if not set. */
  referenceTime: z.number().nullable(),
  audio: QuizAudio.optional(),
});
export type QuizQuestion = z.infer<typeof QuizQuestion>;

/** GET /api/progress/quiz/:difficulty/:storyId/:partNumber */
export const QuizResponse = z.object({
  questions: z.array(QuizQuestion),
});
export type QuizResponse = z.infer<typeof QuizResponse>;

/** POST /api/progress/quiz/:difficulty/:storyId/:partNumber/check-answer */
export const CheckAnswerBody = z.object({
  questionIndex: z.number().int(),
  selectedOption: z.number().int(),
});
export type CheckAnswerBody = z.infer<typeof CheckAnswerBody>;

/** The answer to check-answer: whether the pick was right, and which option was. */
export const CheckAnswerResponse = z.object({
  correct: z.boolean(),
  correctOption: z.number().int(),
});
export type CheckAnswerResponse = z.infer<typeof CheckAnswerResponse>;

// ── Completing a part ───────────────────────────────────────────────────────

/** POST /api/progress/complete: the whole quiz, graded on the server. */
export const CompleteLevelBody = z.object({
  difficulty: Difficulty,
  storyId: z.string(),
  partNumber: z.number().int().min(1),
  /** The chosen option of each question, in order. */
  answers: z.array(z.number().int()),
});
export type CompleteLevelBody = z.infer<typeof CompleteLevelBody>;

/** Cream paid by a pass. */
export const CreamAward = z.object({
  storyFinished: z.number().int(),
  streakWeek: z.number().int(),
});
export type CreamAward = z.infer<typeof CreamAward>;

/** The story's position after a completion. */
export const CompletedStoryProgress = z.object({
  completedParts: z.array(z.number().int()),
  currentPart: z.number().int(),
});
export type CompletedStoryProgress = z.infer<typeof CompletedStoryProgress>;

/** POST /api/progress/complete */
export const CompleteLevelResponse = z.object({
  message: z.string(),
  completed: z.boolean(),
  storyProgress: CompletedStoryProgress,
  /** The balance after a payout; null when this pass paid nothing. */
  wallet: Wallet.nullable(),
  bonus: RewardBonus.nullable(),
  cream: CreamAward.nullable(),
  /** The XP and milk of this pass; null when it was not passed. */
  reward: Reward.nullable().optional(),
  /** This pass finished the whole story: every part heard and passed. */
  setComplete: z.boolean().optional(),
});
export type CompleteLevelResponse = z.infer<typeof CompleteLevelResponse>;

// ── Overview and per-story progress ─────────────────────────────────────────

export const StoryOverview = z.object({
  storyId: z.string(),
  /** The admin's own label, in one language. Show `title` when it is there. */
  storyName: z.string(),
  /** What readers see. Absent on a story that is not in the database. */
  title: LocalizedText.optional(),
  characterIcon: z.string(),
  totalParts: z.number().int(),
  completedParts: z.array(z.number().int()),
  currentPart: z.number().int(),
});
export type StoryOverview = z.infer<typeof StoryOverview>;

export const DifficultyOverview = z.object({
  /** Parts completed, and parts there are, over every story of the difficulty. */
  completed: z.number().int(),
  total: z.number().int(),
  stories: z.array(StoryOverview),
});
export type DifficultyOverview = z.infer<typeof DifficultyOverview>;

/** GET /api/progress/overview */
export const OverviewResponse = z.object({
  easy: DifficultyOverview,
  medium: DifficultyOverview,
  hard: DifficultyOverview,
});
export type OverviewResponse = z.infer<typeof OverviewResponse>;

/** GET /api/progress/story/:difficulty/:storyId */
export const StoryProgressResponse = z.object({
  storyId: z.string(),
  difficulty: Difficulty,
  completedParts: z.array(z.number().int()),
  currentPart: z.number().int(),
  totalParts: z.number().int(),
});
export type StoryProgressResponse = z.infer<typeof StoryProgressResponse>;

/** One graded story part. */
export const LevelResult = z.object({
  completed: z.boolean(),
  correctAnswers: z.number().int(),
  totalQuestions: z.number().int(),
  /** ISO time; null if not recorded. */
  completedAt: z.string().nullable(),
});
export type LevelResult = z.infer<typeof LevelResult>;

/** GET /api/progress/:difficulty. `levelResults` is keyed "storyId:partNumber". */
export const DifficultyProgressResponse = z.object({
  completedLevels: z.array(z.number().int()),
  currentLevel: z.number().int(),
  levelResults: z.record(z.string(), LevelResult),
  totalLevels: z.number().int(),
});
export type DifficultyProgressResponse = z.infer<typeof DifficultyProgressResponse>;

// ── Achievements and listening time ─────────────────────────────────────────

/** The tier reached in each achievement; null until the first one. */
export const AchievementTiers = z.object({
  listeningTime: z.string().nullable(),
  questionsAnswered: z.string().nullable(),
  studyStreak: z.string().nullable(),
  storiesListened: z.string().nullable(),
  wordsLearned: z.string().nullable(),
});
export type AchievementTiers = z.infer<typeof AchievementTiers>;

export const AchievementStats = z.object({
  listeningSeconds: z.number().int(),
  questionsAnswered: z.number().int(),
  currentStreak: z.number().int(),
  longestStreak: z.number().int(),
  uniqueStoriesCount: z.number().int(),
  wordsLearned: z.number().int(),
});
export type AchievementStats = z.infer<typeof AchievementStats>;

/** GET /api/progress/achievements */
export const AchievementsResponse = z.object({
  achievements: AchievementTiers,
  stats: AchievementStats,
});
export type AchievementsResponse = z.infer<typeof AchievementsResponse>;

/** PATCH /api/progress/listening-time: the client's running total. */
export const ListeningTimeBody = z.object({
  totalSeconds: z.number().min(0),
});
export type ListeningTimeBody = z.infer<typeof ListeningTimeBody>;

/** The stored total, which only ever rises. */
export const ListeningTimeResponse = z.object({
  totalListeningSeconds: z.number().int(),
});
export type ListeningTimeResponse = z.infer<typeof ListeningTimeResponse>;

// ── Guest migration ─────────────────────────────────────────────────────────

/** POST /api/progress/migrate-guest: what a guest did before signing up. */
export const MigrateGuestBody = z.object({
  stories: z
    .array(
      z.object({
        difficulty: Difficulty,
        storyId: z.string(),
        results: z.array(
          z.object({
            partNumber: z.number().int(),
            correctAnswers: z.number().int(),
            totalQuestions: z.number().int(),
          }),
        ),
      }),
    )
    .optional(),
  learnedWords: z.array(z.string()).optional(),
  vocabBookmarks: z.array(z.string()).optional(),
});
export type MigrateGuestBody = z.infer<typeof MigrateGuestBody>;

export const MigrateGuestResponse = z.object({
  migrated: z.boolean(),
});
export type MigrateGuestResponse = z.infer<typeof MigrateGuestResponse>;
