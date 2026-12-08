import { HOUSE_GRID, footprint, getHouseItem, layoutProblem, type HouseEntry } from '../../config/houseCatalog';

/**
 * Between the floor grid of config/houseCatalog.ts and the 3D room of
 * house.glb (assets-src/mascot/build_house.py): cell (0, 0) is the corner
 * where the back and left walls meet, at the world origin; x runs along the
 * back wall, z out towards the viewer, CELL world units a cell.
 */
export const CELL = 0.8;
/** The uid of a thing being placed before it is bought (server uids are hex, so this never clashes). */
export const GHOST = 'ghost';
export const ROOM = { w: HOUSE_GRID.w * CELL, d: HOUSE_GRID.d * CELL };

/** Where an entry stands in the room: the middle of its footprint, and its turn about the vertical. */
export function entryWorld(e: HouseEntry) {
  const item = getHouseItem(e.itemId);
  const { w, d } = item ? footprint(item, e.rot) : { w: 1, d: 1 };
  return { x: (e.x + w / 2) * CELL, z: (e.z + d / 2) * CELL, rotY: (-e.rot * Math.PI) / 2 };
}

/** The cell to put an item at so its footprint is centred on a point of the floor, kept inside the room. */
export function cellAt(px: number, pz: number, itemId: string, rot: number) {
  const item = getHouseItem(itemId);
  const { w, d } = item ? footprint(item, rot) : { w: 1, d: 1 };
  const clamp = (v: number, hi: number) => Math.min(hi, Math.max(0, v));
  return {
    x: clamp(Math.round(px / CELL - w / 2), HOUSE_GRID.w - w),
    z: clamp(Math.round(pz / CELL - d / 2), HOUSE_GRID.d - d),
  };
}

/** Whether `entry` (new, or moved: same uid) fits among the others. */
export function fits(layout: HouseEntry[], entry: HouseEntry): boolean {
  return layoutProblem([...layout.filter((e) => e.uid !== entry.uid), entry]) === null;
}

/** A spot where a new item fits, nearest the middle of the room first; null when the house is full for it. */
export function freeSpot(layout: HouseEntry[], itemId: string): { x: number; z: number; rot: number } | null {
  const cx = HOUSE_GRID.w / 2;
  const cz = HOUSE_GRID.d / 2;
  const spots: { x: number; z: number; rot: number; dist: number }[] = [];
  for (const rot of [0, 1]) {
    for (let x = 0; x < HOUSE_GRID.w; x++) {
      for (let z = 0; z < HOUSE_GRID.d; z++) spots.push({ x, z, rot, dist: Math.hypot(x - cx, z - cz) + rot * 0.01 });
    }
  }
  spots.sort((a, b) => a.dist - b.dist);
  const probe = { uid: GHOST, itemId };
  const hit = spots.find((s) => fits(layout, { ...probe, x: s.x, z: s.z, rot: s.rot }));
  return hit ? { x: hit.x, z: hit.z, rot: hit.rot } : null;
}

/** Cells no solid thing stands on (rugs do not count). */
function solidCells(layout: HouseEntry[]) {
  const taken = new Set<number>();
  for (const e of layout) {
    const item = getHouseItem(e.itemId);
    if (!item || item.flat) continue;
    const { w, d } = footprint(item, e.rot);
    for (let x = e.x; x < e.x + w; x++) for (let z = e.z; z < e.z + d; z++) taken.add(x * 100 + z);
  }
  return taken;
}

/**
 * Where the penguin stands: the free cell nearest the front middle of the
 * room (he likes to be seen), preferring one whose neighbours are free too,
 * since he is wider than a cell. Null in a room with no free floor at all.
 */
export function penguinSpot(layout: HouseEntry[]): { x: number; z: number } | null {
  const taken = solidCells(layout);
  const free = (x: number, z: number) => x >= 0 && z >= 0 && x < HOUSE_GRID.w && z < HOUSE_GRID.d && !taken.has(x * 100 + z);
  let best: { x: number; z: number; score: number } | null = null;
  for (let x = 0; x < HOUSE_GRID.w; x++) {
    for (let z = 0; z < HOUSE_GRID.d; z++) {
      if (!free(x, z)) continue;
      const room = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([dx, dz]) => free(x + dx, z + dz)).length;
      const score = Math.hypot(x + 0.5 - HOUSE_GRID.w / 2, z + 0.5 - HOUSE_GRID.d * 0.62) - room * 0.6;
      if (!best || score < best.score) best = { x, z, score };
    }
  }
  return best && { x: best.x, z: best.z };
}
