import { describe, expect, it } from 'vitest';
import { IDLE_MOVES, MISSED_AFTER, greetingMove, idleDelay, nextMove, pickGreeting } from './penguinGreeting';

const at = (h: number) => new Date(2026, 11, 9, h, 30);

describe('pickGreeting', () => {
  it('greets by the time of day', () => {
    expect(pickGreeting({ now: at(8), lastSeen: null, hungry: false })).toBe('morning');
    expect(pickGreeting({ now: at(14), lastSeen: null, hungry: false })).toBe('day');
    expect(pickGreeting({ now: at(20), lastSeen: null, hungry: false })).toBe('evening');
    expect(pickGreeting({ now: at(2), lastSeen: null, hungry: false })).toBe('night');
    expect(pickGreeting({ now: at(23), lastSeen: null, hungry: false })).toBe('night');
  });

  it('says he missed them after days away, not after hours', () => {
    const now = at(14);
    expect(pickGreeting({ now, lastSeen: now.getTime() - MISSED_AFTER, hungry: false })).toBe('back');
    expect(pickGreeting({ now, lastSeen: now.getTime() - 60 * 60 * 1000, hungry: false })).toBe('day');
  });

  it('asks to be fed before anything else', () => {
    const now = at(14);
    expect(pickGreeting({ now, lastSeen: now.getTime() - MISSED_AFTER * 2, hungry: true })).toBe('hungry');
  });
});

describe('moves', () => {
  it('waves hello, sadly when hungry, and cheers on a return', () => {
    expect(greetingMove('day').action).toBe('wave');
    expect(greetingMove('hungry')).toEqual({ action: 'wave', expression: 'sad' });
    expect(greetingMove('back').action).toBe('cheer');
  });

  it('never repeats the move just played', () => {
    for (const last of IDLE_MOVES) {
      for (const r of [0, 0.3, 0.6, 0.999]) {
        expect(nextMove(IDLE_MOVES, last, () => r).action).not.toBe(last.action);
      }
    }
  });

  it('pauses 6 to 11 seconds between moves', () => {
    expect(idleDelay(() => 0)).toBe(6000);
    expect(idleDelay(() => 0.9999)).toBeLessThanOrEqual(11000);
  });
});
