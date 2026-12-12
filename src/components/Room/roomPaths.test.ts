import { describe, expect, it } from 'vitest';
import { makePaths } from './roomPaths';
import { insidePolygon, type Floor } from './roomGeometry';
import { footprint, KITCHEN_PLACED, PLACED, seatOf, standSpotOf, type PlacedFurniture } from './furniture';
import { KEEP } from './roomPaths';
import { DOOR_ENTRY, WALK } from './cabinLayout';
import { K_ENTRY, K_WALK } from './kitchenLayout';

const box = (x0: number, z0: number, x1: number, z1: number): Floor[] => [
  { x: x0, z: z0 },
  { x: x1, z: z0 },
  { x: x1, z: z1 },
  { x: x0, z: z1 },
];

/** Every leg of the walk, sampled: inside the walk area and out of every footprint. */
function staysClear(walk: readonly Floor[], keep: readonly (readonly Floor[])[], from: Floor, path: Floor[], skipLast = true) {
  let a = from;
  for (let i = 0; i < path.length; i++) {
    const b = path[i];
    for (let k = 1; k < 20; k++) {
      const t = k / 20;
      const p = { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t };
      if (!insidePolygon(walk, p)) return false;
      const last = skipLast && i === path.length - 1;
      if (!last && keep.some((q) => insidePolygon(q, p))) return false;
    }
    a = b;
  }
  return true;
}

describe('roomPaths', () => {
  // a room with a notch cut out of its back wall (like the window seat)
  const walk: Floor[] = [
    { x: 0, z: 0 },
    { x: 4, z: 0 },
    { x: 4, z: -4 },
    { x: 2.5, z: -4 },
    { x: 2.5, z: -2 },
    { x: 1.5, z: -2 },
    { x: 1.5, z: -4 },
    { x: 0, z: -4 },
  ];

  it('goes round a notch in the walls instead of through it', () => {
    const paths = makePaths(walk, [], []);
    const from = { x: 0.5, z: -3.5 };
    const to = { x: 3.5, z: -3.5 };
    const path = paths.route(from, to);
    expect(path.length).toBeGreaterThan(1);
    expect(staysClear(walk, [], from, path)).toBe(true);
  });

  it('steps out of a footprint it starts in before going on', () => {
    const keep = [box(1, -1.5, 2, -0.5)];
    const paths = makePaths(walk, keep, [box(0.95, -1.55, 2.05, -0.45)]);
    const from = { x: 1.9, z: -1 };
    const path = paths.route(from, { x: 0.3, z: -1 });
    expect(insidePolygon(keep[0], path[0])).toBe(false);
    expect(staysClear(walk, keep, path[0], path.slice(1))).toBe(true);
  });

  it('in the cabin: from the fire side to the kitchen door, clear of the walls and the furniture', () => {
    const keep = PLACED.map((p) => footprint(p, KEEP));
    const paths = makePaths(WALK, keep, PLACED.map((p) => footprint(p, KEEP + 0.04)));
    const from = paths.settle({ x: -1.4, z: -3.3 });
    const to = paths.settle(DOOR_ENTRY);
    const path = paths.route(from, to);
    expect(staysClear(WALK, keep, from, path, false)).toBe(true);
  });

  it('in the cabin: every pair of places on a grid has a clear way between them', () => {
    const keep = PLACED.map((p) => footprint(p, KEEP));
    const paths = makePaths(WALK, keep, PLACED.map((p) => footprint(p, KEEP + 0.04)));
    const spots: Floor[] = [];
    for (let x = -2; x <= 3; x += 0.5) for (let z = -4; z <= -2; z += 0.4) if (paths.free({ x, z })) spots.push({ x, z });
    expect(spots.length).toBeGreaterThan(10);
    const bad: string[] = [];
    for (const a of spots) for (const b of spots) if (a !== b && !staysClear(WALK, keep, a, paths.route(a, b), false)) bad.push(`${a.x},${a.z} -> ${b.x},${b.z}`);
    expect(bad).toEqual([]);
  });

  /** Every pair of free places on a grid across a room routes clear of its walls and furniture. */
  const allPairsClear = (walk: readonly Floor[], placed: readonly PlacedFurniture[]) => {
    const keep = placed.map((p) => footprint(p, KEEP));
    const paths = makePaths(walk, keep, placed.map((p) => footprint(p, KEEP + 0.04)));
    const spots: Floor[] = [];
    for (let x = -2; x <= 3.2; x += 0.5) for (let z = -4.2; z <= -1.8; z += 0.4) if (paths.free({ x, z })) spots.push({ x, z });
    const bad: string[] = [];
    for (const a of spots) for (const b of spots) if (a !== b && !staysClear(walk, keep, a, paths.route(a, b), false)) bad.push(`${a.x},${a.z} -> ${b.x},${b.z}`);
    return { spots: spots.length, bad, paths };
  };

  it('in the kitchen: every pair of places on a grid has a clear way between them', () => {
    const { spots, bad } = allPairsClear(K_WALK, KITCHEN_PLACED);
    expect(spots).toBeGreaterThan(10);
    expect(bad).toEqual([]);
  });

  it('in the kitchen: he can get from the door to the fridge and to the chair he sits on', () => {
    const keep = KITCHEN_PLACED.map((p) => footprint(p, KEEP));
    const { paths } = allPairsClear(K_WALK, KITCHEN_PLACED);
    const from = paths.settle(K_ENTRY);
    const fridge = standSpotOf(KITCHEN_PLACED.find((p) => p.kind === 'fridge')!)!.at;
    const chair = seatOf(KITCHEN_PLACED.find((p) => p.id === 'chair')!)!.approach;
    for (const to of [fridge, chair]) {
      expect(paths.free(to)).toBe(true);
      expect(staysClear(K_WALK, keep, from, paths.route(from, to), false)).toBe(true);
    }
  });
});
