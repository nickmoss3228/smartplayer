import { describe, expect, it } from 'vitest';
import {
  SETTLED,
  approach,
  blend,
  clamp01,
  easeInOut,
  expressionFor,
  flightAt,
  headingAngle,
  moveFor,
  nearestAngle,
  phaseAt,
  smoothstep,
  springStep,
  roam,
  swimAim,
  AIM,
  swimSpeed,
  throwLift,
  type DiveMetrics,
  type DivePhase,
  type Spring,
} from './penguinDive';

const VH = 1000;
const metrics = (over: Partial<DiveMetrics> = {}): DiveMetrics => ({
  vh: VH,
  waterline: 900,
  surface: 2000,
  finalTop: 5000,
  ...over,
});

describe('phaseAt', () => {
  it('perches while the waterline is below 60% of the viewport', () => {
    expect(phaseAt(metrics({ waterline: 601 }))).toBe('perch');
    expect(phaseAt(metrics({ waterline: 900 }))).toBe('perch');
  });

  it('swims once the waterline is at or above 60% (equal is not perch)', () => {
    expect(phaseAt(metrics({ waterline: 600 }))).toBe('swim');
    expect(phaseAt(metrics({ waterline: 100, surface: 800 }))).toBe('swim');
  });

  it('stays swimming while the comics card is below 75%, away at exactly 75%', () => {
    expect(phaseAt(metrics({ waterline: 100, surface: 751 }))).toBe('swim');
    expect(phaseAt(metrics({ waterline: 100, surface: 750 }))).toBe('away');
    expect(phaseAt(metrics({ waterline: 100, surface: 100 }))).toBe('away');
  });

  it('is final when finalTop is under 80% of the viewport, and that wins', () => {
    expect(phaseAt(metrics({ finalTop: 799 }))).toBe('final');
    expect(phaseAt(metrics({ finalTop: 800 }))).not.toBe('final');
    expect(phaseAt(metrics({ finalTop: 0, waterline: 900, surface: 2000 }))).toBe('final');
    expect(phaseAt(metrics({ finalTop: 100, waterline: 100, surface: 100 }))).toBe('final');
  });
});

describe('roam', () => {
  it('stays within -1..1 on both axes', () => {
    for (let t = 0; t < 600; t += 0.37) {
      const r = roam(t);
      expect(Math.abs(r.x)).toBeLessThanOrEqual(1);
      expect(Math.abs(r.y)).toBeLessThanOrEqual(1);
    }
  });

  it('covers most of its area, so it never parks in one part of it', () => {
    let lo = { x: 1, y: 1 };
    let hi = { x: -1, y: -1 };
    for (let t = 0; t < 120; t += 0.25) {
      const r = roam(t);
      lo = { x: Math.min(lo.x, r.x), y: Math.min(lo.y, r.y) };
      hi = { x: Math.max(hi.x, r.x), y: Math.max(hi.y, r.y) };
    }
    expect(hi.x - lo.x).toBeGreaterThan(1.6);
    expect(hi.y - lo.y).toBeGreaterThan(1.6);
  });

  it('moves gently: never faster than about one area-width every 2 s', () => {
    for (let t = 0; t < 120; t += 0.05) {
      const a = roam(t);
      const b = roam(t + 0.05);
      expect(Math.abs(b.x - a.x) / 0.05).toBeLessThan(1);
      expect(Math.abs(b.y - a.y) / 0.05).toBeLessThan(1.2);
    }
  });
});

describe('swimAim', () => {
  it('points its head the way it swims sideways', () => {
    expect(swimAim(-200, 0, -1, 0)).toBeCloseTo(Math.PI / 2);
    expect(swimAim(200, 0, 1, 0)).toBeCloseTo(-Math.PI / 2);
  });

  it('tips head-down going straight down, but not onto its head, leaning to the side it faces', () => {
    const left = swimAim(0, 300, -1, 0);
    expect(left).toBeGreaterThan(Math.PI * 0.75);
    expect(left).toBeLessThan(Math.PI * 0.9);
    const right = swimAim(0, 300, 1, 0);
    expect(right).toBeLessThan(-Math.PI * 0.75);
    expect(right).toBeGreaterThan(-Math.PI * 0.9);
  });

  it('tips head-up going straight up', () => {
    const a = swimAim(0, -300, -1, 0);
    expect(a).toBeGreaterThan(0.1);
    expect(a).toBeLessThan(Math.PI * 0.25);
  });

  it('keeps its last aim when barely moving', () => {
    expect(swimAim(AIM.still - 1, 0, 1, 1.23)).toBe(1.23);
    expect(swimAim(0, 0, -1, -0.5)).toBe(-0.5);
  });
});

describe('swimSpeed', () => {
  it('starts at 0.8 when still and grows with |velocity|', () => {
    expect(swimSpeed(0, 0)).toBeCloseTo(0.8);
    expect(swimSpeed(350, 0)).toBeCloseTo(1.3);
    expect(swimSpeed(350, 0)).toBeGreaterThan(swimSpeed(100, 0));
  });

  it('is capped at 0.8 + 1.7', () => {
    expect(swimSpeed(1e6, 0)).toBeCloseTo(2.5);
    expect(swimSpeed(1e6, 0)).toBe(swimSpeed(5e5, 0));
  });

  it('is 1.5 times faster in zone 1 only', () => {
    expect(swimSpeed(300, 1)).toBeCloseTo(swimSpeed(300, 0) * 1.5);
    expect(swimSpeed(300, 2)).toBe(swimSpeed(300, 0));
    expect(swimSpeed(1e6, 1)).toBeCloseTo(2.5 * 1.5);
  });

  it('is symmetric in the sign of velocity', () => {
    expect(swimSpeed(-420, 0)).toBe(swimSpeed(420, 0));
    expect(swimSpeed(-420, 1)).toBe(swimSpeed(420, 1));
  });
});

describe('expressionFor', () => {
  it('maps the zones to faces', () => {
    expect([0, 1, 2, 3, 4].map(expressionFor)).toEqual([
      'mischievous',
      'crazy',
      'surprised',
      'happy',
      'excited',
    ]);
  });

  it('is neutral outside the zones', () => {
    expect(expressionFor(-1)).toBe('neutral');
    expect(expressionFor(7)).toBe('neutral');
  });
});

describe('moveFor', () => {
  const all: DivePhase[] = ['perch', 'swim', 'away', 'final'];

  it('dives from perch to swim: a flight with a hold, a splash in and a glide', () => {
    const m = moveFor('perch', 'swim');
    expect(m.kind).toBe('flight');
    expect(m.action).toBe('dive');
    expect(m.hold).toBeGreaterThan(0);
    expect(m.splash).toBe('in');
    expect(m.glide).toBeGreaterThan(0);
  });

  it('dives the same way when scrolled from perch straight to away', () => {
    const m = moveFor('perch', 'away');
    expect(m.kind).toBe('flight');
    expect(m.action).toBe('dive');
    expect(m.hold).toBeGreaterThan(0);
    expect(m.splash).toBe('in');
    expect(m.glide).toBeGreaterThan(0);
  });

  it('leaps out with a splash from swim back onto the perch', () => {
    const m = moveFor('swim', 'perch');
    expect(m.kind).toBe('flight');
    expect(m.splash).toBe('out');
    expect(m.glide).toBe(0);
  });

  it('swims off, without a flight or a splash, from swim to away', () => {
    const m = moveFor('swim', 'away');
    expect(m.kind).toBe('spring');
    expect(m.action).toBe('swim');
    expect(m.splash).toBeNull();
  });

  it('springs from away or final back into swim, without a flight', () => {
    for (const from of ['away', 'final'] as const) {
      const m = moveFor(from, 'swim');
      expect(m.kind).toBe('spring');
      expect(m.arc).toBe(0);
      expect(m.splash).toBeNull();
    }
  });

  it('goes to final as a flight with the largest arc among the hops', () => {
    for (const from of ['perch', 'swim', 'away'] as const) {
      const m = moveFor(from, 'final');
      expect(m.kind).toBe('flight');
      expect(m.splash).toBeNull();
    }
    const finalArc = moveFor('swim', 'final').arc;
    for (const from of ['perch', 'swim', 'away'] as const) {
      expect(moveFor(from, 'final').arc).toBe(finalArc);
    }
    for (const from of all) {
      for (const to of all) {
        const m = moveFor(from, to);
        if (m.action === 'happy') expect(finalArc).toBeGreaterThanOrEqual(m.arc);
      }
    }
  });

  it('only the dive has a hold or a glide', () => {
    for (const from of all) {
      for (const to of all) {
        const m = moveFor(from, to);
        const dive = from === 'perch' && (to === 'swim' || to === 'away');
        expect(m.hold > 0).toBe(dive);
        expect(m.glide > 0).toBe(dive);
      }
    }
  });

  it('flights take some time and springs take none', () => {
    for (const from of all) {
      for (const to of all) {
        const m = moveFor(from, to);
        if (m.kind === 'flight') expect(m.duration).toBeGreaterThan(0);
        else expect(m.duration).toBe(0);
      }
    }
  });
});

describe('SETTLED', () => {
  it('holds the resting action of each beat', () => {
    expect(SETTLED).toEqual({ perch: 'sit', swim: 'swim', away: 'idle', final: 'wave' });
  });
});

describe('helpers', () => {
  it('easeInOut runs 0 to 1, passes 0.5, and never decreases', () => {
    expect(easeInOut(0)).toBe(0);
    expect(easeInOut(1)).toBe(1);
    expect(easeInOut(0.5)).toBeCloseTo(0.5);
    let prev = -Infinity;
    for (let i = 0; i <= 100; i++) {
      const v = easeInOut(i / 100);
      expect(v).toBeGreaterThanOrEqual(prev);
      prev = v;
    }
  });

  it('smoothstep clamps outside [a, b] and eases inside', () => {
    expect(smoothstep(2, 4, 1)).toBe(0);
    expect(smoothstep(2, 4, 2)).toBe(0);
    expect(smoothstep(2, 4, 4)).toBe(1);
    expect(smoothstep(2, 4, 9)).toBe(1);
    expect(smoothstep(2, 4, 3)).toBeCloseTo(0.5);
  });

  it('clamp01 clamps to [0, 1]', () => {
    expect(clamp01(-5)).toBe(0);
    expect(clamp01(0.3)).toBe(0.3);
    expect(clamp01(5)).toBe(1);
  });
});

describe('flightAt', () => {
  const a = { x: 10, y: 200 };
  const b = { x: 110, y: 50 };
  const lift = 40;

  it('starts at a and ends at b', () => {
    const s = flightAt(a, b, lift, 0);
    expect(s.x).toBeCloseTo(a.x);
    expect(s.y).toBeCloseTo(a.y);
    const e = flightAt(a, b, lift, 1);
    expect(e.x).toBeCloseTo(b.x);
    expect(e.y).toBeCloseTo(b.y);
  });

  it('is `lift` above the midpoint halfway (y grows downwards)', () => {
    const m = flightAt(a, b, lift, 0.5);
    expect(m.x).toBeCloseTo((a.x + b.x) / 2);
    expect(m.y).toBeCloseTo((a.y + b.y) / 2 - lift);
  });

  it('has a constant vx, and vy equals b.y - a.y at the top of the arc', () => {
    for (const u of [0, 0.25, 0.5, 0.9, 1]) {
      expect(flightAt(a, b, lift, u).vx).toBeCloseTo(b.x - a.x);
    }
    expect(flightAt(a, b, lift, 0.5).vy).toBeCloseTo(b.y - a.y);
  });

  it('has a velocity matching the numeric derivative of the position', () => {
    const e = 1e-5;
    for (const u of [0.1, 0.3, 0.5, 0.7, 0.95]) {
      const p = flightAt(a, b, lift, u + e);
      const q = flightAt(a, b, lift, u - e);
      const v = flightAt(a, b, lift, u);
      expect(v.vx).toBeCloseTo((p.x - q.x) / (2 * e), 3);
      expect(v.vy).toBeCloseTo((p.y - q.y) / (2 * e), 3);
    }
  });
});

describe('headingAngle', () => {
  it('points the head along the velocity', () => {
    expect(headingAngle(0, -1)).toBeCloseTo(0);
    expect(headingAngle(1, 0)).toBeCloseTo(-Math.PI / 2);
    expect(Math.abs(headingAngle(0, 1))).toBeCloseTo(Math.PI);
    expect(headingAngle(-1, 0)).toBeCloseTo(Math.PI / 2);
  });
});

describe('nearestAngle', () => {
  it('returns the target plus whole turns, within π of current', () => {
    expect(nearestAngle(Math.PI / 2, -Math.PI)).toBeCloseTo((-3 * Math.PI) / 2);
    expect(nearestAngle(0.1, 0)).toBeCloseTo(0.1);
    for (const [t, c] of [[1, 20], [-2, 15], [3, -9], [0.5, 100]]) {
      const r = nearestAngle(t, c);
      expect(Math.abs(r - c)).toBeLessThanOrEqual(Math.PI + 1e-9);
      const turns = (r - t) / (2 * Math.PI);
      expect(turns).toBeCloseTo(Math.round(turns));
    }
  });
});

describe('springStep', () => {
  const run = (s: Spring, seconds: number, dt: number, target: (t: number) => number, targetVel: number, omega: number, zeta: number) => {
    let max = -Infinity;
    let min = Infinity;
    for (let t = 0; t < seconds; t += dt) {
      springStep(s, target(t + dt), targetVel, omega, zeta, dt);
      max = Math.max(max, s.pos);
      min = Math.min(min, s.pos);
    }
    return { max, min };
  };

  it('settles on a still target without overshooting at zeta 1', () => {
    const s = { pos: 0, vel: 0 };
    const { max } = run(s, 3, 1 / 60, () => 1, 0, 12, 1);
    expect(max).toBeLessThanOrEqual(1 + 1e-6);
    expect(s.pos).toBeCloseTo(1, 3);
    expect(s.vel).toBeCloseTo(0, 3);
  });

  it('swings past the target and comes back when underdamped', () => {
    const s = { pos: 0, vel: 30 };
    const { max, min } = run(s, 5, 1 / 60, () => 0, 0, 10, 0.3);
    expect(max).toBeGreaterThan(0.5);
    expect(min).toBeLessThan(-0.1);
    expect(s.pos).toBeCloseTo(0, 2);
  });

  it('tracks a target moving at constant speed with no lag', () => {
    const speed = 50;
    const s = { pos: 0, vel: 0 };
    let t = 0;
    for (; t < 4; t += 1 / 60) springStep(s, speed * t, speed, 12, 1, 1 / 60);
    expect(s.pos).toBeCloseTo(speed * t, 1);
    expect(s.vel).toBeCloseTo(speed, 1);
  });

  it('gives about the same for one step of 0.1 as ten of 0.01', () => {
    const one = { pos: 0, vel: 5 };
    springStep(one, 1, 0, 8, 0.6, 0.1);
    const ten = { pos: 0, vel: 5 };
    for (let i = 0; i < 10; i++) springStep(ten, 1, 0, 8, 0.6, 0.01);
    expect(one.pos).toBeCloseTo(ten.pos, 1);
    expect(one.vel).toBeCloseTo(ten.vel, 0);
  });
});

describe('approach', () => {
  it('is frame-rate independent: two steps of dt/2 equal one of dt', () => {
    const one = approach(0, 10, 3, 0.2);
    const two = approach(approach(0, 10, 3, 0.1), 10, 3, 0.1);
    expect(two).toBeCloseTo(one, 10);
  });

  it('never overshoots, from either side, even with a huge step', () => {
    expect(approach(0, 10, 5, 100)).toBeLessThanOrEqual(10);
    expect(approach(0, 10, 5, 0.1)).toBeLessThan(10);
    expect(approach(0, 10, 5, 0.1)).toBeGreaterThan(0);
    expect(approach(10, 0, 5, 100)).toBeGreaterThanOrEqual(0);
    expect(approach(4, 4, 5, 1)).toBe(4);
  });
});

describe('throwLift', () => {
  it('tops the arc out `rise` above the higher end, for drops of either sign and none', () => {
    for (const dy of [300, 80, 0, -80, -300]) {
      for (const rise of [0, 20, 150]) {
        const a = { x: 0, y: 500 };
        const b = { x: 200, y: 500 + dy };
        const lift = throwLift(dy, rise);
        let min = Infinity;
        for (let i = 0; i <= 20000; i++) min = Math.min(min, flightAt(a, b, lift, i / 20000).y);
        const want = Math.min(a.y, b.y) - rise;
        expect(Math.abs(min - want)).toBeLessThanOrEqual(1e-6 * Math.max(1, Math.abs(want)) + 1e-3);
      }
    }
  });

  it('is 0 for no rise and no drop', () => {
    expect(throwLift(0, 0)).toBe(0);
  });
});

describe('blend', () => {
  it('leaves at full rate and has faded out, flat, by the landing', () => {
    expect(blend(0)).toEqual({ at: 0, rate: 1 });
    expect(blend(1).at).toBe(0);
    expect(blend(1).rate).toBeCloseTo(0, 10);
  });

  it('has a rate matching the numeric derivative of `at`', () => {
    const h = 1e-6;
    for (const u of [0.1, 0.33, 0.5, 0.8]) {
      expect(blend(u).rate).toBeCloseTo((blend(u + h).at - blend(u - h).at) / (2 * h), 5);
    }
  });
});
