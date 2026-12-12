// components/Home/penguinGreeting.ts
//
// What the penguin on the hub says when the learner arrives, and what he does
// between times. Pure, so the choice is tested without a canvas: the card
// (HomePenguin.tsx) only plays it.

import type { MascotAction, MascotExpression } from '../Mascot/Mascot';

export type GreetingKey = 'morning' | 'day' | 'evening' | 'night' | 'back' | 'hungry';

const DAY = 24 * 60 * 60 * 1000;
/** Away this long, and he says he missed them. */
export const MISSED_AFTER = 3 * DAY;

/**
 * The line he greets with. Hunger comes first (he wants to be fed), then a
 * return after days away, then the time of day.
 */
export function pickGreeting({ now, lastSeen, hungry }: { now: Date; lastSeen: number | null; hungry: boolean }): GreetingKey {
  if (hungry) return 'hungry';
  if (lastSeen !== null && now.getTime() - lastSeen >= MISSED_AFTER) return 'back';
  const h = now.getHours();
  if (h >= 5 && h < 12) return 'morning';
  if (h >= 12 && h < 18) return 'day';
  if (h >= 18 && h < 23) return 'evening';
  return 'night';
}

export interface Move {
  action: MascotAction;
  expression: MascotExpression;
  /** For a looping action: how long he keeps at it before going back to idle (ms). */
  hold?: number;
}

/** How he says hello: a wave, and a little jump of joy when he has missed them. */
export function greetingMove(key: GreetingKey): Move {
  if (key === 'hungry') return { action: 'wave', expression: 'sad' };
  if (key === 'back') return { action: 'cheer', expression: 'excited' };
  return { action: 'wave', expression: 'happy' };
}

/** What he gets up to while the learner looks at the page. */
export const IDLE_MOVES: readonly Move[] = [
  { action: 'dance', expression: 'excited', hold: 4200 },
  { action: 'wave', expression: 'smiling' },
  { action: 'happy', expression: 'smiling', hold: 3000 },
  { action: 'curious', expression: 'mischievous' },
  { action: 'jump', expression: 'happy' },
  { action: 'cheer', expression: 'happy' },
];

/** When hungry he does not dance: a sad wave now and then. */
export const HUNGRY_MOVES: readonly Move[] = [
  { action: 'wave', expression: 'sad' },
  { action: 'curious', expression: 'sad' },
];

/** A tap on him: he is pleased to be noticed. */
export const TAP_MOVES: readonly Move[] = [
  { action: 'jump', expression: 'happy' },
  { action: 'dance', expression: 'crazy', hold: 3200 },
  { action: 'cheer', expression: 'excited' },
  { action: 'wave', expression: 'smiling' },
];

export const TAP_LINES = ['tickles', 'dance', 'listen', 'visit'] as const;

/**
 * The card's show: he is never still for long. A routine is a few beats played
 * in order; between routines a short breath, then another routine (never the
 * same one twice running). `ms` is how long a looping beat lasts; a one-shot
 * (`once`) lasts until its clip ends. `spot` moves him: 'close' walks him up to
 * the glass, big in the frame, looking at you; 'home' takes him back.
 */
export type Spot = 'home' | 'close';
export interface Beat extends Move {
  ms: number;
  once?: boolean;
  spot?: Spot;
}
export type Routine = readonly Beat[];

/** Happy: a party. The dances, clapping and jumps go round and round. */
export const HAPPY_ROUTINES: readonly Routine[] = [
  [{ action: 'groove', expression: 'excited', ms: 4000 }],
  [{ action: 'clap', expression: 'happy', ms: 2600 }, { action: 'jump', expression: 'happy', ms: 1400, once: true }],
  [{ action: 'dance', expression: 'crazy', ms: 3400 }],
  [{ action: 'happy', expression: 'smiling', ms: 2400 }, { action: 'cheer', expression: 'excited', ms: 1400, once: true }],
  [{ action: 'wave', expression: 'smiling', ms: 1600, once: true }, { action: 'groove', expression: 'happy', ms: 3000 }],
];

/** Hungry or about to be: he sits down and cries, or walks up close and pleads with big eyes. */
export const SAD_ROUTINES: readonly Routine[] = [
  [
    { action: 'sad', expression: 'sad', ms: 1800 },
    { action: 'sitDown', expression: 'sad', ms: 1000, once: true },
    { action: 'cry', expression: 'crying', ms: 5600 },
    { action: 'standUp', expression: 'sad', ms: 1000, once: true },
  ],
  [
    { action: 'walk', expression: 'sad', ms: 1900, spot: 'close' },
    { action: 'plead', expression: 'pleading', ms: 5200, spot: 'close' },
    { action: 'walk', expression: 'sad', ms: 1900, spot: 'home' },
  ],
  [{ action: 'wave', expression: 'sad', ms: 1600, once: true }, { action: 'sad', expression: 'sad', ms: 2400 }],
];

/** The breath between routines. */
export const breath = (sad: boolean): Beat =>
  sad ? { action: 'sad', expression: 'sad', ms: 900 } : { action: 'idle', expression: 'smiling', ms: 700 };

/** The next routine, never the one just played. `rand` is Math.random, injectable for tests. */
export function nextRoutine(routines: readonly Routine[], last: Routine | null, rand: () => number = Math.random): Routine {
  const pool = routines.length > 1 && last ? routines.filter((r) => r !== last) : routines;
  return pool[Math.floor(rand() * pool.length) % pool.length];
}

/** The next move, never the same one twice in a row. `rand` is Math.random, injectable for tests. */
export function nextMove(moves: readonly Move[], last: Move | null, rand: () => number = Math.random): Move {
  const pool = moves.length > 1 && last ? moves.filter((m) => m.action !== last.action) : moves;
  return pool[Math.floor(rand() * pool.length) % pool.length];
}

/** The pause before the next idle move: 6 to 11 seconds. */
export function idleDelay(rand: () => number = Math.random): number {
  return 6000 + Math.floor(rand() * 5000);
}
