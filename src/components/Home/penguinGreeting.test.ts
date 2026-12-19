import { describe, expect, it } from 'vitest';
import { HAPPY_ROUTINES, IDLE_MOVES, MISSED_AFTER, ROUTINES, SAD_ROUTINES, breathFor, greetingMove, idleDelay, isSad, moodOf, nextMove, nextRoutine, pickGreeting, type Mood } from './penguinGreeting';
import { ACTIONS, EXPRESSIONS, ONE_SHOT } from '../Mascot/mascotClips';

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

describe('the card show', () => {
  it('never plays the same routine twice running', () => {
    for (const routines of Object.values(ROUTINES)) {
      for (const last of routines) {
        for (const r of [0, 0.3, 0.6, 0.9999]) expect(nextRoutine(routines, last, () => r)).not.toBe(last);
      }
    }
  });

  it('uses only clips the model has, one-shots marked as such', () => {
    const breaths = (Object.keys(ROUTINES) as Mood[]).map(breathFor);
    for (const beat of [...Object.values(ROUTINES).flat(2), ...breaths]) {
      expect(ACTIONS).toContain(beat.action);
      expect(EXPRESSIONS).toContain(beat.expression);
      expect(Boolean(beat.once)).toBe(ONE_SHOT.has(beat.action));
      expect(beat.ms).toBeGreaterThan(0);
    }
  });

  it('brings him back from a close-up within the same routine', () => {
    for (const routine of Object.values(ROUTINES).flat()) {
      const spots = routine.map((b) => b.spot).filter(Boolean);
      if (spots.includes('close')) expect(spots[spots.length - 1]).toBe('home');
    }
  });
});

describe('his mood', () => {
  it('comes from the fridge and the treats', () => {
    expect(moodOf(null)).toBe('calm');
    expect(moodOf({ hungry: true, daysOfMilk: 0, treat: true })).toBe('hungry');
    expect(moodOf({ hungry: false, daysOfMilk: 2, treat: true })).toBe('low');
    expect(moodOf({ hungry: false, daysOfMilk: 3, treat: true })).toBe('treat');
    expect(moodOf({ hungry: false, daysOfMilk: 3, treat: false })).toBe('happy');
    expect(moodOf({ hungry: false, daysOfMilk: 9 })).toBe('happy');
  });

  it('is sad only when the milk is low or out', () => {
    expect((['hungry', 'low'] as Mood[]).every(isSad)).toBe(true);
    expect((['treat', 'happy', 'calm'] as Mood[]).some(isSad)).toBe(false);
  });

  it('has a show of its own for every mood', () => {
    expect(ROUTINES.happy).toBe(HAPPY_ROUTINES);
    expect(ROUTINES.hungry).toBe(SAD_ROUTINES);
    expect(new Set(Object.values(ROUTINES)).size).toBe(5);
    for (const routines of Object.values(ROUTINES)) expect(routines.length).toBeGreaterThan(1);
  });

  it('cries only when hungry', () => {
    for (const mood of ['treat', 'happy', 'low', 'calm'] as Mood[]) {
      for (const beat of ROUTINES[mood].flat()) expect(beat.expression).not.toBe('crying');
    }
  });
});
