// helpers/penguinDrink.js
//
// The penguin drinks DAILY_DRINK glasses of milk a Moscow day out of the
// fridge (the bitAward balance). Nothing runs on a timer: whenever the house
// is read, the days since he was last fed are settled at once.
//
// Days the fridge could not cover are forgiven, not owed: he drinks what there
// is, goes hungry, and the next milk earned feeds him for TODAY only, so a
// learner coming back after a break is not met by a penguin that drinks their
// first reward for days long gone.

import { DAILY_DRINK } from "../config/houseCatalog.js";
import { dayBefore } from "./moscowDay.js";

const DAY_MS = 86_400_000;

/** Whole days from `a` to `b`, both "YYYY-MM-DD". */
export function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY_MS);
}

/**
 * What happens when the house is read on `today`.
 *
 * `fedThrough`: the last day he has had his milk for (null: a new house, whose
 * first day is on the house). `drink`: glasses to take out of the fridge now.
 */
export function drinkPlan({
  fedThrough,
  today,
  balance,
}: {
  fedThrough: string | null;
  today: string;
  balance: number | null | undefined;
}): { drink: number; fedThrough: string; hungry: boolean } {
  if (!fedThrough) return { drink: 0, fedThrough: today, hungry: false };
  const owedDays = daysBetween(fedThrough, today);
  if (owedDays <= 0) return { drink: 0, fedThrough, hungry: false };
  const owed = owedDays * DAILY_DRINK;
  const have = Math.max(0, Math.floor(balance || 0));
  if (have >= owed) return { drink: owed, fedThrough: today, hungry: false };
  // not enough: what is there goes, the rest is forgiven, and he is hungry today
  return { drink: have, fedThrough: dayBefore(today), hungry: true };
}

/** How many more days the fridge feeds him. */
export function daysOfMilk(balance: number | null | undefined): number {
  return Math.floor(Math.max(0, balance || 0) / DAILY_DRINK);
}

/** "YYYY-MM-DD" plus n days. */
export function addDays(day: string, n: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);
}

/**
 * The day he is fed through after eating something that lasts `days` days.
 * Counted on from the later of his current fedThrough and yesterday (a hungry
 * penguin is fed from today, not for the days he went without).
 */
export function fedAfterFeeding(fedThrough: string | null | undefined, today: string, days: number): string {
  const yesterday = dayBefore(today);
  const from = fedThrough && fedThrough > yesterday ? fedThrough : yesterday;
  return addDays(from, days);
}
