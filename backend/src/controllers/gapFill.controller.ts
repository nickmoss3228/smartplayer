// controllers/gapFill.controller.ts
//
// GET /progress/gap-fill/:difficulty/:storyId/:partNumber
//   → { items: [{ n, start, end, before, answer, after, meaning, options }] }
//
// The gap-fill shows the story's text, which the app keeps hidden until the
// part's quiz is passed (the PDF with the text opens at the same moment). So
// it is for signed-in learners who have completed the part; anyone else gets
// 403 and no text. A part with no aligned phrases (scripts/alignPhrases.py has
// not been run for it) answers with an empty list, and the client shows no card.

import type { AuthedRequest } from "../types/express.js";
import type { Response } from "express";
import type { Difficulty } from "../db/index.js";
import { progress as progressRepo, stories as storiesRepo } from "../db/index.js";
import { buildGapFill } from "../helpers/gapFill.js";
import type { GapFillResponse } from "../api/vocab.js";

const DIFFICULTIES = ["easy", "medium", "hard"];

export async function getGapFill(req: AuthedRequest, res: Response) {
  try {
    const { difficulty, storyId } = req.params as { difficulty: Difficulty; storyId: string };
    const partNumber = Number(req.params.partNumber);
    if (!DIFFICULTIES.includes(difficulty) || !Number.isInteger(partNumber) || partNumber < 1) {
      return res.status(400).json({ message: "Invalid part" });
    }

    const progress = await progressRepo.storyProgressFor(req.user._id, difficulty, storyId);
    if (!progress?.completedParts?.includes(partNumber)) {
      return res.status(403).json({ message: "Pass the part's quiz first" });
    }

    const [phrases, vocab] = await Promise.all([
      storiesRepo.partPhraseList(difficulty, storyId, partNumber),
      storiesRepo.partVocabWords(difficulty, storyId, partNumber),
    ]);
    // Seeded by the part, so the options keep their order between visits.
    const seed = [...`${difficulty}/${storyId}/${partNumber}`].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7);
    res.json({ items: buildGapFill(phrases, vocab, Math.abs(seed)) } satisfies GapFillResponse);
  } catch (error) {
    console.error("Gap-fill error:", error);
    res.status(500).json({ message: "Server error" });
  }
}
