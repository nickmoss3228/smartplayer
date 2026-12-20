// controllers/vocabReview.controller.ts
//
// Spaced repetition of the копилка: learned words come back after 1, 3 and 7
// days (rules in helpers/vocabReview.js). The client plays each due word and
// asks for its meaning or spelling; it reports right/wrong here.
//
// The answer is the client's claim (it holds the word list already), so the
// server bounds what a claim can earn instead of grading it: only words that
// are actually due count, each at the stage it was due at, once (recordReview
// is a conditional UPDATE), and the payout is per stage. A script can at most
// collect, on schedule, what an honest learner would; it cannot speed up time.

import type { Response } from "express";
import type { AuthedRequest } from "../types/express.js";
import { db, progress as progressRepo, wallet as walletRepo } from "../db/index.js";
import { awardCurrency } from "../helpers/awardCurrency.js";
import {
  MASTERED_STAGE,
  REVIEW_SESSION_SIZE,
  creamForMastered,
  reviewOutcome,
} from "../helpers/vocabReview.js";
import type { VocabReviewResult, VocabReviewSession, VocabStagesResponse } from "../api/vocab.js";

// GET /progress/vocab-review → { words: [{ word, stage }], due, mastered, nextDueAt }
export async function getVocabReview(req: AuthedRequest, res: Response) {
  try {
    const userId = req.user._id;
    const now = new Date();
    const [words, summary] = await Promise.all([
      progressRepo.dueReviewWords(userId, now, REVIEW_SESSION_SIZE),
      progressRepo.reviewSummary(userId, now),
    ]);
    res.json({
      words,
      due: summary.due,
      mastered: summary.mastered,
      nextDueAt: summary.nextDueAt ? summary.nextDueAt.toISOString() : null,
    } satisfies VocabReviewSession);
  } catch (error) {
    console.error("Get vocab review error:", error);
    res.status(500).json({ message: "Server error" });
  }
}

// GET /progress/vocab-stages → { words: [{ word, stage, learnedAt, nextReviewAt, due }] }, newest first
export async function getVocabStages(req: AuthedRequest, res: Response) {
  try {
    const now = Date.now();
    const rows = await progressRepo.allWordStages(req.user._id);
    res.json({
      words: rows.map((r) => ({
        word: r.word,
        stage: r.stage,
        learnedAt: r.learnedAt.toISOString(),
        nextReviewAt: r.nextReviewAt ? r.nextReviewAt.toISOString() : null,
        due: r.nextReviewAt !== null && r.nextReviewAt.getTime() <= now,
      })),
    } satisfies VocabStagesResponse);
  } catch (error) {
    console.error("Get vocab stages error:", error);
    res.status(500).json({ message: "Server error" });
  }
}

const MAX_RESULTS = REVIEW_SESSION_SIZE * 2;

// POST /progress/vocab-review  { results: [{ word, correct }] }
//   → { reviewed, mastered, milk, cream, wallet, due, nextDueAt }
export async function submitVocabReview(req: AuthedRequest, res: Response) {
  try {
    const userId = req.user._id;
    const { results } = req.body ?? {};
    if (
      !Array.isArray(results) ||
      results.length === 0 ||
      results.length > MAX_RESULTS ||
      !results.every(
        (r) => r && typeof r.word === "string" && r.word.length <= 80 && typeof r.correct === "boolean",
      )
    ) {
      return res.status(400).json({ message: `results must be 1..${MAX_RESULTS} { word, correct } entries` });
    }

    // One answer per word: the first one counts.
    const seen = new Set();
    const answers: { word: string; correct: boolean }[] = [];
    for (const r of results) {
      const word = r.word.toLowerCase().trim();
      if (!word || seen.has(word)) continue;
      seen.add(word);
      answers.push({ word, correct: r.correct });
    }

    const now = new Date();
    const out = await db().transaction(async (tx) => {
      const due = await progressRepo.dueReviewWords(userId, now, 10_000, tx);
      const stageOf = new Map(due.map((d) => [d.word, d.stage]));
      const masteredBefore = (await progressRepo.reviewSummary(userId, now, tx)).mastered;

      let milk = 0;
      let reviewed = 0;
      let newlyMastered = 0;
      for (const { word, correct } of answers) {
        const stage = stageOf.get(word);
        if (stage === undefined || stage >= MASTERED_STAGE) continue; // not due: worth nothing
        const next = reviewOutcome(stage, correct, now);
        const ok = await progressRepo.recordReview(userId, word, stage, next, now, tx);
        if (!ok) continue;
        reviewed++;
        milk += next.milk;
        if (next.mastered) newlyMastered++;
      }

      const cream = creamForMastered(masteredBefore, masteredBefore + newlyMastered);
      const wallet =
        (await awardCurrency(userId, { bitAward: milk, cream }, tx)) ?? (await walletRepo.get(userId, tx));
      return { reviewed, mastered: newlyMastered, milk, cream, wallet };
    });

    const summary = await progressRepo.reviewSummary(userId, new Date());
    res.json({
      ...out,
      due: summary.due,
      nextDueAt: summary.nextDueAt ? summary.nextDueAt.toISOString() : null,
    } satisfies VocabReviewResult);
  } catch (error) {
    console.error("Submit vocab review error:", error);
    res.status(500).json({ message: "Server error" });
  }
}
