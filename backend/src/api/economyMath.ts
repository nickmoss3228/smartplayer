// backend/src/api/economyMath.ts
//
// The rules of experience (XP), milk and levels: the numbers the admin panel
// can change, and the arithmetic on them. ONE copy, used by three places that
// must agree: the server (which decides every payout), the player (which shows
// a guest's XP and the level bar), and the admin page (which shows the maths).
//
// The frontend imports this file by VALUE (src/modules/experience/math.ts), so
// it must never import zod or anything else at runtime. The zod schemas for the
// same shapes are in ./economy.ts.

export type EconomyDifficulty = "easy" | "medium" | "hard";
export type Repeats = 1 | 2 | 3;
export type QuizKind = "audio" | "vocab" | "comic";
/** Where XP came from, for the profile's breakdown. */
export type XpSource = "listening" | "words" | "quizzes" | "recording";

export const XP_SOURCES: readonly XpSource[] = ["listening", "words", "quizzes", "recording"];
export const LEVEL_COUNT = 12;

export interface EconomyLevel {
  /** XP this level takes, on top of every level before it. */
  xp: number;
  nameRu: string;
  nameEn: string;
  /** Things that open on reaching it: wardrobe item ids and "room:<id>" looks. */
  unlocks: string[];
}

export interface Economy {
  /** A sentence this long or longer (seconds, at normal speed) pays `long`. */
  longSentenceSeconds: number;
  /** XP for one repetition of a sentence. */
  sentenceXp: { short: number; long: number };
  /** Every XP and milk amount is multiplied by the story's difficulty. */
  multiplier: Record<EconomyDifficulty, number>;
  /** How many full listens of a part pay the full sentence XP. */
  fullPayListens: number;
  /** After that, each repetition pays a random whole number in this range. */
  laterListenXp: { min: number; max: number };
  /** Hearing one vocabulary word. */
  wordXp: number;
  /** Passing a quiz, once per part and quiz. */
  quizXp: Record<QuizKind, number>;
  /** Milk for a quiz answered without a mistake, once per part and quiz. */
  quizMilk: Record<QuizKind, number>;
  /** Milk for hearing every sentence of a part: the first time, and the second. */
  listenMilk: { first: number; second: number };
  /** Recording yourself: a sentence pays sentenceXp x this, on top of listening. */
  recording: { xpMultiplier: number; milk: number };
  /** The SOS clips: XP for each one heard for the first time, milk once a part's are all heard. */
  sos: { xp: number; milk: number };
  /** Milk when every part of a story is heard and its audio quiz passed. */
  setMilk: number;
  /** The name before level 1. */
  newcomer: { nameRu: string; nameEn: string };
  levels: EconomyLevel[];
}

const level = (n: number, nameRu: string, nameEn: string, unlocks: string[] = []): EconomyLevel => ({
  xp: n * 1000,
  nameRu,
  nameEn,
  unlocks,
});

export const DEFAULT_ECONOMY: Economy = {
  longSentenceSeconds: 5,
  sentenceXp: { short: 10, long: 20 },
  multiplier: { easy: 1, medium: 1.5, hard: 2.5 },
  fullPayListens: 2,
  laterListenXp: { min: 2, max: 4 },
  wordXp: 1,
  quizXp: { audio: 250, vocab: 250, comic: 250 },
  quizMilk: { audio: 1, vocab: 1, comic: 1 },
  listenMilk: { first: 1, second: 1 },
  recording: { xpMultiplier: 3, milk: 5 },
  sos: { xp: 10, milk: 1 },
  setMilk: 5,
  newcomer: { nameRu: "Новичок", nameEn: "Newcomer" },
  levels: [
    level(1, "Птенец", "Chick", ["scarf"]),
    level(2, "Слушатель", "Listener", ["beanie"]),
    level(3, "Чуткое ухо", "Keen Ear", ["headphones", "room:berry"]),
    level(4, "Ловец слов", "Word Catcher", ["rainboots", "black"]),
    level(5, "Пловец", "Swimmer", ["goggles", "room:sea"]),
    level(6, "Ныряльщик", "Diver", ["bowtie", "pink"]),
    level(7, "Знаток фраз", "Phrase Expert", ["graduate", "room:forest"]),
    level(8, "Голос льдины", "Voice of the Floe", ["sneakers", "cap"]),
    level(9, "Капитан", "Captain", ["captain", "room:honey"]),
    level(10, "Полярник", "Polar Explorer", ["valenki", "backpack"]),
    level(11, "Мастер слуха", "Master of Listening", ["tophat", "room:night", "white"]),
    level(12, "Император", "Emperor", ["crown", "cape"]),
  ],
};

/** The next whole number, halves up: 1.5 is 2, 2.5 is 3. */
const roundUp = (n: number): number => Math.floor(n + 0.5 + 1e-9);

/** A sentence's XP for one repetition, before the difficulty. */
export function sentenceBase(e: Economy, seconds: number): number {
  return seconds >= e.longSentenceSeconds ? e.sentenceXp.long : e.sentenceXp.short;
}

/**
 * XP for hearing one sentence `repeats` times in a row.
 * `fullPay` is false from the 3rd listen of the part on, and for a sentence
 * already heard in this listen: then each repetition pays the small random.
 */
export function listeningXp(
  e: Economy,
  o: { difficulty: EconomyDifficulty; seconds: number; repeats: Repeats; fullPay: boolean },
  random: () => number = Math.random,
): number {
  const m = e.multiplier[o.difficulty];
  if (o.fullPay) return roundUp(sentenceBase(e, o.seconds) * o.repeats * m);
  const { min, max } = e.laterListenXp;
  let sum = 0;
  for (let i = 0; i < o.repeats; i++) sum += min + Math.floor(random() * (max - min + 1));
  return roundUp(sum * m);
}

/** XP for saying one sentence yourself, on top of what hearing it paid. */
export function recordingXp(
  e: Economy,
  o: { difficulty: EconomyDifficulty; seconds: number; fullPay: boolean },
  random: () => number = Math.random,
): number {
  const { min, max } = e.laterListenXp;
  const base = o.fullPay ? sentenceBase(e, o.seconds) : min + Math.floor(random() * (max - min + 1));
  return roundUp(base * e.recording.xpMultiplier * e.multiplier[o.difficulty]);
}

/** XP for hearing one SOS clip to its end: the full amount once, the small random after that. */
export function sosXp(
  e: Economy,
  o: { difficulty: EconomyDifficulty; first: boolean },
  random: () => number = Math.random,
): number {
  if (o.first) return scaled(e, e.sos.xp, o.difficulty);
  const { min, max } = e.laterListenXp;
  return scaled(e, min + Math.floor(random() * (max - min + 1)), o.difficulty);
}

/** Any fixed amount (a quiz's XP, a glass of milk) at a difficulty. */
export function scaled(e: Economy, amount: number, difficulty: EconomyDifficulty): number {
  return roundUp(amount * e.multiplier[difficulty]);
}

/** XP needed in total to reach each level: [level 1, level 2, ...]. */
export function levelThresholds(e: Economy): number[] {
  let sum = 0;
  return e.levels.map((l) => (sum += l.xp));
}

export interface LevelInfo {
  /** 0 until level 1 is reached; at most e.levels.length. */
  level: number;
  /** XP gathered since that level was reached. */
  into: number;
  /** XP the next level takes; 0 at the last level. */
  needed: number;
  /** 0..1 along the bar; 1 at the last level. */
  progress: number;
  isMax: boolean;
}

export function levelInfo(e: Economy, xp: number): LevelInfo {
  const steps = levelThresholds(e);
  let n = 0;
  while (n < steps.length && xp >= steps[n]!) n++;
  const from = n === 0 ? 0 : steps[n - 1]!;
  const isMax = n === steps.length;
  const needed = isMax ? 0 : e.levels[n]!.xp;
  const into = Math.max(0, xp - from);
  return { level: n, into, needed, progress: isMax || needed === 0 ? 1 : Math.min(1, into / needed), isMax };
}

/** Everything opened by reaching `level`. */
export function unlockedBy(e: Economy, level: number): string[] {
  return e.levels.slice(0, level).flatMap((l) => l.unlocks);
}

/**
 * The lengths of a part's sentences, from its markers: each runs to the next
 * marker, the last to the end of the audio. A part with no markers is one long
 * sentence. Without the duration the last sentence counts as long.
 */
export function sentenceSeconds(markers: readonly number[], duration: number | null | undefined): number[] {
  if (markers.length === 0) return [duration && duration > 0 ? duration : Infinity];
  return markers.map((start, i) => {
    const next = markers[i + 1];
    if (next !== undefined) return Math.max(0, next - start);
    return duration && duration > start ? duration - start : Infinity;
  });
}

// ── hearing sentences (pure) ────────────────────────────────────────────────

/** What a learner has heard of one part: the server keeps it per account, the browser for a guest. */
export interface ListeningState {
  /** Full listens finished. */
  fullListens: number;
  /** Sentences heard in the listen going on now. */
  heard: number[];
  /** XP gathered in the listen going on now. */
  listenXp: number;
  /** The most repetitions each sentence was heard at. */
  best: number[];
  /** Sentences recorded since the last finished recording. */
  recorded: number[];
  fullRecordings: number;
}

export const freshListening = (): ListeningState => ({
  fullListens: 0,
  heard: [],
  listenXp: 0,
  best: [],
  recorded: [],
  fullRecordings: 0,
});

export interface HeardSentence {
  index: number;
  repeats: Repeats;
  recorded?: boolean | undefined;
}

export interface SentencesOutcome {
  state: ListeningState;
  /** XP per sentence sent, in order; one that is not in the part pays 0. */
  perSentence: { index: number; xp: number }[];
  listening: number;
  recording: number;
  /** Every listen these sentences finished (more than one only for a tiny part). */
  finished: { listen: number; xp: number }[];
}

/** Applies finished sentences to a learner's state in a part whose sentence lengths are `seconds`. */
export function applySentences(
  e: Economy,
  difficulty: EconomyDifficulty,
  seconds: readonly number[],
  before: ListeningState,
  sent: readonly HeardSentence[],
  random: () => number = Math.random,
): SentencesOutcome {
  const count = seconds.length;
  // Markers can be edited after some sentences were heard: drop what is gone.
  const heard = new Set(before.heard.filter((i) => i < count));
  const recorded = new Set(before.recorded.filter((i) => i < count));
  const best = Array.from({ length: count }, (_, i) => before.best[i] ?? 0);
  let { fullListens, listenXp } = before;
  const out: SentencesOutcome = { state: before, perSentence: [], listening: 0, recording: 0, finished: [] };

  for (const s of sent) {
    const length = seconds[s.index];
    if (length === undefined) {
      out.perSentence.push({ index: s.index, xp: 0 });
      continue;
    }
    const heardXp = listeningXp(
      e,
      { difficulty, seconds: length, repeats: s.repeats, fullPay: fullListens < e.fullPayListens && !heard.has(s.index) },
      random,
    );
    let saidXp = 0;
    if (s.recorded) {
      const fullPay = before.fullRecordings < e.fullPayListens && !recorded.has(s.index);
      saidXp = recordingXp(e, { difficulty, seconds: length, fullPay }, random);
      recorded.add(s.index);
    }
    out.listening += heardXp;
    out.recording += saidXp;
    out.perSentence.push({ index: s.index, xp: heardXp + saidXp });
    best[s.index] = Math.max(best[s.index] ?? 0, s.repeats);
    heard.add(s.index);
    listenXp += heardXp + saidXp;
    if (heard.size === count) {
      fullListens += 1;
      out.finished.push({ listen: fullListens, xp: listenXp });
      heard.clear();
      listenXp = 0;
    }
  }

  const sorted = (set: Set<number>) => [...set].sort((a, b) => a - b);
  out.state = {
    fullListens,
    heard: sorted(heard),
    listenXp,
    best,
    recorded: sorted(recorded),
    fullRecordings: before.fullRecordings,
  };
  return out;
}

// ── The maths of a whole part, for the admin page ───────────────────────────

export interface PartShape {
  difficulty: EconomyDifficulty;
  /** Sentences shorter than, and at least as long as, longSentenceSeconds. */
  short: number;
  long: number;
  quizzes: Record<QuizKind, boolean>;
}

export interface PartMaths {
  /** One listen at x1, x2 and x3. */
  listen: Record<Repeats, number>;
  /** One listen at x3 once the full pay is over: least and most. */
  laterListen: { min: number; max: number };
  quizzes: number;
  recording: number;
  /** All of it: the full-pay listens at x3, the quizzes, the recording once. */
  mostXp: number;
  mostMilk: number;
}

export function partMaths(e: Economy, p: PartShape): PartMaths {
  const m = e.multiplier[p.difficulty];
  const one = (r: Repeats) =>
    p.short * roundUp(e.sentenceXp.short * r * m) + p.long * roundUp(e.sentenceXp.long * r * m);
  const kinds: QuizKind[] = (["audio", "vocab", "comic"] as const).filter((k) => p.quizzes[k]);
  const quizzes = kinds.reduce((sum, k) => sum + scaled(e, e.quizXp[k], p.difficulty), 0);
  const r = e.recording.xpMultiplier;
  const recording =
    p.short * roundUp(e.sentenceXp.short * r * m) + p.long * roundUp(e.sentenceXp.long * r * m);
  const n = p.short + p.long;
  const listen = { 1: one(1), 2: one(2), 3: one(3) };
  return {
    listen,
    laterListen: {
      min: n * roundUp(e.laterListenXp.min * 3 * m),
      max: n * roundUp(e.laterListenXp.max * 3 * m),
    },
    quizzes,
    recording,
    mostXp: listen[3] * e.fullPayListens + quizzes + recording,
    mostMilk:
      scaled(e, e.listenMilk.first, p.difficulty) +
      scaled(e, e.listenMilk.second, p.difficulty) +
      kinds.reduce((sum, k) => sum + scaled(e, e.quizMilk[k], p.difficulty), 0) +
      scaled(e, e.recording.milk, p.difficulty),
  };
}
