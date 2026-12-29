// controllers/progress.controller.ts
import type { Request, Response } from "express";
import type { AuthedRequest } from "../types/express.js";
import {
  db,
  experience,
  penguin,
  progress as progressRepo,
  stories as storiesRepo,
  userDocs,
  users as usersRepo,
  wallet as walletRepo,
} from "../db/index.js";
import type { Difficulty, Tx, UserDoc } from "../db/index.js";
import type { SafeUser } from "../db/repos/users.repo.js";
import type { PartKey } from "../db/repos/experience.repo.js";
import type { VocabPlace } from "../db/repos/stories.repo.js";
import { updateAchievements } from "../helpers/updateAchievements.js";
import { publicLook } from "./penguin.controller.js";
import { applyLevelCompletion } from "../helpers/applyLevelCompletion.js";
import {
  getStoryMeta,
  getAllStoryMeta,
  getPublicQuizAsync,
  getQuizAnswerKeyAsync,
  scoreQuizSubmissionAsync,
} from "../helpers/storyLookup.js";
import { awardCurrency } from "../helpers/awardCurrency.js";
import { streakWeekCream } from "../helpers/creamRewards.js";
import { getEconomy } from "../helpers/economyStore.js";
import { emptyPot, partShape, payListens, payQuiz, paySet, paySosMilk, settle } from "../helpers/experience.js";
import { partitionVocabKeys } from "../helpers/vocabKeyCatalog.js";
import { LEGACY_VOCAB_KEYS } from "../config/vocabKeys.js";
import { spendCurrency } from "../helpers/spendCurrency.js";
import { recordActivity } from "../helpers/activityDay.js";
import { getShopItem } from "../config/shopCatalog.js";
import { getCharacterItem } from "../config/characterCatalog.js";
import { sanitizeLook } from "../config/characterLook.js";
import {
  FLOOR_SLOTS,
  WALL_SLOTS,
  BACK_WALL_SLOTS,
  SIDE_WALL_SLOTS,
  clampFloorPlacement,
  clampWallPlacement,
  floorOverlaps,
  wallOverlaps,
} from "../config/roomLayout.js";
import { accessFor, isPartVisible, isPreviewPart } from "../config/entitlements.js";
import type { Access } from "../config/entitlements.js";
import { getCatalog } from "../helpers/catalogStore.js";
import { config } from "../config/env.js";
import { advanceStreak, liveStreak } from "../helpers/moscowDay.js";
import { PhraseRepeatBody, type PhraseRepeatResponse, type WalletResponse } from "../api/wallet.js";
import { XP_SOURCES, partMaths, scaled, type Economy } from "../api/economyMath.js";
import { GuestExperience, VocabRound, type Reward } from "../api/economy.js";
import type { LearnedWordsResponse, VocabBookmarksResponse, VocabCompleteResponse, VocabLookupResponse } from "../api/vocab.js";
import type {
  AchievementsResponse,
  CheckAnswerResponse,
  CompleteLevelResponse,
  DifficultyProgressResponse,
  ListeningTimeResponse,
  MigrateGuestResponse,
  OverviewResponse,
  QuizResponse,
  StoryProgressResponse,
} from "../api/progress.js";

const difficulties: Difficulty[] = ["easy", "medium", "hard"];

// GET /progress/:difficulty
export async function getProgress(req: AuthedRequest, res: Response) {
  try {
    const { difficulty } = req.params as { difficulty: Difficulty };
    const userId = req.user._id;

    if (!difficulties.includes(difficulty))
      return res.status(400).json({ message: "Invalid difficulty level" });

    // Read-only: the row is created by the first quiz completion
    // (applyLevelCompletion), so opening a level writes nothing. With no row,
    // answer with the column defaults.
    const progress = await progressRepo.findFor(userId, difficulty);
    if (!progress) {
      return res.json({
        completedLevels: [],
        currentLevel: 1,
        levelResults: {},
        totalLevels: 0,
      } satisfies DifficultyProgressResponse);
    }

    res.json({
      completedLevels: progress.completedLevels,
      currentLevel: progress.currentLevel,
      // completedAt is a Date here and an ISO string once res.json has run
      levelResults: (await progressRepo.levelResultsMap(progress.id)) as unknown as DifficultyProgressResponse["levelResults"],
      totalLevels: progress.completedLevels.length,
    } satisfies DifficultyProgressResponse);
  } catch (error) {
    console.error("Get progress error:", error);
    res.status(500).json({ message: "Server error" });
  }
}

// GET /progress/story/:difficulty/:storyId
export async function getStoryProgress(req: AuthedRequest, res: Response) {
  try {
    const { difficulty, storyId } = req.params as { difficulty: Difficulty; storyId: string };
    const userId = req.user._id;

    if (!difficulties.includes(difficulty))
      return res.status(400).json({ message: "Invalid difficulty" });

    const storyMeta = await getStoryMeta(difficulty, storyId);
    if (!storyMeta)
      return res.status(400).json({ message: "Unknown storyId" });

    const doc = await progressRepo.storyProgressFor(userId, difficulty, storyId);
    if (!doc) {
      // Return empty progress — don't create a row yet
      return res.json({
        storyId,
        difficulty,
        completedParts: [],
        currentPart: 1,
        totalParts: storyMeta.totalParts,
      } satisfies StoryProgressResponse);
    }

    res.json({
      storyId,
      difficulty,
      completedParts: doc.completedParts,
      currentPart: doc.currentPart,
      totalParts: storyMeta.totalParts,
    } satisfies StoryProgressResponse);
  } catch (error) {
    console.error("Get story progress error:", error);
    res.status(500).json({ message: "Server error" });
  }
}

// ── helpers ────────────────────────────────────────────────────────────────

/** The achievement tiers of a users row, in the shape the API returns. */
function achievementsOf(row: SafeUser) {
  return {
    listeningTime: row.achievementListeningTime,
    questionsAnswered: row.achievementQuestionsAnswered,
    studyStreak: row.achievementStudyStreak,
    storiesListened: row.achievementStoriesListened,
    wordsLearned: row.achievementWordsLearned,
  };
}

/**
 * Run `fn` in a transaction holding the user's row lock.
 *
 * Every shop handler below is read-check-write: "is this owned? no — charge,
 * then record it". Mongo ran those as separate writes, so two taps could both
 * pass the check and both be charged. Holding the row makes the second tap
 * wait for the first to commit, and then it sees the item as owned.
 *
 * `fn` returns { status, body }; the transaction commits either way, and a
 * refusal has simply written nothing.
 */
function withLockedUser(
  userId: string,
  fn: (user: UserDoc, tx: Tx) => Promise<{ status: number; body: unknown }>,
): Promise<{ status: number; body: unknown }> {
  return db().transaction(async (tx) => {
    const user = await userDocs.loadUser(userId, { lock: true }, tx);
    if (!user) return { status: 404, body: { message: "User not found" } };
    return fn(user, tx);
  });
}

/**
 * Shared gate for the two public quiz endpoints.
 *
 * These are the sibling leak to getPublishedStory: they take the same
 * (difficulty, storyId, partNumber) and hand back question text and a
 * right/wrong oracle for ANY part of ANY story, with no auth at all. Gating
 * the story endpoint while leaving these open would mean a locked part's quiz
 * still played — and, through completeLevel, still paid out BitAward.
 *
 * Returns null when the caller may proceed, or a {status, body} to send.
 */
export async function refuseIfLocked(req: Request, difficulty: Difficulty, storyId: string, partNumber: number | string) {
  const access = accessFor(req.user?.entitlements, difficulty, storyId, {
    authenticated: Boolean(req.user),
    catalog: await getCatalog(),
    paywallEnabled: config.payments.paywallEnabled,
    signupWallEnabled: config.payments.signupWallEnabled,
  });
  // A preview part is audible for 30 seconds, which is not enough to be quizzed
  // on — and a pass would pay out BitAward for a part nobody has bought.
  if (isPartVisible(access, partNumber) && !isPreviewPart(access, partNumber)) return null;
  return {
    status: 403,
    body: {
      message: "This part has not been unlocked.",
      // Distinct from ACCOUNT_BANNED so the client shows a paywall rather than
      // signing the user out — services/apiClient.ts branches on `code`.
      code: "PART_LOCKED",
    },
  };
}

// ── GET /progress/quiz/:difficulty/:storyId/:partNumber ────────────────────
// Public, behind optionalAuth — serves quiz questions with `correctAnswer`
// stripped out, so the answer key never reaches the client. Guests need this
// too (they take quizzes before ever signing up), which is why it is not
// behind authenticateToken; but the caller is identified when possible so a
// locked part's quiz can be refused. See refuseIfLocked above.
export async function getQuiz(req: Request, res: Response) {
  try {
    const { difficulty, storyId, partNumber } = req.params as { difficulty: Difficulty; storyId: string; partNumber: string };

    if (!difficulties.includes(difficulty))
      return res.status(400).json({ message: "Invalid difficulty level" });

    const storyMeta = await getStoryMeta(difficulty, storyId);
    if (!storyMeta)
      return res.status(400).json({ message: "Unknown storyId for this difficulty" });

    const refusal = await refuseIfLocked(req, difficulty, storyId, partNumber);
    if (refusal) return res.status(refusal.status).json(refusal.body);

    const questions = await getPublicQuizAsync(difficulty, storyId, partNumber);
    if (!questions)
      return res.status(404).json({ message: "No quiz available for this part" });

    res.json({ questions } satisfies QuizResponse);
  } catch (error) {
    console.error("Get quiz error:", error);
    res.status(500).json({ message: "Server error" });
  }
}

// ── POST /progress/quiz/:difficulty/:storyId/:partNumber/check-answer ──────
// Public behind optionalAuth, same reasoning as getQuiz above. Answers "was
// that option right", and — once an answer is in — which option was, so a
// student who missed learns the answer instead of only that they missed. That
// gives nothing away: the same student could already find it by retrying, and
// it is one question per request, never the whole key. It doesn't touch
// progress/rewards on its own. The authoritative, reward-granting grading
// still happens in completeLevel below, which re-scores the whole submission
// server-side regardless of what this endpoint said during the quiz.
export async function checkQuizAnswer(req: Request, res: Response) {
  try {
    const { difficulty, storyId, partNumber } = req.params as { difficulty: Difficulty; storyId: string; partNumber: string };
    const { questionIndex, selectedOption } = req.body;

    if (!difficulties.includes(difficulty))
      return res.status(400).json({ message: "Invalid difficulty level" });

    if (typeof questionIndex !== "number" || typeof selectedOption !== "number")
      return res.status(400).json({ message: "Missing required fields" });

    const refusal = await refuseIfLocked(req, difficulty, storyId, partNumber);
    if (refusal) return res.status(refusal.status).json(refusal.body);

    const answerKey = await getQuizAnswerKeyAsync(difficulty, storyId, partNumber);
    if (!answerKey || questionIndex < 0 || questionIndex >= answerKey.length)
      return res.status(400).json({ message: "Invalid question for this part" });

    const correctOption = answerKey[questionIndex];
    res.json({ correct: selectedOption === correctOption, correctOption: correctOption! } satisfies CheckAnswerResponse);
  } catch (error) {
    console.error("Check quiz answer error:", error);
    res.status(500).json({ message: "Server error" });
  }
}

// ── POST /progress/complete ────────────────────────────────────────────────

export async function completeLevel(req: AuthedRequest, res: Response) {
  try {
    const { difficulty, storyId, partNumber, answers } = req.body;
    const userId = req.user._id;

    if (!difficulties.includes(difficulty))
      return res.status(400).json({ message: "Invalid difficulty level" });

    if (!storyId || partNumber === undefined || !Array.isArray(answers))
      return res.status(400).json({ message: "Missing required fields" });

    // The part number lands in integer columns and an array of integers, where
    // "2" or 2.5 would be a query error rather than a 400.
    if (!Number.isInteger(partNumber) || partNumber < 1)
      return res.status(400).json({ message: "Missing required fields" });

    const storyMeta = await getStoryMeta(difficulty, storyId);
    if (!storyMeta)
      return res.status(400).json({ message: "Unknown storyId for this difficulty" });

    // Completing a part marks progress AND mints BitAward, so it has to honour
    // the paywall too. Without this, the quiz endpoints could be locked down
    // and a direct POST here would still pay out for a part the user never
    // unlocked — the answer key is fetched server-side, so it does not even
    // need the quiz endpoints to succeed first.
    const refusal = await refuseIfLocked(req, difficulty, storyId, partNumber);
    if (refusal) return res.status(refusal.status).json(refusal.body);

    // Grade against the server-held answer key — never trust a client-reported
    // score, since a direct API call could otherwise forge a passing result.
    const scored = await scoreQuizSubmissionAsync(difficulty, storyId, partNumber, answers);
    if (!scored)
      return res.status(400).json({ message: "Invalid quiz submission for this part" });
    const { correctAnswers, totalQuestions } = scored;

    // The streak and the reward are written inside the completion's own
    // transaction: a crash can no longer record a pass without its payout.
    const economy = await getEconomy();
    const perfect = correctAnswers === totalQuestions;
    const { isCompleted, storyProgress, extra } = await applyLevelCompletion({
      userId,
      difficulty,
      storyId,
      partNumber,
      correctAnswers,
      totalQuestions,
      storyMeta,
      inTransaction: async (tx, { isCompleted: passed }) => {
        if (!passed) return { wallet: null, user: null, streak: null, cream: null, reward: null, setComplete: false };
        const xp = (await experience.lockXp(userId, tx)) ?? 0;

        // ── Streak (Moscow day, see helpers/moscowDay.js) ─────────────────
        const user = await usersRepo.findById(userId, tx);
        const streak = advanceStreak({
          current: user?.streakCurrent ?? 0,
          longest: user?.streakLongest ?? 0,
          lastSubmittedDate: user?.streakLastSubmittedDate ?? null,
        });
        await usersRepo.update(
          userId,
          {
            streakCurrent: streak.current,
            streakLongest: streak.longest,
            streakLastSubmittedDate: streak.lastSubmittedDate,
          },
          tx,
        );

        // ── XP and milk, each once per part (helpers/experience.ts) ───────
        // Paid from a ledger, not on every passing submission: check-answer
        // tells a student the right option, so a script could learn a quiz and
        // resubmit it in a loop. XP is for passing, milk for no mistakes; a
        // perfect attempt after an ordinary pass still earns its milk.
        const key = { difficulty, storyId, partNumber };
        const pot = emptyPot();
        await payQuiz(pot, economy, { userId, key, quiz: "audio", passed, perfect }, tx);
        const setComplete = await paySet(pot, economy, { userId, difficulty, storyId, totalParts: storyMeta.totalParts }, tx);
        const reward = await settle(userId, xp, pot, economy, tx);

        // ── Cream: a week of streak (config/currency.js CREAM_REWARDS) ────
        const cream = { storyFinished: 0, streakWeek: streakWeekCream(user?.streakCurrent ?? 0, streak.current) };
        const wallet = cream.streakWeek
          ? await awardCurrency(userId, { cream: cream.streakWeek }, tx)
          : reward.wallet;
        return { wallet, user, streak, cream: cream.streakWeek ? cream : null, reward, setComplete };
      },
    });

    // Pilot measurement (user_activity_day). Every graded submission counts,
    // and every pass, first or repeat: replaying a part is still practice.
    await recordActivity(userId, { quizSubmissions: 1, partsPassed: isCompleted ? 1 : 0 });

    let wallet = null;
    let cream = null;
    if (isCompleted) {
      wallet = extra!.wallet;
      cream = extra!.cream ?? null;

      // ── Achievement check (a recompute, safe outside the transaction) ───
      const [questionsAnswered, uniqueStoriesCount] = await Promise.all([
        progressRepo.questionsAnsweredTotal(userId),
        progressRepo.uniqueCompletedStoriesCount(userId),
      ]);

      await updateAchievements(userId, {
        listeningSeconds: extra!.user?.totalListeningSeconds ?? 0,
        questionsAnswered,
        currentStreak: extra!.streak!.current,
        uniqueStoriesCount,
      });
    }

    res.json({
      message: isCompleted
        ? "Part completed successfully"
        : "Part not completed. Try again!",
      completed: isCompleted,
      storyProgress: {
        completedParts: storyProgress.completedParts,
        currentPart: storyProgress.currentPart,
      },
      wallet,
      bonus: null,
      // cream paid by this pass: { storyFinished, streakWeek }, or null
      cream,
      reward: extra?.reward ?? null,
      setComplete: extra?.setComplete ?? false,
    } satisfies CompleteLevelResponse);
  } catch (error) {
    console.error("Complete level error:", error);
    res.status(500).json({ message: "Server error" });
  }
}

// ── POST /progress/migrate-guest ───────────────────────────────────────────
// Folds a guest's locally-saved trial-level progress (from before they had
// an account) into their freshly created/logged-in account. Never trusts
// the client's claims blindly — every entry is re-validated the same way a
// real-time /progress/complete submission would be, plus a hard bound on
// partNumber: a guest could only ever have taken the quiz on parts the
// paywall gives away in full (see accessFor in config/entitlements.js).

export async function migrateGuestProgress(req: AuthedRequest, res: Response) {
  try {
    const { stories, learnedWords } = req.body;
    const userId = req.user._id;

    if (stories !== undefined && !Array.isArray(stories))
      return res.status(400).json({ message: "stories must be an array" });
    if (
      learnedWords !== undefined &&
      (!Array.isArray(learnedWords) || !learnedWords.every((w) => typeof w === "string"))
    )
      return res.status(400).json({ message: "learnedWords must be an array of strings" });

    const economy = await getEconomy();
    for (const entry of stories ?? []) {
      const { difficulty, storyId, results } = entry ?? {};
      if (!difficulties.includes(difficulty)) continue;

      const storyMeta = await getStoryMeta(difficulty, storyId);
      if (!storyMeta) continue;
      if (!Array.isArray(results)) continue;

      const guestAccess = accessFor(null, difficulty, storyId, {
        authenticated: false,
        catalog: await getCatalog(),
      });

      for (const r of results) {
        const { partNumber, correctAnswers, totalQuestions } = r ?? {};
        const isValid =
          Number.isInteger(partNumber) &&
          partNumber >= 1 &&
          isPartVisible(guestAccess, partNumber) &&
          !isPreviewPart(guestAccess, partNumber) &&
          partNumber <= storyMeta.totalParts &&
          Number.isInteger(correctAnswers) &&
          Number.isInteger(totalQuestions) &&
          totalQuestions > 0 &&
          correctAnswers >= 0 &&
          correctAnswers <= totalQuestions;

        if (!isValid) continue; // skip anything out of trial bounds or malformed

        // A quiz passed as a guest pays what one passed signed in does, once
        // per part, so a new account doesn't start at zero after the guest
        // already earned it. The score is the browser's claim, which is why it
        // is bounded to the parts a guest can open in full.
        await applyLevelCompletion({
          userId,
          difficulty,
          storyId,
          partNumber,
          correctAnswers,
          totalQuestions,
          storyMeta,
          inTransaction: async (tx, { isCompleted: passed }) => {
            const xp = await experience.lockXp(userId, tx);
            if (!passed || xp === null) return;
            const pot = emptyPot();
            const key = { difficulty, storyId, partNumber };
            await payQuiz(pot, economy, { userId, key, quiz: "audio", passed, perfect: correctAnswers === totalQuestions }, tx);
            await settle(userId, xp, pot, economy, tx);
          },
        });
      }
    }

    const guestXp = GuestExperience.safeParse(req.body.experience);
    if (guestXp.success) await migrateGuestExperience(userId, guestXp.data, economy);

    // Held to the same rule as a live vocab round: only real catalogue words
    // from parts a guest could open, and a sane number of them. This used to
    // insert whatever strings arrived, so one request could add thousands of
    // invented "learned words" and forge the wordsLearned achievement.
    if (learnedWords && learnedWords.length > 0) {
      const { known } = await partitionVocabKeys(normalizeVocabKeys(learnedWords.slice(0, MAX_GUEST_WORDS)));
      const openToGuest = await keysOpenTo(known, null);
      if (openToGuest.length > 0) await progressRepo.addLearnedWords(userId, openToGuest);
    }

    // A guest's bookmarks, kept in the browser until now. Malformed or unknown
    // keys are dropped quietly: a bad entry must not cost the guest the rest.
    const { vocabBookmarks } = req.body;
    if (Array.isArray(vocabBookmarks) && vocabBookmarks.length > 0) {
      const keys = normalizeVocabKeys(vocabBookmarks.slice(0, MAX_BOOKMARKS));
      const { known } = await partitionVocabKeys(keys);
      const room = MAX_BOOKMARKS - (await progressRepo.vocabBookmarkCount(userId));
      if (room > 0) await progressRepo.addVocabBookmarks(userId, known.slice(0, room));
    }

    const [user, wordsLearned, questionsAnswered, uniqueStoriesCount] = await Promise.all([
      usersRepo.findById(userId),
      progressRepo.learnedWordCount(userId),
      progressRepo.questionsAnsweredTotal(userId),
      progressRepo.uniqueCompletedStoriesCount(userId),
    ]);

    await updateAchievements(userId, {
      listeningSeconds: user?.totalListeningSeconds ?? 0,
      questionsAnswered,
      currentStreak: user?.streakCurrent ?? 0,
      uniqueStoriesCount,
      wordsLearned,
    });

    res.json({ migrated: true } satisfies MigrateGuestResponse);
  } catch (error) {
    console.error("Migrate guest progress error:", error);
    res.status(500).json({ message: "Server error" });
  }
}

// ── PATCH /progress/listening-time ────────────────────────────────────────
// Called by the frontend periodically to sync localStorage seconds to DB.

// Listening a guest may carry into a new account (see syncListeningTime).
const GUEST_LISTENING_GRACE_SECONDS = 24 * 60 * 60;

export async function syncListeningTime(req: AuthedRequest, res: Response) {
  try {
    const { totalSeconds } = req.body;
    const userId = req.user._id;

    if (typeof totalSeconds !== "number" || !Number.isFinite(totalSeconds) || totalSeconds < 0)
      return res.status(400).json({ message: "Invalid totalSeconds value" });

    const before = await usersRepo.findById(userId);
    if (!before) return res.status(404).json({ message: "User not found" });

    // The total is the client's claim, so it is held to what is physically
    // possible: nobody can have listened longer than their account has existed,
    // plus a day of listening done as a guest before signing up. Without this a
    // single request could claim 2,000,000,000 seconds — the top achievement on
    // the spot, and never correctable since the total only rises — and anything
    // past the integer column's range was a 500.
    const accountAgeSeconds = Math.max(0, (Date.now() - new Date(before.createdAt).getTime()) / 1000);
    const ceiling = Math.floor(accountAgeSeconds + GUEST_LISTENING_GRACE_SECONDS);
    const claimed = Math.min(Math.floor(totalSeconds), ceiling);

    if (claimed <= (before.totalListeningSeconds ?? 0)) {
      // Nothing to update, but still return current value so frontend is in sync
      return res.json({ totalListeningSeconds: before.totalListeningSeconds } satisfies ListeningTimeResponse);
    }

    // Only ever increases — enforced inside the UPDATE, not by the check above.
    const stored = await usersRepo.raiseListeningSeconds(userId, claimed);

    // Credit today with what this sync added. Read-then-write, so two syncs
    // racing from two tabs can over-count a little; the per-day figure is a
    // pilot measure, and the lifetime total above stays exact.
    const added = (stored ?? 0) - (before.totalListeningSeconds ?? 0);
    if (added > 0) await recordActivity(userId, { listeningSeconds: added });

    // Check listening achievement with updated value
    const [questionsAnswered, uniqueStoriesCount] = await Promise.all([
      progressRepo.questionsAnsweredTotal(userId),
      progressRepo.uniqueCompletedStoriesCount(userId),
    ]);

    await updateAchievements(userId, {
      listeningSeconds: stored ?? 0,
      questionsAnswered,
      currentStreak: before.streakCurrent ?? 0,
      uniqueStoriesCount,
    });

    res.json({ totalListeningSeconds: stored! } satisfies ListeningTimeResponse);
  } catch (error) {
    console.error("Sync listening time error:", error);
    res.status(500).json({ message: "Server error" });
  }
}

// ── GET /api/user/achievements ─────────────────────────────────────────────

export async function getAchievements(req: AuthedRequest, res: Response) {
  try {
    const userId = req.user._id;

    const [user, wordsLearned, questionsAnswered, uniqueStoriesCount] = await Promise.all([
      usersRepo.findById(userId),
      progressRepo.learnedWordCount(userId),
      progressRepo.questionsAnsweredTotal(userId),
      progressRepo.uniqueCompletedStoriesCount(userId),
    ]);

    if (!user) return res.status(404).json({ message: "User not found" });

    res.json({
      achievements: achievementsOf(user),
      stats: {
        listeningSeconds:  user.totalListeningSeconds ?? 0,
        questionsAnswered,
        // Live, not stored: the stored count only changes on a pass, so a
        // student who stopped a week ago would otherwise still see their streak.
        currentStreak:     liveStreak(user.streakCurrent, user.streakLastSubmittedDate),
        longestStreak:     user.streakLongest ?? 0,
        uniqueStoriesCount,
        wordsLearned,
      },
    } satisfies AchievementsResponse);
  } catch (error) {
    console.error("Get achievements error:", error);
    res.status(500).json({ message: "Server error" });
  }
}

// ── GET /progress/vocab-learned ─────────────────────────────────────────────
// Returns every vocab word key the student has ever correctly identified, so
// the Player can pre-color already-learned words on load.

export async function getLearnedWords(req: AuthedRequest, res: Response) {
  try {
    res.json({ learnedWords: await progressRepo.learnedWords(req.user._id) } satisfies LearnedWordsResponse);
  } catch (error) {
    console.error("Get learned words error:", error);
    res.status(500).json({ message: "Server error" });
  }
}

// ── Vocabulary bookmarks ────────────────────────────────────────────────────
// Words a student chose to come back to (the «Закладки» tab of the копилка).
// Separate from the learned set and worth nothing, so there is nothing to forge:
// the checks only keep the table to real words and a sane size.

// Far more than anyone bookmarks; a cap so one account cannot grow the table forever.
const MAX_BOOKMARKS = 1000;

/** Lowercased, trimmed, de-duplicated strings of a sane length; anything else dropped. */
function normalizeVocabKeys(values: unknown[]): string[] {
  return [
    ...new Set(
      values
        .filter((v): v is string => typeof v === "string" && v.length <= MAX_WORD_LENGTH)
        .map((v) => v.toLowerCase().trim())
        .filter(Boolean),
    ),
  ];
}

// GET /progress/vocab-bookmarks → { bookmarks: string[] }, newest first
export async function getVocabBookmarks(req: AuthedRequest, res: Response) {
  try {
    res.json({ bookmarks: await progressRepo.vocabBookmarks(req.user._id) } satisfies VocabBookmarksResponse);
  } catch (error) {
    console.error("Get vocab bookmarks error:", error);
    res.status(500).json({ message: "Server error" });
  }
}

// PUT /progress/vocab-bookmarks  { key, bookmarked } → { bookmarks }
// Sets one word's bookmark to the given state, so a repeated request (a double
// tap, a retry) cannot flip it back.
export async function setVocabBookmark(req: AuthedRequest, res: Response) {
  try {
    const { key, bookmarked } = req.body ?? {};
    const [word] = normalizeVocabKeys([key]);
    if (!word || typeof bookmarked !== "boolean") {
      return res.status(400).json({ message: "key must be a word key and bookmarked a boolean" });
    }
    const userId = req.user._id;

    if (bookmarked) {
      const { known } = await partitionVocabKeys([word]);
      if (known.length === 0) return res.status(400).json({ message: "Unknown word" });
      if ((await progressRepo.vocabBookmarkCount(userId)) >= MAX_BOOKMARKS) {
        return res.status(409).json({ message: `At most ${MAX_BOOKMARKS} bookmarks`, code: "BOOKMARKS_FULL" });
      }
      await progressRepo.addVocabBookmarks(userId, [word]);
    } else {
      await progressRepo.removeVocabBookmark(userId, word);
    }
    res.json({ bookmarks: await progressRepo.vocabBookmarks(userId) } satisfies VocabBookmarksResponse);
  } catch (error) {
    console.error("Set vocab bookmark error:", error);
    res.status(500).json({ message: "Server error" });
  }
}

// POST /progress/vocab-lookup  { keys } → { places }
// Turns word keys (a копилка, a list of bookmarks) into what the копилка draws:
// the Russian word, its clip, and the story and part it is from — one entry per
// place the word appears. Public behind optionalAuth, because a guest's копилка
// lives in their browser; and a place is only returned from a part the caller
// may open, so this never shows the words of a part they have not unlocked.
const MAX_LOOKUP_KEYS = 1500;

// A guest's learned words carried into a new account: more than every word of
// every free part, far less than a dictionary.
const MAX_GUEST_WORDS = 500;

/**
 * What a guest heard, and the XP they gathered, carried into the account. Only
 * parts a guest can open in full count. The XP is the browser's claim, so it is
 * capped by what those parts can pay, and taken once per account.
 */
async function migrateGuestExperience(userId: string, guest: GuestExperience, economy: Economy) {
  const catalog = await getCatalog();
  const shapes: { key: PartKey; part: GuestExperience["parts"][number]; count: number; totalParts: number; clips: number[] }[] = [];
  let cap = 0;
  for (const part of guest.parts) {
    const { difficulty, storyId, partNumber } = part;
    const meta = await getStoryMeta(difficulty, storyId);
    if (!meta || partNumber > meta.totalParts) continue;
    const access = accessFor(null, difficulty, storyId, { authenticated: false, catalog });
    if (!isPartVisible(access, partNumber) || isPreviewPart(access, partNumber)) continue;
    const key = { difficulty, storyId, partNumber };
    const { markers, sosClips: clips } = await partShape(key);
    const count = Math.max(1, markers.length);
    const quizzes = { audio: false, vocab: true, comic: true };
    cap += 2 * partMaths(economy, { difficulty, short: 0, long: count, quizzes }).mostXp;
    cap += 2 * clips.length * scaled(economy, economy.sos.xp, difficulty);
    shapes.push({ key, part, count, totalParts: meta.totalParts, clips });
  }

  await db().transaction(async (tx) => {
    const xp = await experience.lockXp(userId, tx);
    if (xp === null) return;
    const pot = emptyPot();
    for (const { key, part, count, clips } of shapes) {
      const mine = await experience.findListening(userId, key, tx);
      const within = (list: number[]) => list.filter((i) => i < count);
      await experience.saveListening(
        userId,
        key,
        {
          fullListens: Math.max(mine?.fullListens ?? 0, part.fullListens),
          heard: [...new Set([...(mine?.heard ?? []), ...within(part.heard)])],
          listenXp: mine?.listenXp ?? 0,
          best: Array.from({ length: count }, (_, i) => Math.max(mine?.best[i] ?? 0, part.best[i] ?? 0)),
          recorded: mine?.recorded ?? [],
          fullRecordings: mine?.fullRecordings ?? 0,
        },
        tx,
      );
      await payListens(pot, economy, { userId, key, fullListens: part.fullListens }, tx);
      const sosHeard = [...new Set([...(mine?.sosHeard ?? []), ...part.sosHeard.filter((i) => clips.includes(i))])];
      if (sosHeard.length > 0) {
        await experience.saveSosHeard(userId, key, sosHeard, tx);
        await paySosMilk(pot, economy, { userId, key, clips, heard: sosHeard }, tx);
      }
    }
    // A short free story may have been finished whole before signing up; its
    // quizzes were folded in above. Paid once per story, like any other reward.
    for (const { key, totalParts } of shapes) {
      await paySet(pot, economy, { userId, difficulty: key.difficulty, storyId: key.storyId, totalParts }, tx);
    }
    const once = { difficulty: "easy" as const, storyId: "", partNumber: 0 };
    if (shapes.length > 0 && (await experience.claim(userId, "guest", once, tx))) {
      let left = cap;
      for (const source of XP_SOURCES) {
        const take = Math.min(left, guest.xp[source]);
        left -= take;
        if (take > 0) pot.xp[source] = (pot.xp[source] ?? 0) + take;
      }
    }
    await settle(userId, xp, pot, economy, tx);
  });
}

/** The places among `places` that `user` (null for a guest) may open. */
async function placesOpenTo(places: VocabPlace[], user: UserDoc | null | undefined) {
  const catalog = await getCatalog();
  const accessByStory = new Map<string, Access>();
  return places.filter((place) => {
    const id = `${place.difficulty}/${place.storyId}`;
    if (!accessByStory.has(id)) {
      accessByStory.set(
        id,
        accessFor(user?.entitlements, place.difficulty, place.storyId, {
          authenticated: Boolean(user),
          catalog,
          paywallEnabled: config.payments.paywallEnabled,
          signupWallEnabled: config.payments.signupWallEnabled,
        }),
      );
    }
    return isPartVisible(accessByStory.get(id)!, place.partNumber);
  });
}

/**
 * The catalogue keys among `keys` that appear in at least one part `user` may
 * open. A word is only worth a glass of milk (or a place in the learned set) if the
 * student could have met it; otherwise a script could claim the vocabulary of
 * every locked part. Legacy built-in keys predate per-part storage and have no
 * place to check, so they pass as before.
 */
async function keysOpenTo(keys: string[], user: UserDoc | null | undefined) {
  const fromStories = keys.filter((key) => !LEGACY_VOCAB_KEYS.has(key));
  if (fromStories.length === 0) return keys;
  const open = new Set(
    (await placesOpenTo(await storiesRepo.vocabPlaces(fromStories), user)).map((place) => place.key),
  );
  return keys.filter((key) => LEGACY_VOCAB_KEYS.has(key) || open.has(key));
}

export async function lookupVocab(req: Request, res: Response) {
  try {
    const { keys } = req.body ?? {};
    if (!Array.isArray(keys) || keys.length > MAX_LOOKUP_KEYS) {
      return res.status(400).json({ message: `keys must be an array of at most ${MAX_LOOKUP_KEYS} strings` });
    }
    const places = await storiesRepo.vocabPlaces(normalizeVocabKeys(keys));
    const visible = await placesOpenTo(places, req.user ?? null);

    res.json({ places: visible } satisfies VocabLookupResponse);
  } catch (error) {
    console.error("Vocab lookup error:", error);
    res.status(500).json({ message: "Server error" });
  }
}

// ── POST /progress/vocab-complete ───────────────────────────────────────────
// Called when a VocabQuiz round finishes; merges the newly-correct word keys
// into the student's permanent learned-words set (no duplicates, no loss on
// retries) and recomputes the "Words Learned" achievement tier.

// A vocab round is a handful of words; the largest legitimate deck in the app
// is well under this. The cap exists so one request cannot carry a dictionary.
const MAX_WORDS_PER_SUBMISSION = 60;
// Longest real key is a short phrase ("a lot of friends"). Anything past this
// is not a vocabulary key.
const MAX_WORD_LENGTH = 80;

export async function completeVocabQuiz(req: AuthedRequest, res: Response) {
  try {
    const { words } = req.body;
    const userId = req.user._id;
    // Which part's word quiz this was and how it went; absent for a round of
    // bookmarked words, which teaches words but is not a part's quiz.
    const round = VocabRound.nullish().safeParse(req.body.round).data ?? null;

    if (
      !Array.isArray(words) ||
      words.length === 0 ||
      words.length > MAX_WORDS_PER_SUBMISSION ||
      !words.every((w) => typeof w === "string" && w.length <= MAX_WORD_LENGTH)
    ) {
      return res.status(400).json({
        message: `words must be a non-empty array of at most ${MAX_WORDS_PER_SUBMISSION} strings`,
      });
    }

    // Normalise to the shape the player reports and the catalogue stores:
    // lowercased, trimmed, no duplicates. De-duplicating here also means a body
    // repeating one word 60 times can't be counted 60 times.
    const submitted = [...new Set(words.map((w) => w.toLowerCase().trim()).filter(Boolean))];
    if (submitted.length === 0) {
      return res.status(400).json({ message: "words must contain a real value" });
    }

    // THE check this endpoint was missing. Without it every string in the body
    // paid a glass of milk and counted toward the wordsLearned achievement, so a
    // few thousand invented words bought a maxed achievement and a full wallet
    // in one request. Unknown words are dropped rather than 400'd: a rejection
    // would turn this into an oracle for probing the catalogue, and a student
    // must not lose a whole round because one key drifted.
    const partitioned = await partitionVocabKeys(submitted);
    const { unknown } = partitioned;
    // Real words, but only from parts this student may open.
    const known = await keysOpenTo(partitioned.known, req.user);

    if (unknown.length > 0) {
      // Loud on purpose. In normal use this should never fire, so if it starts
      // appearing it means either abuse or — more likely — that
      // config/vocabKeys.js is stale after a Vocabulary.ts edit and real
      // students are silently not being credited. Regenerate it:
      // `node scripts/generate-vocab-keys.mjs`.
      console.warn(
        `[vocab] user=${userId} ignored ${unknown.length} unknown key(s):`,
        unknown.slice(0, 10)
      );
    }

    if (known.length === 0) {
      const [learnedWords, wallet] = await Promise.all([
        progressRepo.learnedWords(userId),
        walletRepo.get(userId),
      ]);
      return res.json({ learnedWords, wallet, bonus: null, reward: null } satisfies VocabCompleteResponse);
    }

    // Words are learned either way; the quiz pays only when the round was a
    // part's whole board (helpers/experience.ts payQuiz: once per part).
    const quiz = round && (await vocabRoundCounts(req, round, submitted)) ? round : null;
    const economy = await getEconomy();
    const { wallet, reward } = await db().transaction(async (tx) => {
      const xp = (await experience.lockXp(userId, tx)) ?? 0;
      await progressRepo.addLearnedWords(userId, known, tx);
      if (!quiz) return { wallet: await walletRepo.get(userId, tx), reward: null };
      const { correct, total, ...key } = quiz;
      const pot = emptyPot();
      const passed = correct >= Math.ceil(total * 0.7);
      await payQuiz(pot, economy, { userId, key, quiz: "vocab", passed, perfect: correct === total }, tx);
      const paid: Reward = await settle(userId, xp, pot, economy, tx);
      return { wallet: paid.wallet ?? (await walletRepo.get(userId, tx)), reward: paid };
    });

    const learnedWords = await progressRepo.learnedWords(userId);
    await updateAchievements(userId, { wordsLearned: learnedWords.length });

    res.json({ learnedWords, wallet, bonus: null, reward } satisfies VocabCompleteResponse);
  } catch (error) {
    console.error("Complete vocab quiz error:", error);
    res.status(500).json({ message: "Server error" });
  }
}

/**
 * Whether a finished word quiz may pay: the part is open to this learner, and
 * every word of the board was answered in the end. The first-try score is the
 * browser's claim, so the board is held to the part's own vocabulary: at least
 * half of it must have been on the board, or a one-word "quiz" would pay.
 */
async function vocabRoundCounts(req: AuthedRequest, round: VocabRound, submitted: string[]): Promise<boolean> {
  const { difficulty, storyId, partNumber, correct, total } = round;
  if (correct > total || submitted.length !== total) return false;
  if (!(await getStoryMeta(difficulty, storyId))) return false;
  if (await refuseIfLocked(req, difficulty, storyId, partNumber)) return false;
  const ofPart = new Set((await storiesRepo.partVocabWords(difficulty, storyId, partNumber)).map((w) => w.key.toLowerCase().trim()));
  // A built-in story keeps its words in the frontend: nothing to compare with.
  if (ofPart.size === 0) return true;
  return submitted.filter((w) => ofPart.has(w)).length >= Math.ceil(ofPart.size / 2);
}

// ── POST /progress/phrase-repeat ────────────────────────────────────────────
// Used to pay milk for a repeated sentence. Sentences pay XP now
// (POST /progress/listening), so this pays nothing; it still answers, for a
// page or an app version that was open before the change.

export async function recordPhraseRepeat(req: AuthedRequest, res: Response) {
  try {
    if (!PhraseRepeatBody.safeParse(req.body).success) {
      return res.status(400).json({ message: "repeatCount must be 1, 2, or 3" });
    }
    const wallet = await walletRepo.get(req.user._id);
    if (!wallet) return res.status(404).json({ message: "User not found" });
    res.json({ wallet, milkAwarded: 0, bonus: null } satisfies PhraseRepeatResponse);
  } catch (error) {
    console.error("Record phrase repeat error:", error);
    res.status(500).json({ message: "Server error" });
  }
}

// ── GET /progress/wallet ─────────────────────────────────────────────────────

export async function getWallet(req: AuthedRequest, res: Response) {
  try {
    const wallet = await walletRepo.get(req.user._id);
    if (!wallet) return res.status(404).json({ message: "User not found" });
    // the next milk and cream to go stale: { amount, expiresAt } or null each
    const stale = await walletRepo.nextStale(req.user._id);
    res.json({ wallet, staleSoon: { milk: stale.bitAward, cream: stale.cream } } satisfies WalletResponse);
  } catch (error) {
    console.error("Get wallet error:", error);
    res.status(500).json({ message: "Server error" });
  }
}

// GET /progress/room
export async function getRoom(req: AuthedRequest, res: Response) {
  try {
    const user = await userDocs.loadUser(req.user._id);
    if (!user) return res.status(404).json({ message: "User not found" });
    res.json({ room: user.room, bitAward: user.wallet.bitAward });
  } catch (error) {
    console.error("Get room error:", error);
    res.status(500).json({ message: "Server error" });
  }
}

// GET /progress/room/:userId — read-only snapshot of another player's room
// for the multiplayer "visit" view. No bitAward/ownedItemIds exposure since
// only placedItems/character.equipped is needed to render RoomScene, plus
// identity for the header (portrait is derived client-side from `character`).
export async function getPlayerRoom(req: AuthedRequest, res: Response) {
  try {
    const user = await userDocs.loadUser(req.params.userId);
    if (!user) return res.status(404).json({ message: "User not found" });
    res.json({
      username: user.username,
      nickname: user.nickname ?? user.username,
      room: user.room,
      character: user.character,
      penguin: publicLook(await penguin.find(user._id)),
    });
  } catch (error) {
    console.error("Get player room error:", error);
    res.status(500).json({ message: "Server error" });
  }
}

// POST /progress/room/purchase  { itemId }
export async function purchaseItem(req: AuthedRequest, res: Response) {
  try {
    const userId = req.user._id;
    const { itemId } = req.body;

    const item = getShopItem(itemId);
    if (!item) return res.status(400).json({ message: "Unknown item" });

    const { status, body } = await withLockedUser(userId, async (user: UserDoc, tx: Tx) => {
      if (user.room.ownedItemIds.includes(itemId)) {
        return { status: 400, body: { message: "Item already owned" } };
      }

      const wallet = await spendCurrency(userId, item.priceBitAward, tx);
      if (!wallet) {
        return { status: 400, body: { message: "Insufficient BitAward balance" } };
      }

      user.room = {
        ...user.room,
        ownedItemIds: [...user.room.ownedItemIds, itemId],
        placedItems: { ...user.room.placedItems, [item.slot]: itemId },
      };
      await user.save(tx);

      return { status: 200, body: { room: user.room, bitAward: wallet.bitAward } };
    });

    res.status(status).json(body);
  } catch (error) {
    console.error("Purchase item error:", error);
    res.status(500).json({ message: "Server error" });
  }
}

// POST /progress/room/equip  { itemId }
// Re-selects an already-owned item into its slot — no currency involved,
// unlike purchaseItem. This is how a player switches back to something they
// bought earlier instead of whatever is currently placed.
export async function equipItem(req: AuthedRequest, res: Response) {
  try {
    const userId = req.user._id;
    const { itemId } = req.body;

    const item = getShopItem(itemId);
    if (!item) return res.status(400).json({ message: "Unknown item" });

    const { status, body } = await withLockedUser(userId, async (user: UserDoc, tx: Tx) => {
      if (!user.room.ownedItemIds.includes(itemId)) {
        return { status: 400, body: { message: "Item not owned" } };
      }
      user.room = { ...user.room, placedItems: { ...user.room.placedItems, [item.slot]: itemId } };
      await user.save(tx);
      return { status: 200, body: { room: user.room } };
    });

    res.status(status).json(body);
  } catch (error) {
    console.error("Equip item error:", error);
    res.status(500).json({ message: "Server error" });
  }
}

// PATCH /progress/room/lights — flips the room's lights on/off. Free
// preference toggle, not a purchase, so no currency/ownership check. Under the
// row lock, two quick taps flip twice rather than both reading "on".
export async function toggleRoomLights(req: AuthedRequest, res: Response) {
  try {
    const { status, body } = await withLockedUser(req.user._id, async (user: UserDoc, tx: Tx) => {
      user.room = { ...user.room, lightsOn: !user.room.lightsOn };
      await user.save(tx);
      return { status: 200, body: { room: user.room } };
    });

    res.status(status).json(body);
  } catch (error) {
    console.error("Toggle room lights error:", error);
    res.status(500).json({ message: "Server error" });
  }
}

// PATCH /progress/room/placement — "arrange mode". Floor items send
// { slot, x, z, rotation }; wall items (fixed to their wall, only slide
// along it) send { slot, along, height }. Re-validates bounds/overlap
// server-side (see config/roomLayout.js) even though the client already
// checks the same rules live while dragging — defense in depth, not a
// trust boundary that matters much for cosmetic data, but cheap to keep.
export async function updateRoomPlacement(req: AuthedRequest, res: Response) {
  try {
    const userId = req.user._id;
    const { slot } = req.body;

    const isFloor = FLOOR_SLOTS.includes(slot);
    const isWall = WALL_SLOTS.includes(slot);
    if (!isFloor && !isWall) {
      return res.status(400).json({ message: "This item can't be repositioned." });
    }

    const { status, body } = await withLockedUser(userId, async (user: UserDoc, tx: Tx) => {
      if (!user.room.placedItems[slot]) {
        return { status: 400, body: { message: "Nothing is placed in this slot." } };
      }

      let placement;

      if (isFloor) {
        const { x, z, rotation } = req.body;
        if (typeof x !== "number" || typeof z !== "number") {
          return { status: 400, body: { message: "Invalid placement." } };
        }
        placement = clampFloorPlacement(slot, x, z, rotation);
        const occupied = FLOOR_SLOTS
          .filter((s) => s !== slot && user.room.placedItems[s])
          .map((s) => ({ slot: s, placement: user.room.placement[s] }));
        if (floorOverlaps(slot, placement, occupied)) {
          return { status: 409, body: { message: "That spot overlaps another item." } };
        }
      } else {
        const { along, height } = req.body;
        if (typeof along !== "number" || typeof height !== "number") {
          return { status: 400, body: { message: "Invalid placement." } };
        }
        placement = clampWallPlacement(slot, along, height);
        const wallGroup = BACK_WALL_SLOTS.includes(slot) ? BACK_WALL_SLOTS : SIDE_WALL_SLOTS;
        const occupied = wallGroup
          .filter((s) => s !== slot && user.room.placedItems[s])
          .map((s) => ({ slot: s, placement: user.room.placement[s] }));
        if (wallOverlaps(slot, placement, occupied)) {
          return { status: 409, body: { message: "That spot overlaps another item." } };
        }
      }

      user.room = { ...user.room, placement: { ...user.room.placement, [slot]: placement } };
      await user.save(tx);
      return { status: 200, body: { room: user.room } };
    });

    res.status(status).json(body);
  } catch (error) {
    console.error("Update room placement error:", error);
    res.status(500).json({ message: "Server error" });
  }
}

// ── Character customization — sibling to the room shop above, same pattern,
// separate catalog (see config/characterCatalog.js, user.character). ──

// GET /progress/character
export async function getCharacter(req: AuthedRequest, res: Response) {
  try {
    const user = await userDocs.loadUser(req.user._id);
    if (!user) return res.status(404).json({ message: "User not found" });
    res.json({ character: user.character, bitAward: user.wallet.bitAward });
  } catch (error) {
    console.error("Get character error:", error);
    res.status(500).json({ message: "Server error" });
  }
}

// POST /progress/character/purchase  { itemId }
export async function purchaseCharacterItem(req: AuthedRequest, res: Response) {
  try {
    const userId = req.user._id;
    const { itemId } = req.body;

    const item = getCharacterItem(itemId);
    if (!item) return res.status(400).json({ message: "Unknown item" });

    const { status, body } = await withLockedUser(userId, async (user: UserDoc, tx: Tx) => {
      if (user.character.ownedItemIds.includes(itemId)) {
        return { status: 400, body: { message: "Item already owned" } };
      }

      const wallet = await spendCurrency(userId, item.priceBitAward, tx);
      if (!wallet) {
        return { status: 400, body: { message: "Insufficient BitAward balance" } };
      }

      user.character = {
        ...user.character,
        ownedItemIds: [...user.character.ownedItemIds, itemId],
        equipped: { ...user.character.equipped, [item.slot]: itemId },
      };
      await user.save(tx);

      return { status: 200, body: { character: user.character, bitAward: wallet.bitAward } };
    });

    res.status(status).json(body);
  } catch (error) {
    console.error("Purchase character item error:", error);
    res.status(500).json({ message: "Server error" });
  }
}

// POST /progress/character/equip  { itemId }
export async function equipCharacterItem(req: AuthedRequest, res: Response) {
  try {
    const userId = req.user._id;
    const { itemId } = req.body;

    const item = getCharacterItem(itemId);
    if (!item) return res.status(400).json({ message: "Unknown item" });

    const { status, body } = await withLockedUser(userId, async (user: UserDoc, tx: Tx) => {
      if (!user.character.ownedItemIds.includes(itemId)) {
        return { status: 400, body: { message: "Item not owned" } };
      }
      user.character = {
        ...user.character,
        equipped: { ...user.character.equipped, [item.slot]: itemId },
      };
      await user.save(tx);
      return { status: 200, body: { character: user.character } };
    });

    res.status(status).json(body);
  } catch (error) {
    console.error("Equip character item error:", error);
    res.status(500).json({ message: "Server error" });
  }
}

// PUT /progress/character/look  { look }
// The character from the dashboard's creator, saved whole. Free: it is who the
// player is, not a thing they bought (config/characterLook.js).
export async function setCharacterLook(req: AuthedRequest, res: Response) {
  try {
    const look = sanitizeLook(req.body?.look);
    if (!look) return res.status(400).json({ message: "That is not a character we can draw" });

    await usersRepo.update(req.user._id, { characterLook: look });
    const user = await userDocs.loadUser(req.user._id);
    if (!user) return res.status(404).json({ message: "User not found" });

    res.json({ character: user.character });
  } catch (error) {
    console.error("Set character look error:", error);
    res.status(500).json({ message: "Server error" });
  }
}

// PATCH /progress/character/skin-tone  { skinTone }
// Free personalization (identity, not a purchasable cosmetic) — no currency involved.
export async function setSkinTone(req: AuthedRequest, res: Response) {
  try {
    const { skinTone } = req.body;

    if (typeof skinTone !== "string" || !/^#[0-9a-fA-F]{6}$/.test(skinTone)) {
      return res.status(400).json({ message: "skinTone must be a hex color string" });
    }

    await usersRepo.update(req.user._id, { characterSkinTone: skinTone });
    const user = await userDocs.loadUser(req.user._id);
    if (!user) return res.status(404).json({ message: "User not found" });

    res.json({ character: user.character });
  } catch (error) {
    console.error("Set skin tone error:", error);
    res.status(500).json({ message: "Server error" });
  }
}

// GET /progress/overview
export async function getOverview(req: AuthedRequest, res: Response) {
  try {
    const userId = req.user._id;

    // One read for every difficulty, rather than one per difficulty.
    const allStoryDocs = await progressRepo.allStoryProgressFor(userId);

    const overview = {} as OverviewResponse;

    for (const difficulty of difficulties) {
      const stories = await getAllStoryMeta(difficulty);

      const storyDocMap = Object.fromEntries(
        allStoryDocs
          .filter((doc) => doc.difficulty === difficulty)
          .map((doc) => [doc.storyId, doc])
      );

      let totalCompleted = 0;
      let totalParts = 0;

      const storyOverviews = stories.map((meta) => {
        const doc = storyDocMap[meta.storyId];
        const completedParts = doc ? doc.completedParts : [];
        const currentPart = doc ? doc.currentPart : 1;

        totalCompleted += completedParts.length;
        totalParts += meta.totalParts;

        return {
          storyId: meta.storyId,
          storyName: meta.storyName,
          title: meta.title,
          characterIcon: meta.characterIcon,
          totalParts: meta.totalParts,
          completedParts,
          currentPart,
        };
      });

      overview[difficulty] = {
        completed: totalCompleted,
        total: totalParts,
        stories: storyOverviews,
      };
    }

    res.json(overview satisfies OverviewResponse);
  } catch (error) {
    console.error("Get overview error:", error);
    res.status(500).json({ message: "Server error" });
  }
}
