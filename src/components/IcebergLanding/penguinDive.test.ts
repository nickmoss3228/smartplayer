import { describe, expect, it } from 'vitest';
import {
  approach,
  canDive,
  clamp01,
  clearAt,
  easeInOut,
  flightAt,
  headingAngle,
  nearestAngle,
  sinkAt,
  smoothstep,
  springStep,
  throwLift,
  type Spring,
} from './penguinDive';

describe('canDive', () => {
  it('waits for the water to come up the screen', () => {
    expect(canDive(1000, 700, 1300)).toBe(false);
    expect(canDive(1000, 600, 1200)).toBe(true);
  });
  it('does not jump where nobody can see it: the iceberg is already past', () => {
    expect(canDive(1000, -500, 100)).toBe(false);
  });
});

describe('sinkAt', () => {
  it('only ever goes down, stays clear past the texts and is gone at the end', () => {
    for (const height of [300, 600, 1200]) {
      const steps = Array.from({ length: 80 }, (_, i) => sinkAt(i * 0.1, height));
      steps.slice(1).forEach((s, i) => expect(s.depth).toBeGreaterThanOrEqual(steps[i].depth));
      steps.filter((s) => s.depth < 0.85).forEach((s) => expect(clearAt(s.depth)).toBe(1));
      expect(steps.at(-1)!.done).toBe(true);
      expect(clearAt(steps.at(-1)!.depth)).toBe(0);
    }
  });
  it('takes 4 to 6.5 seconds, whatever the height', () => {
    expect(sinkAt(3.9, 100).done).toBe(false);
    expect(sinkAt(4, 100).done).toBe(true);
    expect(sinkAt(6.5, 5000).done).toBe(true);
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
