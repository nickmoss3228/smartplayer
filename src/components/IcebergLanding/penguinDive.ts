/**
 * The penguin's one dive off the hero's iceberg, as plain functions
 * (DivingPenguin.tsx draws them), so it can be tested without a browser. It runs
 * once, on its own clock: the scroll has no say in it. All of it is in the
 * iceberg's own coordinates.
 */

/**
 * Penguin height in its canvas, in px (the page scales the box from there);
 * the box is BOX times that, room to turn and spread its flippers. Here and
 * not in the 3D scene, so the page can size the box without loading three.js.
 */
export const BASE_H = 130;
export const BOX = 1.5;

/**
 * The jump: seconds it crouches on the tip (`hold`) and is in the air (`air`), how
 * high the arc tops out above the tip in penguin heights (`arc`), and seconds it
 * coasts in the water, still streamlined, before it swims (`glide`).
 */
export const JUMP = { hold: 0.22, air: 0.7, arc: 0.45, glide: 1.2 } as const;

/** The way down: px a second, within so many seconds whatever the iceberg's height; it fades over `fade` of the depth. */
export const SINK = { speed: 135, seconds: [4, 6.5], from: 0.04, to: 0.97, fade: [0.86, 0.95] } as const;

/** When it jumps: the waterline has come up to `line` of the screen and there is still water to see under it. */
export const START = { line: 0.6, water: 0.35 } as const;

export function canDive(vh: number, waterline: number, bottom: number): boolean {
  return waterline <= vh * START.line && bottom >= vh * START.water;
}

/** How clearly it shows at a depth: clear past the last of the texts, gone just above the bottom. */
export const clearAt = (depth: number) => 1 - smoothstep(SINK.fade[0], SINK.fade[1], depth);

/** `t` seconds after it went in: how deep it should be by now, 0 the surface and 1 the iceberg's bottom edge. */
export function sinkAt(t: number, height: number): { depth: number; done: boolean } {
  const seconds = Math.min(SINK.seconds[1], Math.max(SINK.seconds[0], height / SINK.speed));
  const u = clamp01(t / seconds);
  const depth = SINK.from + (SINK.to - SINK.from) * u;
  return { depth, done: u >= 1 };
}

export interface Point {
  x: number;
  y: number;
}

/**
 * A thrown arc from `a` to `b` (screen axes: y grows downwards), `u` going
 * 0 -> 1 evenly in time, so it slows to the top and speeds up falling, like
 * a real throw. Returns where it is and its velocity per unit of `u`
 * (divide by the flight's seconds for px/s).
 */
export function flightAt(a: Point, b: Point, lift: number, u: number) {
  return {
    x: a.x + (b.x - a.x) * u,
    y: a.y + (b.y - a.y) * u - 4 * lift * u * (1 - u),
    vx: b.x - a.x,
    vy: b.y - a.y - 4 * lift * (1 - 2 * u),
  };
}

/**
 * The `lift` for flightAt that makes the arc top out `rise` px above the
 * higher of its two ends (a plain lift is measured from the straight line,
 * and a long drop would swallow it: the penguin would never go up at all).
 * `dy` is the drop from start to end, either sign.
 */
export function throwLift(dy: number, rise: number): number {
  const d = Math.abs(dy);
  const r = Math.max(0, rise);
  return (d + 2 * r + 2 * Math.sqrt(r * (d + r))) / 4;
}

/** The roll that points its head along a velocity (screen axes). */
export const headingAngle = (vx: number, vy: number) => Math.atan2(-vx, -vy);

/** `target`, plus or minus whole turns, as close as possible to `current`: so it turns the short way. */
export function nearestAngle(target: number, current: number): number {
  const TAU = Math.PI * 2;
  return target + TAU * Math.round((current - target) / TAU);
}

export interface Spring {
  pos: number;
  vel: number;
}

/**
 * One step of a damped spring pulling `s` towards `target`, which itself moves
 * at `targetVel` (followed without lag). zeta 1 settles without overshooting;
 * below 1 it swings past once or twice. Small sub-steps keep it steady at low
 * frame rates.
 */
export function springStep(s: Spring, target: number, targetVel: number, omega: number, zeta: number, dt: number) {
  const steps = Math.max(1, Math.ceil(dt / (1 / 120)));
  const h = dt / steps;
  for (let i = 0; i < steps; i++) {
    const acc = omega * omega * (target - s.pos) + 2 * zeta * omega * (targetVel - s.vel);
    s.vel += acc * h;
    s.pos += s.vel * h;
    target += targetVel * h;
  }
}

/** Eases `from` towards `to` at `rate` per second, the same at any frame rate. */
export const approach = (from: number, to: number, rate: number, dt: number) => from + (to - from) * (1 - Math.exp(-rate * dt));

export const clamp01 = (t: number) => Math.min(1, Math.max(0, t));
export const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
export const smoothstep = (a: number, b: number, t: number) => {
  const x = clamp01((t - a) / (b - a));
  return x * x * (3 - 2 * x);
};
