import { HOUSE_GRID, footprint, getHouseItem, type HouseEntry } from '../../config/houseCatalog';

/**
 * The penguin walking about his house: the floor cells he can stand on, the
 * shortest way between two of them round the furniture, and the seats he can
 * hop onto. Pure grid logic; HouseScene turns it into motion.
 *
 * Cells are the floor grid of config/houseCatalog.ts (x along the back wall,
 * z towards the viewer). An item's front faces +z at rot 0 (build_house.py
 * builds it facing -Y, which the glTF export turns into +z).
 */

export interface Cell {
  x: number;
  z: number;
}

/** Height of the sitting surface above the floor, in world units (build_house.py: cushion tops). */
const SEAT_HEIGHT: Record<string, number> = {
  stool: 0.47,
  armchair: 0.49,
  sofa: 0.5,
  rocker: 0.53,
  bed: 0.53,
};

export const isSeat = (itemId: string) => itemId in SEAT_HEIGHT;

/** The way an item faces, one cell step: rot 0 looks towards +z, each quarter turn clockwise seen from above. */
export function frontStep(rot: number): Cell {
  return [
    { x: 0, z: 1 },
    { x: -1, z: 0 },
    { x: 0, z: -1 },
    { x: 1, z: 0 },
  ][((rot % 4) + 4) % 4];
}

const key = (x: number, z: number) => x * 100 + z;
const inside = (x: number, z: number) => x >= 0 && z >= 0 && x < HOUSE_GRID.w && z < HOUSE_GRID.d;

/** Cells a solid thing stands on (rugs do not count: he walks over them). */
export function blockedCells(layout: HouseEntry[]): Set<number> {
  const taken = new Set<number>();
  for (const e of layout) {
    const item = getHouseItem(e.itemId);
    if (!item || item.flat) continue;
    const { w, d } = footprint(item, e.rot);
    for (let x = e.x; x < e.x + w; x++) for (let z = e.z; z < e.z + d; z++) taken.add(key(x, z));
  }
  return taken;
}

/** Whether he can stand on a cell. */
export function walkable(layout: HouseEntry[], cell: Cell): boolean {
  return inside(cell.x, cell.z) && !blockedCells(layout).has(key(cell.x, cell.z));
}

/**
 * The shortest walk from one cell to another (both included), eight ways
 * round, never cutting the corner of a blocked cell. The start may be blocked
 * (furniture moved under him); null when the goal cannot be reached.
 */
export function findPath(layout: HouseEntry[], from: Cell, to: Cell): Cell[] | null {
  const blocked = blockedCells(layout);
  const free = (x: number, z: number) => inside(x, z) && !blocked.has(key(x, z));
  if (!free(to.x, to.z)) return null;
  if (from.x === to.x && from.z === to.z) return [{ ...from }];

  const h = (x: number, z: number) => Math.hypot(x - to.x, z - to.z);
  const cost = new Map<number, number>([[key(from.x, from.z), 0]]);
  const came = new Map<number, number>();
  const open: { x: number; z: number; f: number }[] = [{ x: from.x, z: from.z, f: h(from.x, from.z) }];
  const done = new Set<number>();

  while (open.length) {
    open.sort((a, b) => a.f - b.f);
    const cur = open.shift()!;
    const ck = key(cur.x, cur.z);
    if (done.has(ck)) continue;
    if (cur.x === to.x && cur.z === to.z) {
      const path: Cell[] = [];
      for (let k: number | undefined = ck; k !== undefined; k = came.get(k)) path.unshift({ x: Math.floor(k / 100), z: k % 100 });
      return path;
    }
    done.add(ck);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        if (!dx && !dz) continue;
        const nx = cur.x + dx;
        const nz = cur.z + dz;
        if (!free(nx, nz)) continue;
        // a diagonal step needs both cells it squeezes between to be free
        if (dx && dz && (!free(cur.x + dx, cur.z) || !free(cur.x, cur.z + dz))) continue;
        const nk = key(nx, nz);
        const g = cost.get(ck)! + (dx && dz ? Math.SQRT2 : 1);
        if (g >= (cost.get(nk) ?? Infinity)) continue;
        cost.set(nk, g);
        came.set(nk, ck);
        open.push({ x: nx, z: nz, f: g + h(nx, nz) });
      }
    }
  }
  return null;
}

export interface SeatSpot {
  /** The seat's cell (part of the item's footprint). */
  seat: Cell;
  /** The free floor cell in front of it, where he hops up from. */
  approach: Cell;
  /** Height of the sitting surface. */
  y: number;
  /** His turn about the vertical when seated (facing the item's front), in radians. */
  facing: number;
}

/**
 * The places on an item he can sit: each cell of its front row that has free
 * floor in front of it. Empty for things that are not seats, or seats pushed
 * face-first against a wall or another thing.
 */
export function seatSpots(layout: HouseEntry[], entry: HouseEntry): SeatSpot[] {
  const item = getHouseItem(entry.itemId);
  const y = SEAT_HEIGHT[entry.itemId];
  if (!item || y === undefined) return [];
  const { w, d } = footprint(item, entry.rot);
  const step = frontStep(entry.rot);
  const own = (x: number, z: number) => x >= entry.x && x < entry.x + w && z >= entry.z && z < entry.z + d;
  const blocked = blockedCells(layout);
  const spots: SeatSpot[] = [];
  for (let x = entry.x; x < entry.x + w; x++) {
    for (let z = entry.z; z < entry.z + d; z++) {
      const ax = x + step.x;
      const az = z + step.z;
      if (own(ax, az) || !inside(ax, az) || blocked.has(key(ax, az))) continue;
      spots.push({ seat: { x, z }, approach: { x: ax, z: az }, y, facing: Math.atan2(step.x, step.z) });
    }
  }
  return spots;
}

/** The seat on an item nearest a floor point (in cells), or null when it has none free. */
export function nearestSeat(layout: HouseEntry[], entry: HouseEntry, near: { x: number; z: number }): SeatSpot | null {
  let best: SeatSpot | null = null;
  let bestD = Infinity;
  for (const s of seatSpots(layout, entry)) {
    const d = Math.hypot(s.seat.x + 0.5 - near.x, s.seat.z + 0.5 - near.z);
    if (d < bestD) {
      best = s;
      bestD = d;
    }
  }
  return best;
}

/** The free cell nearest a floor point (in cells), for a tap that landed on furniture or outside. */
export function nearestFree(layout: HouseEntry[], near: { x: number; z: number }): Cell | null {
  const blocked = blockedCells(layout);
  let best: Cell | null = null;
  let bestD = Infinity;
  for (let x = 0; x < HOUSE_GRID.w; x++) {
    for (let z = 0; z < HOUSE_GRID.d; z++) {
      if (blocked.has(key(x, z))) continue;
      const d = Math.hypot(x + 0.5 - near.x, z + 0.5 - near.z);
      if (d < bestD) {
        best = { x, z };
        bestD = d;
      }
    }
  }
  return best;
}
