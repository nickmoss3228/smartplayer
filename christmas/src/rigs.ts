import type { Outline, P3 } from "./geometry";
import type { Who } from "./words";

/** Measurements of one character. Clothes are cut from these numbers. Feet stand on y = 0. */
export interface Rig {
  /** Bare body, bottom to neck. */
  body: Outline;
  /** What the clothes follow (the snowman's is smoother than his three balls). */
  cut: Outline;
  /** Front-to-back flattening. */
  depth: number;
  waist: number;
  sweaterHem: number;
  jacketHem: number;
  coatHem: number;
  skirtHem: number;
  /** Top edge of sweaters, jackets and coats. */
  collar: number;
  neck: { y: number; r: number };
  /** Where a bow tie or the knot of a scarf sits. */
  tie: P3;
  head: { y: number; r: number };
  /** Brim of a hat, relative to the middle of the head. */
  hat: { y: number; r: number; tilt: number };
  eyes: { x: number; y: number; z: number };
  shoulder: [number, number];
  arm: P3[];
  armR: number;
  sleeveR: number;
  hand: number;
  leg?: { x: number; top: number; r: number };
  foot: { x: number; z: number; s: number };
}

export const RIGS: Record<Who, Rig> = {
  santa: {
    body: [[0.56, 0.42], [0.68, 0.62], [0.95, 0.755], [1.2, 0.74], [1.5, 0.6], [1.76, 0.42], [1.92, 0.26], [2.02, 0.22]],
    cut: [[0.4, 0.74], [0.68, 0.73], [0.95, 0.765], [1.2, 0.745], [1.5, 0.61], [1.76, 0.43], [1.92, 0.3], [2.02, 0.27]],
    depth: 0.92,
    waist: 1.02,
    sweaterHem: 0.8,
    jacketHem: 0.74,
    coatHem: 0.4,
    skirtHem: 0.46,
    collar: 1.93,
    neck: { y: 1.86, r: 0.4 },
    tie: [0, 1.62, 0.62],
    head: { y: 2.34, r: 0.48 },
    hat: { y: 0.17, r: 0.51, tilt: -0.12 },
    eyes: { x: 0.155, y: 0.06, z: 0.43 },
    shoulder: [0.46, 1.62],
    arm: [[0, 0, 0], [0.26, -0.2, 0.02], [0.46, -0.44, 0.06], [0.56, -0.72, 0.12]],
    armR: 0.15,
    sleeveR: 0.175,
    hand: 0.145,
    leg: { x: 0.29, top: 0.78, r: 0.19 },
    foot: { x: 0.3, z: 0.07, s: 1.15 },
  },
  elf: {
    body: [[0.7, 0.2], [0.78, 0.31], [0.94, 0.33], [1.14, 0.275], [1.38, 0.295], [1.52, 0.24], [1.62, 0.13], [1.74, 0.11]],
    cut: [[0.5, 0.36], [0.78, 0.335], [0.94, 0.335], [1.14, 0.29], [1.38, 0.3], [1.52, 0.25], [1.62, 0.17], [1.74, 0.15]],
    depth: 0.86,
    waist: 1.1,
    sweaterHem: 0.88,
    jacketHem: 0.84,
    coatHem: 0.5,
    skirtHem: 0.6,
    collar: 1.62,
    neck: { y: 1.58, r: 0.24 },
    tie: [0, 1.46, 0.29],
    head: { y: 2.08, r: 0.47 },
    hat: { y: 0.17, r: 0.52, tilt: -0.14 },
    eyes: { x: 0.165, y: -0.03, z: 0.43 },
    shoulder: [0.24, 1.44],
    arm: [[0, 0, 0], [0.16, -0.16, 0.01], [0.3, -0.36, 0.04], [0.38, -0.58, 0.09]],
    armR: 0.078,
    sleeveR: 0.1,
    hand: 0.095,
    leg: { x: 0.155, top: 0.86, r: 0.1 },
    foot: { x: 0.16, z: 0.05, s: 0.78 },
  },
  snowman: {
    body: [[0.05, 0.5], [0.66, 0.74]],
    cut: [[0.05, 0.6], [0.35, 0.74], [0.66, 0.775], [0.95, 0.72], [1.2, 0.63], [1.5, 0.575], [1.75, 0.49], [1.9, 0.36], [2.0, 0.3]],
    depth: 0.98,
    waist: 1.14,
    sweaterHem: 0.92,
    jacketHem: 0.86,
    coatHem: 0.42,
    skirtHem: 0.4,
    collar: 1.92,
    neck: { y: 1.9, r: 0.38 },
    tie: [0, 1.76, 0.52],
    head: { y: 2.27, r: 0.45 },
    hat: { y: 0.2, r: 0.44, tilt: -0.1 },
    eyes: { x: 0.15, y: 0.07, z: 0.4 },
    shoulder: [0.42, 1.58],
    arm: [[0, 0, 0], [0.26, -0.1, 0.03], [0.5, -0.06, 0.08], [0.7, 0.14, 0.12]],
    armR: 0.035,
    sleeveR: 0.125,
    hand: 0.12,
    foot: { x: 0.31, z: 0.56, s: 1.05 },
  },
};
