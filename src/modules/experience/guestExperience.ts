// modules/experience/guestExperience.ts
//
// XP for someone without an account. The browser runs the same sum the server
// does (math.ts) and keeps the result here; signing up sends it with the rest
// of the guest's progress (AuthContext) and the server pays it into the account.
// Milk is only announced: a guest has no wallet, and the server pays the milk of
// these parts when the account appears.

import type { GuestExperience, ListeningBody, ListeningResult, MilkReason, PartListening, Reward, SosHeardResult } from "@api/economy";
import {
  XP_SOURCES,
  applySentences,
  freshListening,
  levelInfo,
  scaled,
  sentenceSeconds,
  sosXp,
  type Economy,
  type EconomyDifficulty,
  type ListeningState,
  type QuizKind,
  type XpSource,
} from "./math";

const STORAGE_KEY = "guestExperience";

export interface GuestPart {
  difficulty: EconomyDifficulty;
  storyId: string;
  partNumber: number;
}

interface GuestData {
  xp: Record<XpSource, number>;
  /** Paid apart: the server works it out again from the saved quiz results. */
  audioQuizXp: number;
  parts: Record<string, ListeningState>;
  /** Sentences whose SOS clip was heard, by part. */
  sos: Record<string, number[]>;
  /** "<reward>|<part key>", so each is announced once. */
  paid: string[];
}

const empty = (): GuestData => ({
  xp: { listening: 0, words: 0, quizzes: 0, recording: 0 },
  audioQuizXp: 0,
  parts: {},
  sos: {},
  paid: [],
});

const keyOf = (p: GuestPart) => `${p.difficulty}:${p.storyId}:${p.partNumber}`;

const read = (): GuestData => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return empty();
    const saved = JSON.parse(raw) as Partial<GuestData>;
    const base = empty();
    return {
      xp: { ...base.xp, ...saved.xp },
      audioQuizXp: saved.audioQuizXp ?? 0,
      parts: saved.parts ?? {},
      sos: saved.sos ?? {},
      paid: Array.isArray(saved.paid) ? saved.paid : [],
    };
  } catch {
    return empty();
  }
};

const write = (data: GuestData) => {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Private mode or full storage: the XP lasts as long as the page.
  }
};

const total = (d: GuestData) => XP_SOURCES.reduce((sum, s) => sum + d.xp[s], d.audioQuizXp);

export const guestXp = (): { xp: number; sources: Record<XpSource, number> } => {
  const d = read();
  return { xp: total(d), sources: { ...d.xp, quizzes: d.xp.quizzes + d.audioQuizXp } };
};

const settle = (e: Economy, before: number, d: GuestData, milk: Reward["milk"]): Reward => {
  write(d);
  const totalXp = total(d);
  const level = levelInfo(e, totalXp).level;
  return {
    xp: totalXp - before,
    milk,
    totalXp,
    level,
    levelUp: level > levelInfo(e, before).level ? level : null,
    wallet: null,
  };
};

/** Milk for something done for the first time; nothing the second. */
const milkOnce = (d: GuestData, e: Economy, part: GuestPart, reason: MilkReason, base: number): Reward["milk"] => {
  const id = `${reason}|${keyOf(part)}`;
  if (d.paid.includes(id)) return [];
  d.paid.push(id);
  const amount = scaled(e, base, part.difficulty);
  return amount > 0 ? [{ reason, amount }] : [];
};

const describe = (d: GuestData, part: GuestPart, sentenceCount: number): PartListening => {
  const state = d.parts[keyOf(part)] ?? freshListening();
  const has = (reason: string) => d.paid.includes(`${reason}|${keyOf(part)}`);
  return {
    sentenceCount,
    fullListens: state.fullListens,
    heard: state.heard.filter((i) => i < sentenceCount),
    best: Array.from({ length: sentenceCount }, (_, i) => state.best[i] ?? 0),
    recorded: state.recorded.filter((i) => i < sentenceCount),
    recordingPaid: has("recording"),
    sosHeard: (d.sos[keyOf(part)] ?? []).filter((i) => i < sentenceCount),
    sosPaid: has("sos"),
    quizMilkPaid: { audio: has("audioQuiz"), vocab: has("vocabQuiz"), comic: has("comicQuiz") },
    quizXpPaid: { audio: has("audioXp"), vocab: has("vocabXp"), comic: has("comicXp") },
  };
};

export const guestPartListening = (part: GuestPart, sentenceCount: number): PartListening =>
  describe(read(), part, sentenceCount);

export const guestListen = (e: Economy, body: ListeningBody, markers: readonly number[]): ListeningResult => {
  const d = read();
  const before = total(d);
  const seconds = sentenceSeconds(markers, body.duration);
  const key = keyOf(body);
  const outcome = applySentences(e, body.difficulty, seconds, d.parts[key] ?? freshListening(), body.sentences);
  d.parts[key] = outcome.state;
  d.xp.listening += outcome.listening;
  d.xp.recording += outcome.recording;
  const last = outcome.finished[outcome.finished.length - 1];
  const milk: Reward["milk"] = [];
  if (last) {
    milk.push(...milkOnce(d, e, body, "listen", e.listenMilk.first));
    if (last.listen >= 2) milk.push(...milkOnce(d, e, body, "secondListen", e.listenMilk.second));
  }
  return {
    reward: settle(e, before, d, milk),
    sentences: outcome.perSentence,
    listening: describe(d, body, seconds.length),
    finished: last ? { ...last, setComplete: false } : null,
  };
};

/** One SOS clip heard to its end; `clips` are the sentences that have one. */
export const guestSos = (e: Economy, part: GuestPart, index: number, clips: readonly number[]): SosHeardResult => {
  const d = read();
  const before = total(d);
  const key = keyOf(part);
  const was = d.sos[key] ?? [];
  d.xp.listening += sosXp(e, { difficulty: part.difficulty, first: !was.includes(index) });
  const sosHeard = [...new Set([...was, index])].sort((a, b) => a - b);
  d.sos[key] = sosHeard;
  const all = clips.length > 0 && clips.every((i) => sosHeard.includes(i));
  const reward = settle(e, before, d, all ? milkOnce(d, e, part, "sos", e.sos.milk) : []);
  return { reward, sosHeard, sosPaid: d.paid.includes(`sos|${key}`) };
};

export const guestWords = (e: Economy, count: number): Reward => {
  const d = read();
  const before = total(d);
  d.xp.words += e.wordXp * count;
  return settle(e, before, d, []);
};

const REASON: Record<QuizKind, MilkReason> = { audio: "audioQuiz", vocab: "vocabQuiz", comic: "comicQuiz" };

export const guestQuiz = (
  e: Economy,
  part: GuestPart,
  quiz: QuizKind,
  score: { passed: boolean; perfect: boolean },
): Reward => {
  const d = read();
  const before = total(d);
  const xpId = `${quiz}Xp|${keyOf(part)}`;
  if (score.passed && !d.paid.includes(xpId)) {
    d.paid.push(xpId);
    const xp = scaled(e, e.quizXp[quiz], part.difficulty);
    if (quiz === "audio") d.audioQuizXp += xp;
    else d.xp.quizzes += xp;
  }
  return settle(e, before, d, score.perfect ? milkOnce(d, e, part, REASON[quiz], e.quizMilk[quiz]) : []);
};

/** «Диктор и я» played to its end. */
export const guestReplay = (e: Economy, part: GuestPart, sentenceCount: number): Reward => {
  const d = read();
  const before = total(d);
  const state = d.parts[keyOf(part)];
  if (!state || state.recorded.filter((i) => i < sentenceCount).length < sentenceCount) return settle(e, before, d, []);
  d.parts[keyOf(part)] = { ...state, recorded: [], fullRecordings: state.fullRecordings + 1 };
  return settle(e, before, d, milkOnce(d, e, part, "recording", e.recording.milk));
};

export const hasGuestExperience = (): boolean => total(read()) > 0;

/** What signing up sends along with the rest of the guest's progress. */
export const guestExperiencePayload = (): GuestExperience => {
  const d = read();
  return {
    xp: d.xp,
    parts: [...new Set([...Object.keys(d.parts), ...Object.keys(d.sos)])]
      .slice(0, 100)
      .map((key) => {
        const s = d.parts[key] ?? freshListening();
        const [difficulty, storyId, partNumber] = key.split(":");
        return {
          difficulty: difficulty as EconomyDifficulty,
          storyId,
          partNumber: Number(partNumber),
          fullListens: s.fullListens,
          heard: s.heard,
          best: s.best,
          sosHeard: d.sos[key] ?? [],
        };
      }),
  };
};

export const clearGuestExperience = (): void => {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Nothing was kept, then.
  }
};
