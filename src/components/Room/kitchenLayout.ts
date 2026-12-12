// The kitchen, next door to the cabin room and built the same way (plank walls,
// a beamed ceiling, a plank floor; units are penguin heights, the floor is y = 0,
// the room lies at negative z and the camera stands at CAMERA_Z looking in).
// A plain box of a room: the back wall with the window over the counter and
// the sink, the door to the cabin room in the left wall, the fridge against the
// back wall on the right, the table and its two chairs in the middle.

import type { Floor } from './roomGeometry';

export const K_BACK_Z = -4.3;
export const K_LEFT_X = -1.9;
export const K_RIGHT_X = 2.85;
/** The camera slides sideways to follow him, this far either way. */
export const K_CAMERA_X: readonly [number, number] = [-0.9, 1.4];

/** The square window over the sink (its glass): middle, width, sill and top. */
export const K_WINDOW = { x: 0.2, w: 1.1, sill: 0.92, top: 1.72, frame: 0.08 };

/** The counter along the back wall, under the window: its ends, depth and height. */
export const COUNTER = { x0: -1.05, x1: 1.45, d: 0.5, h: 0.62 };

/** The door back to the cabin room, in the left wall: its middle (z), width and height. */
export const K_DOOR = { z: -3.0, w: 0.78, h: 1.6 };

/** Ceiling beams, running from the back wall toward us; posts on the back wall. */
export const K_BEAMS: readonly number[] = [-0.9, 0.85, 2.4];
export const K_POSTS: readonly number[] = [K_LEFT_X + 0.06, K_RIGHT_X - 0.06];

/** The table: the middle of its round top, and the lamp hanging over it. */
export const TABLE_AT: Floor = { x: 0.55, z: -2.8 };

/** Where he can be: clear of the walls and the counter (the fridge, table and chairs are furniture). */
export const K_WALK: readonly Floor[] = (() => {
  const pad = 0.3;
  const front = -1.9;
  const back = K_BACK_Z + pad;
  const counter = K_BACK_Z + COUNTER.d + 0.22;
  const cx0 = COUNTER.x0 - 0.15;
  const cx1 = COUNTER.x1 + 0.15;
  const left = K_LEFT_X + pad;
  const right = K_RIGHT_X - pad;
  return [
    { x: left, z: front },
    { x: right, z: front },
    { x: right, z: back },
    { x: cx1, z: back },
    { x: cx1, z: counter },
    { x: cx0, z: counter },
    { x: cx0, z: back },
    { x: left, z: back },
  ];
})();

/** Coming in through the door: where he stands, turned into the room. */
export const K_ENTRY: Floor = { x: K_LEFT_X + 0.62, z: K_DOOR.z };
export const K_ENTRY_FACING = Math.PI / 2;

/** In front of the sink, under the window. */
export const K_WINDOW_SPOT: Floor = { x: K_WINDOW.x + 0.15, z: K_BACK_Z + COUNTER.d + 0.42 };
