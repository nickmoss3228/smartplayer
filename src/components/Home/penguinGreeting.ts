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

/** The next move, never the same one twice in a row. `rand` is Math.random, injectable for tests. */
export function nextMove(moves: readonly Move[], last: Move | null, rand: () => number = Math.random): Move {
  const pool = moves.length > 1 && last ? moves.filter((m) => m.action !== last.action) : moves;
  return pool[Math.floor(rand() * pool.length) % pool.length];
}

/** The pause before the next idle move: 6 to 11 seconds. */
export function idleDelay(rand: () => number = Math.random): number {
  return 6000 + Math.floor(rand() * 5000);
}
