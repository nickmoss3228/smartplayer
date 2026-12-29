// backend/src/api/economy.ts
//
// Experience over the wire: the economy's numbers, a learner's XP, and what the
// listening, word, quiz and recording events pay. The arithmetic is in
// ./economyMath.ts. Same rules as wallet.ts.

import { z } from "zod";
import { DEFAULT_ECONOMY, type Economy as EconomyShape } from "./economyMath.js";
import { Wallet } from "./wallet.js";

const amount = z.number().int().min(0).max(100_000);
const rate = z.number().min(0).max(100);
const name = z.string().trim().min(1).max(40);

export const EconomySchema: z.ZodType<EconomyShape> = z
  .object({
    longSentenceSeconds: z.number().min(0).max(120),
    sentenceXp: z.object({ short: amount, long: amount }),
    multiplier: z.object({ easy: rate, medium: rate, hard: rate }),
    fullPayListens: z.number().int().min(0).max(100),
    laterListenXp: z.object({ min: amount, max: amount }).refine((r) => r.min <= r.max, "min must not be above max"),
    wordXp: amount,
    quizXp: z.object({ audio: amount, vocab: amount, comic: amount }),
    quizMilk: z.object({ audio: amount, vocab: amount, comic: amount }),
    listenMilk: z.object({ first: amount, second: amount }),
    recording: z.object({ xpMultiplier: rate, milk: amount }),
    // A default, not a requirement: numbers saved before SOS paid must keep
    // passing, or the whole saved economy would be thrown away for the defaults.
    sos: z.object({ xp: amount, milk: amount }).default(DEFAULT_ECONOMY.sos),
    setMilk: amount,
    newcomer: z.object({ nameRu: name, nameEn: name }),
    levels: z
      .array(
        z.object({
          xp: z.number().int().min(1).max(10_000_000),
          nameRu: name,
          nameEn: name,
          unlocks: z.array(z.string().max(60)).max(20),
        }),
      )
      .min(1)
      .max(50),
  });

/** GET /api/economy: public, the same for everyone. */
export const EconomyResponse = z.object({ economy: EconomySchema });
export type EconomyResponse = z.infer<typeof EconomyResponse>;

/** GET and PUT /api/admin/economy */
export const AdminEconomyResponse = z.object({
  economy: EconomySchema,
  defaults: EconomySchema,
  updatedAt: z.string().nullable(),
  updatedBy: z.string().nullable(),
});
export type AdminEconomyResponse = z.infer<typeof AdminEconomyResponse>;

/** One published part, as the admin page's maths needs it. */
export const EconomyPart = z.object({
  difficulty: z.enum(["easy", "medium", "hard"]),
  storyId: z.string(),
  title: z.string(),
  partNumber: z.number().int(),
  /** Seconds of each sentence but the last, whose end is the audio's end. */
  sentenceSeconds: z.array(z.number()),
  markerCount: z.number().int(),
  quizzes: z.object({ audio: z.boolean(), vocab: z.boolean(), comic: z.boolean() }),
});
export type EconomyPart = z.infer<typeof EconomyPart>;
/** GET /api/admin/economy/parts */
export const EconomyPartsResponse = z.object({ parts: z.array(EconomyPart) });
export type EconomyPartsResponse = z.infer<typeof EconomyPartsResponse>;

const XpBySource = z.object({
  listening: z.number().int(),
  words: z.number().int(),
  quizzes: z.number().int(),
  recording: z.number().int(),
});

/** GET /api/progress/experience */
export const ExperienceResponse = z.object({
  xp: z.number().int(),
  level: z.number().int(),
  sources: XpBySource,
  /** True until the learner has closed the one-time "new levels" note. */
  showLevelsNote: z.boolean(),
});
export type ExperienceResponse = z.infer<typeof ExperienceResponse>;

/** Where a learner stands in one part. Sentence numbers count from 0. */
export const PartListening = z.object({
  sentenceCount: z.number().int(),
  /** Full listens finished so far. */
  fullListens: z.number().int(),
  /** Sentences heard in the listen that is going on now. */
  heard: z.array(z.number().int()),
  /** The most repetitions each sentence was ever heard at: 0 to 3. */
  best: z.array(z.number().int()),
  /** Sentences recorded since the last finished recording. */
  recorded: z.array(z.number().int()),
  /** Whether the recording milk of this part has been paid. */
  recordingPaid: z.boolean(),
  /** Sentences whose SOS clip was ever heard to its end. */
  sosHeard: z.array(z.number().int()),
  /** Whether the milk for all of this part's SOS clips has been paid. */
  sosPaid: z.boolean(),
  /** Which quizzes have paid their milk. */
  quizMilkPaid: z.object({ audio: z.boolean(), vocab: z.boolean(), comic: z.boolean() }),
  /** Which quizzes have paid their XP. */
  quizXpPaid: z.object({ audio: z.boolean(), vocab: z.boolean(), comic: z.boolean() }),
});
export type PartListening = z.infer<typeof PartListening>;
/** GET /api/progress/listening/:difficulty/:storyId/:partNumber */
export const PartListeningResponse = z.object({ listening: PartListening });
export type PartListeningResponse = z.infer<typeof PartListeningResponse>;

/** Why milk was paid. */
export const MilkReason = z.enum(["listen", "secondListen", "audioQuiz", "vocabQuiz", "comicQuiz", "recording", "sos", "set"]);
export type MilkReason = z.infer<typeof MilkReason>;

/** What one event paid. Sent by every endpoint that gives XP. */
export const Reward = z.object({
  /** XP paid now. */
  xp: z.number().int(),
  /** Milk paid now, and what for. */
  milk: z.array(z.object({ reason: MilkReason, amount: z.number().int() })),
  totalXp: z.number().int(),
  level: z.number().int(),
  /** The level just reached, or null. */
  levelUp: z.number().int().nullable(),
  /** The balance, when milk was paid; else null. */
  wallet: Wallet.nullable(),
});
export type Reward = z.infer<typeof Reward>;

const partKey = {
  difficulty: z.enum(["easy", "medium", "hard"]),
  storyId: z.string().min(1).max(120),
  partNumber: z.number().int().min(1).max(1000),
};

/** POST /api/progress/listening: sentences that have just finished playing. */
export const ListeningBody = z.object({
  ...partKey,
  /** Seconds of the whole audio: where the last sentence ends. */
  duration: z.number().min(0).max(7200).nullish(),
  sentences: z
    .array(
      z.object({
        index: z.number().int().min(0).max(999),
        repeats: z.union([z.literal(1), z.literal(2), z.literal(3)]),
        /** The student said it into the microphone too. */
        recorded: z.boolean().optional(),
      }),
    )
    .min(1)
    .max(60),
});
export type ListeningBody = z.infer<typeof ListeningBody>;

export const ListeningResult = z.object({
  reward: Reward,
  /** XP per sentence sent, in the same order. */
  sentences: z.array(z.object({ index: z.number().int(), xp: z.number().int() })),
  listening: PartListening,
  /** Set when these sentences finished a listen of the part. */
  finished: z
    .object({
      /** 1 for the first full listen. */
      listen: z.number().int(),
      /** XP gathered over that whole listen. */
      xp: z.number().int(),
      setComplete: z.boolean(),
    })
    .nullable(),
});
export type ListeningResult = z.infer<typeof ListeningResult>;

/** POST /api/progress/listening/words: vocabulary words heard. */
export const WordsHeardBody = z.object({ count: z.number().int().min(1).max(60) });
export type WordsHeardBody = z.infer<typeof WordsHeardBody>;

/** POST /api/progress/listening/replay: «Диктор и я» played to its end. */
export const RecordingHeardBody = z.object(partKey);
export type RecordingHeardBody = z.infer<typeof RecordingHeardBody>;

/** POST /api/progress/listening/sos: the SOS clip of one sentence, heard to its end. */
export const SosHeardBody = z.object({ ...partKey, index: z.number().int().min(0).max(999) });
export type SosHeardBody = z.infer<typeof SosHeardBody>;

export const SosHeardResult = z.object({
  reward: Reward,
  sosHeard: z.array(z.number().int()),
  sosPaid: z.boolean(),
});
export type SosHeardResult = z.infer<typeof SosHeardResult>;

/** POST /api/progress/comic-quiz */
export const ComicQuizBody = z.object({
  ...partKey,
  correct: z.number().int().min(0).max(200),
  total: z.number().int().min(1).max(200),
});
export type ComicQuizBody = z.infer<typeof ComicQuizBody>;

/** The answer to the events above that carry nothing but a reward. */
export const RewardResponse = z.object({ reward: Reward });
export type RewardResponse = z.infer<typeof RewardResponse>;

/** Sent with POST /api/progress/vocab-complete when the round was a part's word quiz. */
export const VocabRound = z.object({
  ...partKey,
  /** Words answered right on the first try, of all the words on the board. */
  correct: z.number().int().min(0).max(200),
  total: z.number().int().min(1).max(200),
});
export type VocabRound = z.infer<typeof VocabRound>;

/** Sent with POST /api/progress/migrate-guest: what was heard before signing up. */
export const GuestExperience = z.object({
  /** XP but for the audio quizzes, which are paid from their results. */
  xp: z.object({
    listening: amount,
    words: amount,
    quizzes: amount,
    recording: amount,
  }),
  parts: z
    .array(
      z.object({
        ...partKey,
        fullListens: z.number().int().min(0).max(10_000),
        heard: z.array(z.number().int().min(0).max(999)).max(1000),
        best: z.array(z.number().int().min(0).max(3)).max(1000),
        sosHeard: z.array(z.number().int().min(0).max(999)).max(1000).default([]),
      }),
    )
    .max(100),
});
export type GuestExperience = z.infer<typeof GuestExperience>;
