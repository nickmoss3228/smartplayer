// controllers/experience.controller.ts
//
// Experience (XP): the endpoints that pay for listening, words, recording and
// the comic quiz, and those that read it back. The audio and vocabulary quizzes
// pay inside their own handlers (progress.controller.ts). The rules are in
// helpers/experience.ts.
//
// The browser reports what was played; the server decides what it pays: which
// sentences a part has and how long they are, the listen it belongs to, and
// what was already paid.

import type { Request, Response } from "express";

import type { AuthedRequest } from "../types/express.js";
import {
  ComicQuizBody,
  EconomySchema,
  ListeningBody,
  RecordingHeardBody,
  SosHeardBody,
  WordsHeardBody,
  type AdminEconomyResponse,
  type EconomyPart,
  type EconomyPartsResponse,
  type EconomyResponse,
  type ExperienceResponse,
  type ListeningResult,
  type PartListeningResponse,
  type RewardResponse,
  type SosHeardResult,
} from "../api/economy.js";
import { DEFAULT_ECONOMY, levelInfo, sentenceSeconds } from "../api/economyMath.js";
import { isUnlockable } from "../config/unlocks.js";
import { db, experience, stories as storiesRepo, users as usersRepo } from "../db/index.js";
import type { Difficulty, Tx } from "../db/index.js";
import type { PartKey } from "../db/repos/experience.repo.js";
import { getEconomy, invalidateEconomy } from "../helpers/economyStore.js";
import {
  applySentences,
  describeListening,
  emptyPot,
  freshListening,
  partShape,
  payListens,
  payQuiz,
  payRecording,
  paySet,
  paySos,
  sentencesPot,
  settle,
  wordsPot,
} from "../helpers/experience.js";
import { getStoryMeta } from "../helpers/storyLookup.js";
import { refuseIfLocked } from "./progress.controller.js";

const DIFFICULTIES: readonly string[] = ["easy", "medium", "hard"];
const PASS_SHARE = 0.7;

type Answer = { status: number; body: unknown };
const NO_USER: Answer = { status: 404, body: { message: "User not found" } };

/** Refuses a part that does not exist or is not open to this learner; null when all is well. */
async function partProblem(req: Request, key: PartKey): Promise<Answer | null> {
  const meta = await getStoryMeta(key.difficulty, key.storyId);
  if (!meta || key.partNumber > meta.totalParts) return { status: 400, body: { message: "Unknown part" } };
  return refuseIfLocked(req, key.difficulty, key.storyId, key.partNumber);
}

/** Runs `fn` in a transaction holding the learner's row, which has their XP. */
function withXp(userId: string, fn: (xp: number, tx: Tx) => Promise<Answer>): Promise<Answer> {
  return db().transaction(async (tx) => {
    const xp = await experience.lockXp(userId, tx);
    return xp === null ? NO_USER : fn(xp, tx);
  });
}

/** Sends what `run` answers; anything thrown is a 500. */
async function reply(res: Response, name: string, run: () => Promise<Answer>) {
  try {
    const { status, body } = await run();
    res.status(status).json(body);
  } catch (error) {
    console.error(`${name} error:`, error);
    res.status(500).json({ message: "Server error" });
  }
}

const badBody: Answer = { status: 400, body: { message: "Invalid request body" } };

// GET /economy
export async function getPublicEconomy(_req: Request, res: Response) {
  const economy = await getEconomy();
  res.set("Cache-Control", "public, max-age=60");
  res.json({ economy } satisfies EconomyResponse);
}

// GET /progress/experience
export const getExperience = (req: AuthedRequest, res: Response) =>
  reply(res, "getExperience", async () => {
    const [user, sources, economy] = await Promise.all([
      usersRepo.findById(req.user._id),
      experience.xpBySource(req.user._id),
      getEconomy(),
    ]);
    if (!user) return NO_USER;
    const body: ExperienceResponse = {
      xp: user.xp,
      level: levelInfo(economy, user.xp).level,
      sources,
      showLevelsNote: !user.levelsNoteSeen,
    };
    return { status: 200, body };
  });

// POST /progress/experience/note-seen
export const markLevelsNoteSeen = (req: AuthedRequest, res: Response) =>
  reply(res, "markLevelsNoteSeen", async () => {
    await usersRepo.update(req.user._id, { levelsNoteSeen: true });
    return { status: 200, body: { ok: true } };
  });

// GET /progress/listening/:difficulty/:storyId/:partNumber
export const getPartListening = (req: AuthedRequest, res: Response) =>
  reply(res, "getPartListening", async () => {
    const { difficulty, storyId } = req.params as { difficulty: string; storyId: string };
    const partNumber = Number(req.params.partNumber);
    if (!DIFFICULTIES.includes(difficulty) || !Number.isInteger(partNumber) || partNumber < 1) return badBody;
    const key: PartKey = { difficulty: difficulty as Difficulty, storyId, partNumber };
    const { markers } = await partShape(key);
    const listening = await describeListening(req.user._id, key, Math.max(1, markers.length));
    return { status: 200, body: { listening } satisfies PartListeningResponse };
  });

// POST /progress/listening  { difficulty, storyId, partNumber, duration?, sentences }
export const recordListening = (req: AuthedRequest, res: Response) =>
  reply(res, "recordListening", async () => {
    const parsed = ListeningBody.safeParse(req.body);
    if (!parsed.success) return badBody;
    const { duration, sentences, ...key } = parsed.data;
    const userId = req.user._id;
    const problem = await partProblem(req, key);
    if (problem) return problem;

    const [economy, shape, meta] = await Promise.all([
      getEconomy(),
      partShape(key),
      getStoryMeta(key.difficulty, key.storyId),
    ]);
    const seconds = sentenceSeconds(shape.markers, duration);

    return withXp(userId, async (xp, tx) => {
      const before = (await experience.findListening(userId, key, tx)) ?? freshListening();
      const outcome = applySentences(economy, key.difficulty, seconds, before, sentences);
      await experience.saveListening(userId, key, outcome.state, tx);

      const pot = sentencesPot(outcome);
      const last = outcome.finished.at(-1) ?? null;
      let setComplete = false;
      if (last) {
        await payListens(pot, economy, { userId, key, fullListens: last.listen }, tx);
        setComplete = await paySet(
          pot,
          economy,
          { userId, difficulty: key.difficulty, storyId: key.storyId, totalParts: meta!.totalParts },
          tx,
        );
      }
      const reward = await settle(userId, xp, pot, economy, tx);
      const listening = await describeListening(userId, key, seconds.length, tx);
      return {
        status: 200,
        body: {
          reward,
          sentences: outcome.perSentence,
          listening,
          finished: last && { listen: last.listen, xp: last.xp, setComplete },
        } satisfies ListeningResult,
      };
    });
  });

// POST /progress/listening/words  { count }
export const recordWordsHeard = (req: AuthedRequest, res: Response) =>
  reply(res, "recordWordsHeard", async () => {
    const parsed = WordsHeardBody.safeParse(req.body);
    if (!parsed.success) return badBody;
    const economy = await getEconomy();
    return withXp(req.user._id, async (xp, tx) => {
      const reward = await settle(req.user._id, xp, wordsPot(economy, parsed.data.count), economy, tx);
      return { status: 200, body: { reward } satisfies RewardResponse };
    });
  });

// POST /progress/listening/replay  { difficulty, storyId, partNumber }
// The student played «Диктор и я» to its end. With every sentence recorded,
// that finishes the recording: its milk is paid once per part.
export const recordRecordingHeard = (req: AuthedRequest, res: Response) =>
  reply(res, "recordRecordingHeard", async () => {
    const parsed = RecordingHeardBody.safeParse(req.body);
    if (!parsed.success) return badBody;
    const key = parsed.data;
    const userId = req.user._id;
    const problem = await partProblem(req, key);
    if (problem) return problem;
    const [economy, shape] = await Promise.all([getEconomy(), partShape(key)]);
    const count = Math.max(1, shape.markers.length);
    return withXp(userId, async (xp, tx) => {
      const pot = emptyPot();
      const state = await experience.findListening(userId, key, tx);
      if (state && state.recorded.filter((i) => i < count).length === count) {
        await payRecording(pot, economy, userId, key, tx);
        await experience.saveListening(
          userId,
          key,
          {
            fullListens: state.fullListens,
            heard: state.heard,
            listenXp: state.listenXp,
            best: state.best,
            recorded: [],
            fullRecordings: state.fullRecordings + 1,
          },
          tx,
        );
      }
      const reward = await settle(userId, xp, pot, economy, tx);
      return { status: 200, body: { reward } satisfies RewardResponse };
    });
  });

// POST /progress/listening/sos  { difficulty, storyId, partNumber, index }
// The SOS clip of one sentence was played to its end.
export const recordSosHeard = (req: AuthedRequest, res: Response) =>
  reply(res, "recordSosHeard", async () => {
    const parsed = SosHeardBody.safeParse(req.body);
    if (!parsed.success) return badBody;
    const { index, ...key } = parsed.data;
    const userId = req.user._id;
    const problem = await partProblem(req, key);
    if (problem) return problem;
    const [economy, { sosClips }] = await Promise.all([getEconomy(), partShape(key)]);
    if (!sosClips.includes(index)) return { status: 400, body: { message: "This sentence has no SOS clip" } };
    return withXp(userId, async (xp, tx) => {
      const pot = emptyPot();
      const before = (await experience.findListening(userId, key, tx))?.sosHeard ?? [];
      const sosHeard = await paySos(pot, economy, { userId, key, clips: sosClips, before, index }, tx);
      await experience.saveSosHeard(userId, key, sosHeard, tx);
      const reward = await settle(userId, xp, pot, economy, tx);
      const sosPaid = (await experience.paidFor(userId, key, tx)).has("sos");
      return { status: 200, body: { reward, sosHeard, sosPaid } satisfies SosHeardResult };
    });
  });

// POST /progress/comic-quiz  { difficulty, storyId, partNumber, correct, total }
// The score is the browser's claim (the page holds the answers), so what it can
// earn is bounded instead: a real comic quiz, of an open part, once.
export const completeComicQuiz = (req: AuthedRequest, res: Response) =>
  reply(res, "completeComicQuiz", async () => {
    const parsed = ComicQuizBody.safeParse(req.body);
    if (!parsed.success || parsed.data.correct > parsed.data.total) return badBody;
    const { correct, total, ...key } = parsed.data;
    const userId = req.user._id;
    const problem = await partProblem(req, key);
    if (problem) return problem;
    const [economy, shape] = await Promise.all([getEconomy(), partShape(key)]);
    if (!shape.hasComicQuiz) return { status: 400, body: { message: "This part has no comic quiz" } };
    return withXp(userId, async (xp, tx) => {
      const pot = emptyPot();
      const passed = correct >= Math.ceil(total * PASS_SHARE);
      await payQuiz(pot, economy, { userId, key, quiz: "comic", passed, perfect: correct === total }, tx);
      const reward = await settle(userId, xp, pot, economy, tx);
      return { status: 200, body: { reward } satisfies RewardResponse };
    });
  });

// ── admin ───────────────────────────────────────────────────────────────────

async function adminEconomy(): Promise<AdminEconomyResponse> {
  const row = await experience.loadEconomy();
  const saved = row ? EconomySchema.safeParse(row.economy) : null;
  return {
    economy: saved?.success ? saved.data : DEFAULT_ECONOMY,
    defaults: DEFAULT_ECONOMY,
    updatedAt: row?.updatedAt.toISOString() ?? null,
    updatedBy: row?.updatedBy ?? null,
  };
}

// GET /admin/economy
export const getAdminEconomy = (_req: Request, res: Response) =>
  reply(res, "getAdminEconomy", async () => ({ status: 200, body: await adminEconomy() }));

// PUT /admin/economy  { economy }
export const saveAdminEconomy = (req: Request, res: Response) =>
  reply(res, "saveAdminEconomy", async () => {
    const parsed = EconomySchema.safeParse(req.body?.economy);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      return { status: 400, body: { error: `${issue?.path.join(".")}: ${issue?.message}` } };
    }
    const seen = new Set<string>();
    for (const id of parsed.data.levels.flatMap((l) => l.unlocks)) {
      if (!isUnlockable(id)) return { status: 400, body: { error: `Unknown unlock: ${id}` } };
      if (seen.has(id)) return { status: 400, body: { error: `${id} opens on two levels` } };
      seen.add(id);
    }
    await experience.saveEconomy(parsed.data, req.admin?.name ?? null);
    invalidateEconomy();
    return { status: 200, body: await adminEconomy() };
  });

// GET /admin/economy/parts: every published part, for the page's maths
export const getEconomyParts = (_req: Request, res: Response) =>
  reply(res, "getEconomyParts", async () => {
    const heads = (await storiesRepo.list({ publishedOnly: true })).filter((s) => s.contentSource === "db");
    const parts: EconomyPart[] = [];
    for (const head of heads) {
      const story = await storiesRepo.loadAggregate(head.id);
      for (const part of story?.parts ?? []) {
        const times = part.timeMarkers.map((m) => m.time);
        parts.push({
          difficulty: head.difficulty as Difficulty,
          storyId: head.storyId,
          title: head.titleRu || head.storyName,
          partNumber: part.partNumber,
          sentenceSeconds: times.slice(1).map((t, i) => t - times[i]!),
          markerCount: times.length,
          quizzes: {
            audio: part.quiz.length > 0,
            vocab: part.vocabulary.length + part.phrasalVerbs.length > 0,
            comic: (part.panelQuiz?.clips.length ?? 0) > 0,
          },
        });
      }
    }
    return { status: 200, body: { parts } satisfies EconomyPartsResponse };
  });
