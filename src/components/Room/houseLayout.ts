import * as THREE from 'three';
import { BACK_Z, WINDOW } from './cabinLayout';

/**
 * Where things are in the ArchiCAD house (HouseModel.tsx), in its own metres (x across, z from
 * the back wall toward the front, y up), and how it is fitted to the game.
 *
 * ArchiCAD drew it 8 × 8 m inside, a box. The game's room (the user's sketch, Dec 2026) is a
 * trapezium: the back wall with the big window 6 m long, and the side walls leaning out toward us
 * at SPLAY, so the fireplace (left wall) and the door (right wall) face the camera. Doors, windows
 * and furniture keep their real size. So the plan is changed in three steps:
 *   1. cut (FIT, Z_CUTS): strips with no door or window in them are taken out, and the walls,
 *      floor and roof close up over the gaps: 6 m across, 5.05 m deep;
 *   2. splay: the side walls turn out about the back corners, the floor and roof widening with
 *      them; the door and the small window turn with their wall;
 *   3. place (PLACE): the furniture is moved whole to where the sketch has it.
 *
 * The original plan, inside the walls: x 3.86–11.86, z −15.87 (back) to −7.87 (front).
 *   back wall:  the big window, x 6.02–9.52
 *   right wall: the door, z −13.67…−12.69; the small window, z −11.26…−9.76
 * Cut: x 4.86–10.86 at the back wall, z −12.92 (back) to −7.87 (front).
 */

/** Penguin heights per metre: he is about 1.2 m tall, so the 2.1 m ArchiCAD door is ~1.75 penguins. */
export const HOUSE_SCALE = 1 / 1.2;

/**
 * The cut across: a point left of `lo` moves `by` toward the middle, one right of `hi` moves `by`
 * the other way, one between stays. `lo`…`hi` must hold every opening in the back wall.
 */
export const FIT = {
  x: { lo: 5.9, hi: 9.65, by: 1 },
};

/**
 * The cuts along the depth: everything behind `at` (toward the back) moves `by` forward. Each
 * strip taken out (`at - by`…`at`) must hold no corner of a wall, the floor or the roof:
 *   - 1.6 m of the solid wall between the back wall and the door (−15.87…−13.67), which brings
 *     the door 1.7 m along the right wall, where the sketch has it;
 *   - 1.35 m between the door and the small window (−12.69…−11.26).
 */
const Z_CUTS = [
  { at: -13.75, by: 1.6 },
  { at: -11.3, by: 1.35 },
];

export const fitX = (x: number) => (x < FIT.x.lo ? x + FIT.x.by : x > FIT.x.hi ? x - FIT.x.by : x);
export const fitZ = (z: number) => Z_CUTS.reduce((v, c) => (z < c.at ? v + c.by : v), z);

/** The room inside the cut walls (before the splay: x0 and x1 are the back wall's ends). */
export const HOUSE_ROOM = { x0: fitX(3.86), x1: fitX(11.86), back: fitZ(-15.87), front: fitZ(-7.87) };

/** How far each side wall turns out from straight down the room (radians): the sketch has ~50°. */
export const SPLAY = (50 * Math.PI) / 180;
const TAN = Math.tan(SPLAY);
const MID = (HOUSE_ROOM.x0 + HOUSE_ROOM.x1) / 2;
const HALF = (HOUSE_ROOM.x1 - HOUSE_ROOM.x0) / 2;

/**
 * Where a cut point (x, z) goes once the side walls turn out: in front of the back wall, the
 * room widens by `TAN` a metre each side. Inside the walls everything spreads evenly from the
 * middle; the walls (and what is in them, the floor's and roof's edges) move out whole, so they
 * keep their thickness.
 */
export function splay(x: number, z: number): number {
  const k = Math.max(0, z - HOUSE_ROOM.back) * TAN;
  const u = x - MID;
  return Math.abs(u) <= HALF ? MID + u * (1 + k / HALF) : x + Math.sign(u) * k;
}

/** How the splay stretches things at a cut point: d(new x)/dx and d(new x)/dz (for turning normals). */
export function splayGrad(x: number, z: number): [number, number] {
  const d = z - HOUSE_ROOM.back;
  if (d <= 0) return [1, 0];
  const u = x - MID;
  return Math.abs(u) <= HALF ? [1 + (d * TAN) / HALF, (u * TAN) / HALF] : [1, Math.sign(u) * TAN];
}

/** How thick the walls are drawn (m, across): ArchiCAD's are 0.3; log walls look right at ~0.5. */
export const WALL = { drawn: 0.3, thick: 0.5 };
/** Stretches across x for the walls: a side wall leans SPLAY, so it needs 1/cos(SPLAY) more across x to be WALL.thick through. */
const SIDE_K = WALL.thick / Math.cos(SPLAY) / WALL.drawn;
const BACK_K = WALL.thick / WALL.drawn;
/** Moves a point `e` past a wall's inside face out: the wall itself stretched by k, what is past it (eaves, the floor's edge) moved whole. */
const outPast = (e: number, k: number) => Math.min(e, WALL.drawn) * k + Math.max(0, e - WALL.drawn);

/**
 * Where a cut shell point (x, z) goes: the walls thickened outward (the room inside unchanged),
 * then the splay. Returns [x, z], and the stretch for turning normals: x' = a·x + b·z, z' = c·z.
 */
export function shellPoint(x: number, z: number): { x: number; z: number; a: number; b: number; c: number } {
  let c = 1;
  let zz = z;
  const e = HOUSE_ROOM.back - z;
  if (e > 0) {
    zz = HOUSE_ROOM.back - outPast(e, BACK_K);
    c = e < WALL.drawn ? BACK_K : 1;
  }
  let xx = x;
  let a = 1;
  const u = x - MID;
  const past = Math.abs(u) - HALF;
  if (past > 0) {
    xx = MID + Math.sign(u) * (HALF + outPast(past, SIDE_K));
    a = past < WALL.drawn ? SIDE_K : 1;
  }
  const [ga, gb] = splayGrad(xx, zz);
  return { x: splay(xx, zz), z: zz, a: a * ga, b: gb * c, c };
}

/** A place against a side wall: `s` metres along its inside face from the back corner, `out` metres into the room. */
export interface WallSpot {
  x: number;
  z: number;
  /** The turn that faces something made facing +z into the room. */
  turn: number;
}
export const onLeftWall = (s: number, out = 0): WallSpot => ({
  x: HOUSE_ROOM.x0 - s * Math.sin(SPLAY) + out * Math.cos(SPLAY),
  z: HOUSE_ROOM.back + s * Math.cos(SPLAY) + out * Math.sin(SPLAY),
  turn: Math.PI / 2 - SPLAY,
});
export const onRightWall = (s: number, out = 0): WallSpot => ({
  x: HOUSE_ROOM.x1 + s * Math.sin(SPLAY) - out * Math.cos(SPLAY),
  z: HOUSE_ROOM.back + s * Math.cos(SPLAY) + out * Math.sin(SPLAY),
  turn: -(Math.PI / 2 - SPLAY),
});
/** The door's middle, metres along the right wall. */
export const DOOR_ALONG = (fitZ(-13.18) - HOUSE_ROOM.back) / Math.cos(SPLAY);

/**
 * The roof slopes across x from the ridge (x 7.86) to the side walls' tops, so it is narrowed
 * across rather than cut: it still meets the walls' tops where they have moved to.
 */
export const ROOF = { ridgeX: 7.86, wallX: 3.56 };
export const roofX = (x: number) => ROOF.ridgeX + (x - ROOF.ridgeX) * ((ROOF.ridgeX - fitX(ROOF.wallX)) / (ROOF.ridgeX - ROOF.wallX));

/**
 * The parts that make the room itself, whose points are moved by the cuts and the splay: the
 * walls, floor and roof, and the door and the small window, which turn with their wall.
 */
export const isShell = (name: string) => name === 'floor' || name === 'roof' || name.startsWith('wall_') || name === 'door_1' || name === 'window_2';

export interface Placement {
  /** Where the element's middle goes (x, z), in metres. Left out: where the cuts move it. */
  at?: readonly [number, number];
  /** Turn about the vertical through its middle, radians (+: its front from +z toward +x). */
  turn?: number;
  /** Grown or shrunk about its middle and its foot (1: as ArchiCAD drew it). */
  scale?: number;
}

/**
 * The fireplace, 1.4 times ArchiCAD's (the user's): 2.5 m along the left wall, 1.1 m out, 2.24 m
 * up. `s`: its middle, metres along the wall from the back corner; `front`: its face, metres out.
 * (furniture.ts bigHearth is its footprint: change both together.)
 */
export const FIREPLACE = { s: 1.5, scale: 1.4, front: 0.8 * 1.4 };
const FIREPLACE_AT = onLeftWall(FIREPLACE.s, FIREPLACE.front / 2);

/**
 * The furniture, where the sketch has it. Each element is moved whole. The ArchiCAD pieces face
 * +z (into the room from the back wall) before turning; the fireplace faces +x (from the left wall).
 * The sofa, the wing chair and the fridge are hidden in archicadLiving.tsx (the cabin's armchair
 * and the kitchen's fridge stand in for the last two).
 */
export const PLACE: Partial<Record<string, Placement>> = {
  // on the left wall from the back corner, facing into the room
  fireplace: { at: [FIREPLACE_AT.x, FIREPLACE_AT.z], turn: -SPLAY, scale: FIREPLACE.scale },
};

/** The elements' middles in the ArchiCAD plan (x, z), as converted (assets-src/house/README.md). */
export const ORIGINAL_CENTRE: Partial<Record<string, readonly [number, number]>> = {
  fireplace: [4.26, -13.36],
  armchair: [5.195, -15.03],
  sofa: [9.28, -15.28],
  fridge: [11.08, -15.465],
};

/** Where a point of an element (given in the ArchiCAD plan) ends up once the element is placed. */
export function placePoint(element: string, x: number, z: number): [number, number] {
  const p = PLACE[element];
  const c = ORIGINAL_CENTRE[element];
  if (!p || !c) return [splay(fitX(x), fitZ(z)), fitZ(z)];
  const [nx, nz] = p.at ?? [fitX(c[0]), fitZ(c[1])];
  const t = p.turn ?? 0;
  const k = p.scale ?? 1;
  const dx = (x - c[0]) * k;
  const dz = (z - c[1]) * k;
  return [nx + dx * Math.cos(t) + dz * Math.sin(t), nz - dx * Math.sin(t) + dz * Math.cos(t)];
}

/** How far an element is turned once placed. */
export const placeTurn = (element: string) => PLACE[element]?.turn ?? 0;
/** How much an element is grown once placed (heights in it grow by this too). */
export const placeScale = (element: string) => PLACE[element]?.scale ?? 1;

/** The flat ceiling's height (m): the sloped roof is not drawn. Lowered from 3.3 (just under the side
 *  walls' tops) to sit just over the big window's top (2.8), so that from the game's camera (placed as
 *  in the cabin, at his head's height) it shows across the top of the picture. */
export const CEILING_Y = 2.9;

/** The flat ceiling's corners (x, z): over the room and its walls, and on out past the front toward the camera. */
export function ceilingCorners(): [number, number][] {
  const { x0, x1, back, front } = HOUSE_ROOM;
  const at = (x: number, z: number): [number, number] => {
    const p = shellPoint(x, z);
    return [p.x, p.z];
  };
  return [at(x0 - WALL.drawn, back - WALL.drawn), at(x1 + WALL.drawn, back - WALL.drawn), at(x1 + WALL.drawn, front + 2), at(x0 - WALL.drawn, front + 2)];
}

/** The big window, in the plan: its middle across and its wall's inside face. */
const WINDOW_BIG = { x: 7.77, innerZ: -15.867 };

/**
 * The house in the game: scaled to penguin heights, and placed so its big window sits where the
 * cabin's window is (WINDOW.x, in the back wall at BACK_Z): the 3D outside then lines up unchanged.
 */
export const HOUSE_OFFSET = new THREE.Vector3(WINDOW.x - WINDOW_BIG.x * HOUSE_SCALE, 0, BACK_Z - fitZ(WINDOW_BIG.innerZ) * HOUSE_SCALE);

/** A point of the house (metres) in the game's room units. */
export const houseToRoom = (x: number, y: number, z: number): [number, number, number] => [
  HOUSE_OFFSET.x + x * HOUSE_SCALE,
  y * HOUSE_SCALE,
  HOUSE_OFFSET.z + z * HOUSE_SCALE,
];
