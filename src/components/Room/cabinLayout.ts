// The penguin's room, built in 3D: the log cabin, looking at the corner with the
// fireplace, the tree and the window. Units are penguin heights; the
// floor is y = 0, x runs right, z toward the camera (the room is at negative z).

import type { Floor } from './roomGeometry';

const deg = Math.PI / 180;

/** The camera: above his head, tipped down a little, standing back so the room has air round him. */
export const CABIN_CAMERA = { eye: 1.0, vfov: 40, horizon: 0.45 };
/** How far in front of the room's origin the camera stands (further back: more room round him). */
export const CAMERA_Z = 1.3;
/** It slides sideways to follow him, this far either way. */
export const CAMERA_X: readonly [number, number] = [-1.5, 2.6];

export const CEILING = 2.05;
/** The back wall, with the window in it. */
export const BACK_Z = -4.4;
/** The right wall, off the painting's edge (the camera can slide to see it). */
export const RIGHT_X = 3.4;
/** Where the back wall meets the left wall, which comes toward us at an angle. */
export const CORNER: Floor = { x: -0.3, z: BACK_Z };
export const LEFT_ANGLE = 25 * deg;
/** Along the left wall, away from the corner. */
export const LEFT_DIR: Floor = { x: -Math.cos(LEFT_ANGLE), z: Math.sin(LEFT_ANGLE) };
/** Out of the left wall, into the room. */
export const LEFT_NORMAL: Floor = { x: Math.sin(LEFT_ANGLE), z: Math.cos(LEFT_ANGLE) };
/** A point on the floor `s` along the left wall from the corner and `d` out from it. */
export const onLeftWall = (s: number, d = 0): Floor => ({
  x: CORNER.x + LEFT_DIR.x * s + LEFT_NORMAL.x * d,
  z: CORNER.z + LEFT_DIR.z * s + LEFT_NORMAL.z * d,
});

/** The stone fireplace against the left wall, next to the corner. */
export const FIREPLACE = {
  /** Its middle, along the left wall from the corner. */
  s: 0.95,
  hearth: { w: 1.8, d: 0.62, h: 0.09 },
  body: { w: 1.5, d: 0.42, h: 1.12 },
  /** The arched opening: its width, and the height of its straight sides above the hearth. */
  opening: { w: 0.76, side: 0.34 },
  mantel: { y: 1.2, w: 1.78, d: 0.5, h: 0.08 },
  chimney: { w: 1.02, d: 0.34 },
};

/** The arched window in the back wall. */
export const WINDOW = {
  x: 1.3,
  /** The glass: its width, its sill and where the arch starts (the arch is a flat half ellipse, `rise` high). */
  w: 2.4,
  sill: 0.46,
  spring: 1.4,
  rise: 0.6,
  frame: 0.09,
  /** The window seat built in under it. */
  seat: { w: 1.44, h: 0.42, d: 0.32 },
};

/** The wall lamps either side of the window. */
export const LAMPS: readonly { x: number; y: number }[] = [
  // the left one gave way to the Christmas tree in the corner
  { x: 2.95, y: 1.35 },
];

/** Upright posts on the back wall. */
export const POSTS: readonly number[] = [CORNER.x + 0.06, 2.75, RIGHT_X - 0.06];

/** Ceiling beams, running from the back wall toward us. */
export const BEAMS: readonly number[] = [-1.3, 0.55, 2.45];

/** The framed picture, along the left wall between the corner and the chimney. */
export const PICTURE = { s: 0.22, y: 1.5, w: 0.3, h: 0.38 };

export const RUG = { x: 0.2, z: -3.05, r: 0.95 };
/** The small mat that lies there before the rug does. */
export const MAT = { x: 0.2, z: -2.95, r: 0.55 };

/** Where he can be: clear of the walls, the hearth and the window seat. */
export const WALK: readonly Floor[] = (() => {
  const { s, hearth } = FIREPLACE;
  const front = -2.0; // leaves a lane in front of the armchair (its keep-out zone reaches -2.2)
  const pad = 0.3;
  const a = onLeftWall(s - hearth.w / 2 - 0.05, hearth.d + pad);
  const b = onLeftWall(s + hearth.w / 2 + 0.05, hearth.d + pad);
  const c = onLeftWall(s + hearth.w / 2 + 0.25, pad);
  // where the left wall's margin reaches the front edge
  const t = (front - c.z) / LEFT_DIR.z;
  const d = { x: c.x + LEFT_DIR.x * t, z: front };
  const back = BACK_Z + pad;
  const seatZ = BACK_Z + WINDOW.seat.d + 0.22;
  const sx0 = WINDOW.x - WINDOW.seat.w / 2 - 0.15;
  const sx1 = WINDOW.x + WINDOW.seat.w / 2 + 0.15;
  return [
    d,
    { x: RIGHT_X - pad, z: front },
    { x: RIGHT_X - pad, z: back },
    { x: sx1, z: back },
    { x: sx1, z: seatZ },
    { x: sx0, z: seatZ },
    { x: sx0, z: back },
    { x: a.x, z: back },
    a,
    b,
    c,
  ];
})();

export const HOME: Floor = { x: -0.2, z: -2.55 };

/** The door to the kitchen, in the right wall near the back corner, standing open: through it a
 *  slice of the kitchen shows (KitchenGlimpse). `z` is its middle along the wall. */
export const DOOR = { z: -3.45, w: 0.82, h: 1.6 };
/** How far the door stands open into the kitchen (radians). */
export const DOOR_OPEN = 1.25;
/** Coming back in from the kitchen: just inside the door, facing into the room. */
export const DOOR_ENTRY: Floor = { x: RIGHT_X - 0.7, z: DOOR.z };

/** Tap these and he goes to stand here. */
export const SPOTS = {
  fire: onLeftWall(FIREPLACE.s, FIREPLACE.hearth.d + 0.45),
  window: { x: WINDOW.x + 0.35, z: BACK_Z + WINDOW.seat.d + 0.4 },
};

/** The fire's light: on the hearth, in the opening. */
export const FIRE_AT = (() => {
  const f = onLeftWall(FIREPLACE.s, 0.2);
  return { x: f.x, y: FIREPLACE.hearth.h + 0.22, z: f.z };
})();
