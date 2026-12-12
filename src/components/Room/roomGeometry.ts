// Picture <-> floor, for a painting drawn in one-point perspective.
//
// The camera stands at (0, eye, 0), looks down -Z, tipped down just enough that
// the horizon falls `horizon` of the way down the picture. A picture point on
// the floor is found by casting its ray down onto y = 0; a floor point goes back
// to the picture by projecting it. Pure maths, no three.js: the scene builds its
// camera from cameraPose() and tests check the round trip.

import type { Pt } from './roomLayout';

export interface RoomCamera {
  eye: number;
  /** Vertical field of view, degrees. */
  vfov: number;
  /** The horizon, as a share of the picture from the top. */
  horizon: number;
}

/** A floor point: x to the right, z towards the camera (so the room is at negative z). */
export interface Floor {
  x: number;
  z: number;
}

const tanHalf = (c: RoomCamera) => Math.tan(((c.vfov / 2) * Math.PI) / 180);

/** How far the camera tips down (radians) for the horizon to land where the painting has it. */
export function pitchOf(c: RoomCamera) {
  return Math.atan((1 - 2 * c.horizon) * tanHalf(c));
}

export function cameraPose(c: RoomCamera) {
  return { position: [0, c.eye, 0] as const, pitch: pitchOf(c) };
}

/** Where the picture point (u, v) meets the floor, or null at or above the horizon. */
export function pictureToFloor(c: RoomCamera, aspect: number, [u, v]: Pt): Floor | null {
  const t = tanHalf(c);
  const p = pitchOf(c);
  const dx = (2 * u - 1) * t * aspect;
  const dy = (1 - 2 * v) * t;
  // camera space (dx, dy, -1) turned down by the pitch
  const y = dy * Math.cos(p) - Math.sin(p);
  const z = -dy * Math.sin(p) - Math.cos(p);
  if (y >= -1e-6) return null;
  const k = c.eye / -y;
  return { x: dx * k, z: z * k };
}

/** Where a world point (x, y, z) shows in the picture. */
export function worldToPicture(c: RoomCamera, aspect: number, x: number, y: number, z: number): Pt {
  const t = tanHalf(c);
  const p = pitchOf(c);
  const vy = y - c.eye;
  const cy = vy * Math.cos(p) - z * Math.sin(p);
  const cz = vy * Math.sin(p) + z * Math.cos(p);
  const nx = x / -cz / (t * aspect);
  const ny = cy / -cz / t;
  return [(nx + 1) / 2, (1 - ny) / 2];
}

export function floorToPicture(c: RoomCamera, aspect: number, f: Floor): Pt {
  return worldToPicture(c, aspect, f.x, 0, f.z);
}

/** Even-odd test: is the point inside the polygon? */
export function insidePolygon(poly: readonly Floor[], q: Floor) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i];
    const b = poly[j];
    if (a.z > q.z !== b.z > q.z && q.x < ((b.x - a.x) * (q.z - a.z)) / (b.z - a.z) + a.x) inside = !inside;
  }
  return inside;
}

/** The point itself if inside the polygon, else the nearest point on its edge (pulled in a hair). */
export function clampToPolygon(poly: readonly Floor[], q: Floor): Floor {
  if (insidePolygon(poly, q)) return q;
  let best = poly[0];
  let bestD = Infinity;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const ex = b.x - a.x;
    const ez = b.z - a.z;
    const len2 = ex * ex + ez * ez || 1;
    const s = Math.max(0, Math.min(1, ((q.x - a.x) * ex + (q.z - a.z) * ez) / len2));
    const p = { x: a.x + ex * s, z: a.z + ez * s };
    const d = (p.x - q.x) ** 2 + (p.z - q.z) ** 2;
    if (d < bestD) {
      bestD = d;
      best = p;
    }
  }
  // a hair towards the middle, so the result counts as inside
  const mid = poly.reduce((m, p) => ({ x: m.x + p.x / poly.length, z: m.z + p.z / poly.length }), { x: 0, z: 0 });
  return { x: best.x + (mid.x - best.x) * 0.01, z: best.z + (mid.z - best.z) * 0.01 };
}

/** Is the picture point inside the rectangle (top-left, bottom-right)? */
export const inRect = ([u, v]: Pt, [[u0, v0], [u1, v1]]: readonly [Pt, Pt]) => u >= u0 && u <= u1 && v >= v0 && v <= v1;
