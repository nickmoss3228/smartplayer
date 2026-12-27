// How Santa moves in each job. All points are in his own space: feet at 0, he looks along +z.
import type { P3 } from "./geometry";
import type { ActionId } from "./tasks";

export interface Pose {
  sit: number;
  lie: number;
  /** Sideways lean, extra height, extra turn, one leg forward. */
  lean: number;
  up: number;
  spin: number;
  kick: number;
  /** Where each hand reaches (+x hand first); null: it hangs. */
  hands: [P3 | null, P3 | null];
  /** Nod (down is positive), turn, tilt. */
  head: P3;
  shut: boolean;
  /** Where the thing held in both hands is. */
  prop: P3;
}
export const newPose = (): Pose => ({ sit: 0, lie: 0, lean: 0, up: 0, spin: 0, kick: 0, hands: [null, null], head: [0, 0, 0], shut: false, prop: [0, 1.3, 1] });

const { sin, abs, PI, max, min } = Math;
const mix = (a: P3, b: P3, k: number): P3 => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
/** 0 to 1 and back, staying a while at each end. */
export const visit = (t: number, period: number) => min(1, max(0, 0.5 - 0.95 * Math.cos((t / period) * PI * 2)));

const MOUTH: P3 = [0.04, 2.06, 0.66];

export function pose(id: ActionId, t: number, p: Pose): Pose {
  Object.assign(p, newPose());
  switch (id) {
    case "cook": {
      const toss = max(0, sin(t * 3.6));
      p.hands = [[0.4, 1.18 + 0.14 * toss, 1], [-0.5 + 0.08 * sin(t * 5), 1.45, 0.95]];
      p.head = [0.22 - 0.25 * toss, 0.1, 0];
      break;
    }
    case "breakfast": {
      const k = visit(t, 2.6);
      p.sit = 1;
      p.hands = [mix([0.3, 1.05, 1.1], MOUTH, k), [-0.55, 1.05, 1]];
      p.head = [0.24 * (1 - k), 0, 0.04 * sin(t * 9) * k];
      break;
    }
    case "water": {
      const k = visit(t + 1.6, 4.2);
      p.hands = [mix([0.45, 1.5, 0.95], MOUTH, k), null];
      p.head = [-0.3 * k, 0, 0];
      break;
    }
    case "tv": {
      const k = visit(t, 3.2);
      p.sit = 1;
      p.hands = [mix([0.12, 1.25, 1], MOUTH, k), [-0.3, 1.12, 0.95]];
      p.head = [0, 0.25, 0.05 * sin(t * 1.4)];
      p.up = abs(sin(t * 12)) * 0.03 * (t % 5 > 3.8 ? 1 : 0); // a laugh now and then
      break;
    }
    case "games": {
      const steer = sin(t * 2.3) * 0.6 + sin(t * 5.1) * 0.4;
      p.sit = 1;
      p.prop = [steer * 0.12, 1.36 + 0.05 * sin(t * 6), 1.02];
      p.hands = [[0.24 + steer * 0.12, 1.36 - steer * 0.08, 0.95], [-0.24 + steer * 0.12, 1.36 + steer * 0.08, 0.95]];
      p.lean = -steer * 0.13;
      p.head = [0.05, 0.25, -steer * 0.12];
      break;
    }
    case "book":
      p.sit = 1;
      p.prop = [0, 1.42, 1];
      p.hands = [[0.42, 1.38, 0.95], [-0.42, 1.38, 0.95]];
      p.head = [0.3, 0.22 - 0.44 * ((t / 2.4) % 1), 0];
      break;
    case "karaoke": {
      const beat = sin(t * 4.2);
      p.hands = [[0.06, 1.98, 0.72], [-1.2, 1.9 + 0.5 * sin(t * 2.1), 0.5]];
      p.lean = 0.09 * beat;
      p.up = 0.05 * abs(beat);
      p.head = [-0.16 + 0.08 * sin(t * 8.4), 0.12 * beat, 0.1 * beat];
      break;
    }
    case "sleep":
      p.lie = 1;
      p.shut = true;
      p.head = [0.1, 0.5, 0];
      p.up = 0.03 * sin(t * 1.6);
      break;
    case "dance": {
      const b = sin(t * 5.2);
      const round = (t % 6) / 6;
      p.spin = round > 0.7 ? ((round - 0.7) / 0.3) * PI * 2 : 0.25 * b;
      p.up = 0.13 * abs(b);
      p.lean = 0.12 * b;
      p.kick = 0.4 * b;
      p.hands = [[1.2, 1.9 + 0.6 * b, 0.45], [-1.2, 1.9 - 0.6 * b, 0.45]];
      p.head = [0, 0, 0.15 * b];
      break;
    }
    case "shower":
      p.hands = [[0.1 + 0.25 * sin(t * 5), 1.35 + 0.2 * sin(t * 2.5), 1], [-0.75, 2.5, 0.25 + 0.15 * sin(t * 7)]];
      p.lean = 0.05 * sin(t * 2.5);
      p.head = [-0.12, 0, 0.1 * sin(t * 2.5)];
      p.shut = t % 4 > 2;
      break;
    case "teeth":
      p.hands = [[0.12 + 0.07 * sin(t * 17), 2.02, 0.72], [-0.5, 1.35, 0.95]];
      p.head = [-0.08, 0.05 * sin(t * 17), 0.07 * sin(t * 2)];
      break;
    case "fishing": {
      const bite = max(0, sin(((t % 5) - 3.4) * 2.2)) * (t % 5 > 3.4 && t % 5 < 4.83 ? 1 : 0);
      p.sit = 1;
      p.hands = [[0.2, 1.3 + 0.35 * bite, 1], [-0.12, 1.15 + 0.3 * bite, 1]];
      p.head = [0.1 - 0.3 * bite, 0, 0.04 * sin(t)];
      break;
    }
  }
  return p;
}
/** 0..1: how high the fish has leapt out of the bath; the rod goes up at the same time. */
export const leap = (t: number) => (t % 5 > 3.4 && t % 5 < 4.83 ? sin(((t % 5) - 3.4) * 2.2) : 0);
/** Seconds into the job he is doing: things in his hands keep time with him. */
export const beat = { t: 0 };
