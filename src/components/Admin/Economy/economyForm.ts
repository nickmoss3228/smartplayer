import { WARDROBE_ITEMS } from "../../../config/wardrobeCatalog";
import { ROOM_LOOK_IDS } from "../../../modules/experience/unlocks";
import type { Economy } from "../../../modules/experience/math";

export const UNLOCK_IDS: readonly string[] = [
  ...WARDROBE_ITEMS.filter((item) => !item.starter).map((item) => item.id),
  ...ROOM_LOOK_IDS.map((id) => `room:${id}`),
];

export const MAX_UNLOCKS_PER_LEVEL = 20;
export const MAX_NAME_LENGTH = 40;

export interface NumberLimit {
  min: number;
  max: number;
  step: number;
}

// The same limits as EconomySchema in backend/src/api/economy.ts.
export const LIMITS = {
  amount: { min: 0, max: 100_000, step: 1 },
  rate: { min: 0, max: 100, step: 0.1 },
  seconds: { min: 0, max: 120, step: 0.5 },
  listens: { min: 0, max: 100, step: 1 },
  levelXp: { min: 1, max: 10_000_000, step: 1 },
} satisfies Record<string, NumberLimit>;

/** An emptied number input is kept as NaN until something is typed in. */
export function numberProblem(value: number, { min, max, step }: NumberLimit): "required" | "range" | "whole" | null {
  if (!Number.isFinite(value)) return "required";
  if (value < min || value > max) return "range";
  if (step === 1 && !Number.isInteger(value)) return "whole";
  return null;
}

export function nameProblem(value: string): boolean {
  const length = value.trim().length;
  return length < 1 || length > MAX_NAME_LENGTH;
}

export function isValid(e: Economy): boolean {
  const numbers: [NumberLimit, number[]][] = [
    [LIMITS.seconds, [e.longSentenceSeconds]],
    [LIMITS.rate, [e.multiplier.easy, e.multiplier.medium, e.multiplier.hard, e.recording.xpMultiplier]],
    [LIMITS.listens, [e.fullPayListens]],
    [
      LIMITS.amount,
      [
        e.sentenceXp.short, e.sentenceXp.long, e.laterListenXp.min, e.laterListenXp.max, e.wordXp,
        e.quizXp.audio, e.quizXp.vocab, e.quizXp.comic, e.quizMilk.audio, e.quizMilk.vocab, e.quizMilk.comic,
        e.listenMilk.first, e.listenMilk.second, e.recording.milk, e.setMilk,
        e.sos.xp, e.sos.milk,
      ],
    ],
    [LIMITS.levelXp, e.levels.map((level) => level.xp)],
  ];
  const names = [e.newcomer, ...e.levels].flatMap((l) => [l.nameRu, l.nameEn]);
  return (
    numbers.every(([limit, values]) => values.every((v) => numberProblem(v, limit) === null)) &&
    e.laterListenXp.min <= e.laterListenXp.max &&
    !names.some(nameProblem) &&
    e.levels.every((level) => level.unlocks.length <= MAX_UNLOCKS_PER_LEVEL)
  );
}

/** Equal whatever order the keys come in. */
export function sameValue(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (!a || !b || typeof a !== "object" || typeof b !== "object") return false;
  const left = a as Record<string, unknown>;
  const right = b as Record<string, unknown>;
  const keys = Object.keys(left);
  return keys.length === Object.keys(right).length && keys.every((key) => sameValue(left[key], right[key]));
}

export function formatNumber(value: number, language: string): string {
  return Number.isFinite(value) ? value.toLocaleString(language) : "—";
}

export type UpdateEconomy = (change: (draft: Economy) => void) => void;
