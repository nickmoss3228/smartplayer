import type { MascotAction, MascotExpression } from '../Mascot/mascotClips';

/**
 * The penguin's dive down the landing, as plain functions of what is on screen
 * (DivingPenguin.tsx measures, these decide), so the beats can be tested
 * without a browser:
 *
 * - perch: on the tip of the hero's iceberg, while the waterline is still low on screen;
 * - swim:  under water, beside the four layers and up the steps' rope;
 * - away:  swum off before the comics card, gone while the comics, the stories and the rivals talk;
 * - final: on the tip of the last iceberg, by the final button.
 *
 * Scrolling back runs the same beats backwards.
 */
export type DivePhase = 'perch' | 'swim' | 'away' | 'final';

/**
 * Penguin height in its canvas, in px (the page scales the box from there);
 * the box is BOX times that, room to turn and spread its flippers. Here and
 * not in the 3D scene, so the page can size the box without loading three.js.
 */
export const BASE_H = 130;
export const BOX = 1.5;

export interface DiveMetrics {
  /** Viewport height. */
  vh: number;
  /** Where the hero iceberg's waterline is on screen (px from the top of the viewport). */
  waterline: number;
  /** Top of the steps' comics card: the penguin leaves before it. */
  surface: number;
  /** Top of the final iceberg's stage. */
  finalTop: number;
}

/** The line, as a share of the viewport height, where each beat changes. */
export const LINES = { dive: 0.6, surface: 0.75, final: 0.8 } as const;

export function phaseAt({ vh, waterline, surface, finalTop }: DiveMetrics): DivePhase {
  if (finalTop < vh * LINES.final) return 'final';
  if (waterline > vh * LINES.dive) return 'perch';
  if (surface > vh * LINES.surface) return 'swim';
  return 'away';
}

/**
 * Where it wanders while swimming, as -1..1 on each axis of its area: two
 * sines per axis at unrelated periods (seconds), so the path never visibly
 * repeats and it never parks in one spot. Slow enough to read as idle
 * swimming, not darting: about one crossing of its area every 6 s.
 */
export const ROAM = { x: [13, 5.3], y: [7.7, 3.9] } as const;

export function roam(t: number): Point {
  const TAU = Math.PI * 2;
  return {
    x: 0.72 * Math.sin((TAU * t) / ROAM.x[0]) + 0.28 * Math.sin((TAU * t) / ROAM.x[1] + 1.1),
    y: 0.65 * Math.sin((TAU * t) / ROAM.y[0] + 2) + 0.35 * Math.sin((TAU * t) / ROAM.y[1] + 0.4),
  };
}

/**
 * Its turn while swimming (it always faces the reader), in radians
 * counter-clockwise from head-up: it points its head the way it moves
 * through the water (vx, vy in px/s, screen axes: its own swimming plus the
 * scroll, which carries the water past it). Steep moves are flattened
 * (`steep`) and pulled a little towards the side it last swam to (`side`),
 * so going straight down it tips head-down at about 0.83π instead of
 * standing on its head; under `still` px/s it keeps its last aim.
 */
export const AIM = { still: 25, steep: 0.6, side: 0.35 } as const;

export function swimAim(vx: number, vy: number, facing: 1 | -1, prev: number): number {
  const speed = Math.hypot(vx, vy);
  if (speed < AIM.still) return prev;
  return headingAngle(vx + facing * AIM.side * speed, vy * AIM.steep);
}

/** How fast it beats its flippers: with the scroll, and twice as hard through "speed". */
export function swimSpeed(velocity: number, zone: number): number {
  const base = 0.8 + Math.min(Math.abs(velocity) / 700, 1.7);
  return zone === 1 ? base * 1.5 : base;
}

/**
 * Its face in each band: zone 0-3 are the four layers (spelling, speed,
 * perception, linking), 4 the steps, -1 none of them.
 */
export function expressionFor(zone: number): MascotExpression {
  return (['mischievous', 'crazy', 'surprised', 'happy', 'excited'] as const)[zone] ?? 'neutral';
}

/** What it does once it has arrived in a beat. */
export const SETTLED: Record<DivePhase, MascotAction> = {
  // sat on the hero iceberg's sharp tip, legs over the front
  perch: 'sit',
  swim: 'swim',
  away: 'idle',
  final: 'wave',
};

export interface Move {
  /**
   * flight: a thrown arc through the air, from where it is to where the beat
   * is (or to the water's edge, for a dive); spring: it swims there.
   */
  kind: 'flight' | 'spring';
  /** Seconds it stays put first, gathering itself (the clip's crouch). */
  hold: number;
  /** Seconds in the air. */
  duration: number;
  /** How high the arc tops out above the higher of its two ends, in penguin heights. */
  arc: number;
  /** The clip during the move. */
  action: MascotAction;
  expression: MascotExpression;
  /** Splash where it goes into the water, or where it comes out. */
  splash: 'in' | 'out' | null;
  /** Seconds it coasts under water after a dive, still streamlined, before it starts to swim. */
  glide: number;
}

/** How it gets from one beat to the next. */
export function moveFor(from: DivePhase, to: DivePhase): Move {
  const flight = { kind: 'flight', hold: 0, glide: 0, splash: null } as const;
  if (from === 'perch' && (to === 'swim' || to === 'away')) {
    // crouch on the tip, spring up and over, in head first, coast down
    return { ...flight, hold: 0.22, duration: 0.7, arc: 0.45, action: 'dive', expression: 'excited', splash: 'in', glide: 1.2 };
  }
  if (from === 'swim' && to === 'perch') {
    // scrolled back to the top: out of the water and back onto the hero's tip
    return { ...flight, duration: 0.8, arc: 0.4, action: 'swim', expression: 'happy', splash: 'out' };
  }
  if (to === 'swim' || (from === 'swim' && to === 'away')) {
    // swims in from the side, or off it (up and away before the comics card)
    return { kind: 'spring', hold: 0, duration: 0, arc: 0, action: 'swim', expression: to === 'swim' ? 'excited' : 'happy', splash: null, glide: 0 };
  }
  // hops in onto the last iceberg, back onto the first, or off the side
  return { ...flight, duration: 0.9, arc: to === 'final' ? 0.6 : 0.45, action: 'happy', expression: 'happy' };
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

/**
 * How much of a starting-speed mismatch is still in a throw at `u`, and its
 * rate: u(1-u)², which leaves at full rate and has faded out, still and
 * flat, by the landing. A throw that starts from a swimmer already on the
 * move adds `mismatch * seconds * blend(u)` to its path, so it carries on
 * smoothly into the arc instead of jolting, and still lands on the spot.
 */
export const blend = (u: number) => ({ at: u * (1 - u) ** 2, rate: (1 - u) * (1 - 3 * u) });

/** The roll that points its head along a velocity (screen axes), in swimRoll's terms. */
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
