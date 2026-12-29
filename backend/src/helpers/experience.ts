// helpers/experience.ts
//
// What a learner's actions pay. The amounts are the admin's
// (helpers/economyStore.ts), the arithmetic is api/economyMath.ts, and what has
// been heard and paid is in db/repos/experience.repo.ts. This file joins them.
//
// XP counts repetition: every finished sentence pays it. Milk is for finishing
// something: a listen, a quiz without a mistake, a recording, a whole story.
// Each milk reward is paid once per part, whatever is done again.

import type { MilkReason, PartListening, Reward } from "../api/economy.js";
import {
  applySentences,
  freshListening,
  levelInfo,
  scaled,
  sosXp,
  type Economy,
  type ListeningState,
  type QuizKind,
  type SentencesOutcome,
  type XpSource,
} from "../api/economyMath.js";
import { experience, progress as progressRepo, stories } from "../db/index.js";
import type { Difficulty, Tx } from "../db/index.js";
import type { PartKey, RewardKind } from "../db/repos/experience.repo.js";
import { awardCurrency } from "./awardCurrency.js";
import { moscowDay } from "./moscowDay.js";
import { getQuizAnswerKeyAsync } from "./storyLookup.js";

// Hearing sentences is worked out in api/economyMath.ts, because a guest's
// browser does the same sum before there is an account.
export { applySentences, freshListening };
export type { HeardSentence, ListeningState, SentencesOutcome } from "../api/economyMath.js";

// ── paying ──────────────────────────────────────────────────────────────────

/** What a transaction has earned so far; settle() pays it all at once. */
export interface Pot {
  xp: Partial<Record<XpSource, number>>;
  milk: { reason: MilkReason; amount: number }[];
}

export const emptyPot = (): Pot => ({ xp: {}, milk: [] });

const addXp = (pot: Pot, source: XpSource, n: number) => {
  pot.xp[source] = (pot.xp[source] ?? 0) + n;
};

/** Puts milk in the pot if this reward was never paid before. True if it was new. */
async function milkOnce(
  pot: Pot,
  e: Economy,
  o: { userId: string; kind: RewardKind; key: PartKey; reason: MilkReason; amount: number },
  tx: Tx,
): Promise<boolean> {
  if (!(await experience.claim(o.userId, o.kind, o.key, tx))) return false;
  const amount = scaled(e, o.amount, o.key.difficulty);
  if (amount > 0) pot.milk.push({ reason: o.reason, amount });
  return true;
}

/** The milk of finished listens: the first and the second pay, later ones do not. */
export async function payListens(
  pot: Pot,
  e: Economy,
  o: { userId: string; key: PartKey; fullListens: number },
  tx: Tx,
): Promise<void> {
  const { userId, key } = o;
  if (o.fullListens >= 1)
    await milkOnce(pot, e, { userId, key, kind: "firstListen", reason: "listen", amount: e.listenMilk.first }, tx);
  if (o.fullListens >= 2)
    await milkOnce(pot, e, { userId, key, kind: "secondListen", reason: "secondListen", amount: e.listenMilk.second }, tx);
}

/** A quiz: XP for passing it, milk for passing it without a mistake, each once. */
export async function payQuiz(
  pot: Pot,
  e: Economy,
  o: { userId: string; key: PartKey; quiz: QuizKind; passed: boolean; perfect: boolean },
  tx: Tx,
): Promise<void> {
  const { userId, key, quiz } = o;
  if (o.passed && (await experience.claim(userId, `${quiz}QuizXp`, key, tx)))
    addXp(pot, "quizzes", scaled(e, e.quizXp[quiz], key.difficulty));
  if (o.perfect)
    await milkOnce(pot, e, { userId, key, kind: `${quiz}QuizMilk`, reason: `${quiz}Quiz`, amount: e.quizMilk[quiz] }, tx);
}

export async function payRecording(pot: Pot, e: Economy, userId: string, key: PartKey, tx: Tx): Promise<boolean> {
  return milkOnce(pot, e, { userId, key, kind: "recording", reason: "recording", amount: e.recording.milk }, tx);
}

/**
 * One SOS clip heard to its end. `clips` are the sentences that have one. The
 * milk comes once every clip of the part was heard, and once only.
 */
export async function paySos(
  pot: Pot,
  e: Economy,
  o: { userId: string; key: PartKey; clips: readonly number[]; before: readonly number[]; index: number },
  tx: Tx,
): Promise<number[]> {
  const { userId, key, clips, before, index } = o;
  addXp(pot, "listening", sosXp(e, { difficulty: key.difficulty, first: !before.includes(index) }));
  const heard = [...new Set([...before, index])].sort((a, b) => a - b);
  await paySosMilk(pot, e, { userId, key, clips, heard }, tx);
  return heard;
}

export async function paySosMilk(
  pot: Pot,
  e: Economy,
  o: { userId: string; key: PartKey; clips: readonly number[]; heard: readonly number[] },
  tx: Tx,
): Promise<void> {
  const { userId, key, clips, heard } = o;
  if (clips.length > 0 && clips.every((i) => heard.includes(i)))
    await milkOnce(pot, e, { userId, key, kind: "sos", reason: "sos", amount: e.sos.milk }, tx);
}

/**
 * The whole story: every part heard in full and every audio quiz passed, in
 * whichever order. Call it after either. True when it was completed just now.
 */
export async function paySet(
  pot: Pot,
  e: Economy,
  o: { userId: string; difficulty: Difficulty; storyId: string; totalParts: number },
  tx: Tx,
): Promise<boolean> {
  const { userId, difficulty, storyId } = o;
  const heard = await experience.partsHeard(userId, difficulty, storyId, tx);
  const parts = Array.from({ length: o.totalParts }, (_, i) => i + 1);
  if (!parts.every((n) => heard.has(n))) return false;
  const passed = new Set((await progressRepo.storyProgressFor(userId, difficulty, storyId, tx))?.completedParts ?? []);
  for (const n of parts) {
    // A part without a quiz has nothing to pass.
    if (!passed.has(n) && (await getQuizAnswerKeyAsync(difficulty, storyId, n))) return false;
  }
  const key = { difficulty, storyId, partNumber: 0 };
  return milkOnce(pot, e, { userId, key, kind: "set", reason: "set", amount: e.setMilk }, tx);
}

/** Writes the pot to the account and says what changed. `before` is lockXp's answer. */
export async function settle(userId: string, before: number, pot: Pot, e: Economy, tx: Tx): Promise<Reward> {
  const xp = Object.values(pot.xp).reduce((sum, n) => sum + n, 0);
  const totalXp = xp > 0 ? await experience.addXp(userId, moscowDay(), pot.xp, tx) : before;
  const milk = pot.milk.reduce((sum, m) => sum + m.amount, 0);
  const wallet = milk > 0 ? await awardCurrency(userId, { bitAward: milk }, tx) : null;
  const from = levelInfo(e, before).level;
  const to = levelInfo(e, totalXp).level;
  return { xp, milk: pot.milk, totalXp, level: to, levelUp: to > from ? to : null, wallet };
}

/** XP for vocabulary words heard. */
export function wordsPot(e: Economy, count: number): Pot {
  const pot = emptyPot();
  addXp(pot, "words", e.wordXp * count);
  return pot;
}

export function sentencesPot(outcome: SentencesOutcome): Pot {
  const pot = emptyPot();
  if (outcome.listening) addXp(pot, "listening", outcome.listening);
  if (outcome.recording) addXp(pot, "recording", outcome.recording);
  return pot;
}

// ── reading ─────────────────────────────────────────────────────────────────

/**
 * A part's markers, its SOS clips and whether it has a comic quiz. A built-in
 * story keeps only its markers in the database, so there any sentence may have a clip.
 */
export async function partShape(
  key: PartKey,
): Promise<{ markers: number[]; hasComicQuiz: boolean; sosClips: number[] }> {
  const shape = await stories.loadPublishedPartShape(key.difficulty, key.storyId, key.partNumber);
  if (shape) return shape;
  const remembered = await stories.recallMarkers(key.difficulty, key.storyId);
  const markers = (remembered[key.partNumber] ?? []).map((m) => m.time);
  return { markers, hasComicQuiz: false, sosClips: markers.map((_, i) => i) };
}

export async function describeListening(
  userId: string,
  key: PartKey,
  sentenceCount: number,
  tx?: Tx,
): Promise<PartListening> {
  const row = await experience.findListening(userId, key, tx);
  const paid = await experience.paidFor(userId, key, tx);
  const state = row ?? freshListening();
  return {
    sentenceCount,
    fullListens: state.fullListens,
    heard: state.heard.filter((i) => i < sentenceCount),
    best: Array.from({ length: sentenceCount }, (_, i) => state.best[i] ?? 0),
    recorded: state.recorded.filter((i) => i < sentenceCount),
    recordingPaid: paid.has("recording"),
    sosHeard: (row?.sosHeard ?? []).filter((i) => i < sentenceCount),
    sosPaid: paid.has("sos"),
    quizMilkPaid: {
      audio: paid.has("audioQuizMilk"),
      vocab: paid.has("vocabQuizMilk"),
      comic: paid.has("comicQuizMilk"),
    },
    quizXpPaid: {
      audio: paid.has("audioQuizXp"),
      vocab: paid.has("vocabQuizXp"),
      comic: paid.has("comicQuizXp"),
    },
  };
}

