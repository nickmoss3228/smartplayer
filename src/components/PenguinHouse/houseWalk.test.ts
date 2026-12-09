import { describe, it, expect } from 'vitest';

import { findPath, frontStep, seatSpots, nearestSeat, nearestFree, isSeat, type Cell } from './houseWalk';
import type { HouseEntry } from '../../config/houseCatalog';

const entry = (uid: string, itemId: string, x: number, z: number, rot = 0): HouseEntry => ({
  uid,
  itemId,
  x,
  z,
  rot,
});

const same = (a: Cell, b: Cell) => a.x === b.x && a.z === b.z;

describe('findPath', () => {
  it('walks a straight line on an empty floor', () => {
    const path = findPath([], { x: 0, z: 0 }, { x: 5, z: 0 });
    expect(path).not.toBeNull();
    expect(path![0]).toEqual({ x: 0, z: 0 });
    expect(path![path!.length - 1]).toEqual({ x: 5, z: 0 });
    expect(path).toHaveLength(6);
  });

  it('returns just the start when start equals goal', () => {
    expect(findPath([], { x: 3, z: 3 }, { x: 3, z: 3 })).toEqual([{ x: 3, z: 3 }]);
  });

  it('goes round a wall of furniture', () => {
    // two sofas across x 0..5 at z 3; the gap is x 6..7
    const layout = [entry('a', 'sofa', 0, 3), entry('b', 'sofa', 3, 3)];
    const path = findPath(layout, { x: 0, z: 0 }, { x: 0, z: 7 });
    expect(path).not.toBeNull();
    expect(path![path!.length - 1]).toEqual({ x: 0, z: 7 });
    // it has to pass through the gap
    expect(path!.some((c) => c.z === 3 && c.x >= 6)).toBe(true);
    for (const c of path!) {
      expect(c.z === 3 && c.x <= 5).toBe(false);
    }
  });

  it('never cuts a diagonal corner past a blocked cell', () => {
    const layout = [entry('p', 'plant', 1, 0)];
    const path = findPath(layout, { x: 0, z: 0 }, { x: 1, z: 1 });
    expect(path).toEqual([
      { x: 0, z: 0 },
      { x: 0, z: 1 },
      { x: 1, z: 1 },
    ]);
  });

  it('never squeezes diagonally between two blocked cells on a longer walk', () => {
    const layout = [entry('a', 'sofa', 0, 3), entry('b', 'sofa', 3, 3), entry('p', 'plant', 6, 2)];
    const path = findPath(layout, { x: 0, z: 0 }, { x: 0, z: 7 })!;
    const blockedAt = (x: number, z: number) =>
      layout.some((e) => {
        const w = e.itemId === 'sofa' ? 3 : 1;
        return x >= e.x && x < e.x + w && z === e.z;
      });
    for (let i = 1; i < path.length; i++) {
      const dx = path[i].x - path[i - 1].x;
      const dz = path[i].z - path[i - 1].z;
      if (dx && dz) {
        expect(blockedAt(path[i - 1].x + dx, path[i - 1].z)).toBe(false);
        expect(blockedAt(path[i - 1].x, path[i - 1].z + dz)).toBe(false);
      }
    }
  });

  it('walks over a rug', () => {
    const layout = [entry('r', 'rug', 2, 0)];
    const path = findPath(layout, { x: 0, z: 0 }, { x: 5, z: 0 });
    expect(path).toHaveLength(6);
    expect(path!.some((c) => same(c, { x: 2, z: 0 }))).toBe(true);
  });

  it('can end on a rug cell', () => {
    const layout = [entry('r', 'rug', 2, 2)];
    expect(findPath(layout, { x: 0, z: 0 }, { x: 3, z: 3 })).not.toBeNull();
  });

  it('returns null for a blocked goal', () => {
    const layout = [entry('p', 'plant', 4, 4)];
    expect(findPath(layout, { x: 0, z: 0 }, { x: 4, z: 4 })).toBeNull();
  });

  it('returns null for a goal outside the floor', () => {
    expect(findPath([], { x: 0, z: 0 }, { x: 8, z: 0 })).toBeNull();
    expect(findPath([], { x: 0, z: 0 }, { x: 0, z: -1 })).toBeNull();
  });

  it('returns null when the goal is boxed in', () => {
    // free cell (0,0) with a plant at (1,0) and (0,1) and (1,1)
    const layout = [entry('a', 'plant', 1, 0), entry('b', 'plant', 0, 1), entry('c', 'plant', 1, 1)];
    expect(findPath(layout, { x: 5, z: 5 }, { x: 0, z: 0 })).toBeNull();
  });

  it('returns null when a full wall splits the floor', () => {
    const layout = [entry('a', 'sofa', 0, 3), entry('b', 'sofa', 3, 3), entry('c', 'table', 6, 3)];
    expect(findPath(layout, { x: 0, z: 0 }, { x: 0, z: 7 })).toBeNull();
  });

  it('finds a way out from a blocked start', () => {
    const layout = [entry('f', 'fridge', 0, 0)];
    const path = findPath(layout, { x: 0, z: 0 }, { x: 3, z: 0 });
    expect(path).not.toBeNull();
    expect(path![0]).toEqual({ x: 0, z: 0 });
    expect(path![path!.length - 1]).toEqual({ x: 3, z: 0 });
  });

  it('only ever steps to a neighbouring cell', () => {
    const layout = [entry('a', 'sofa', 0, 3), entry('b', 'sofa', 3, 3), entry('bed', 'bed', 6, 5)];
    const path = findPath(layout, { x: 0, z: 0 }, { x: 5, z: 7 })!;
    expect(path).not.toBeNull();
    for (let i = 1; i < path.length; i++) {
      expect(Math.abs(path[i].x - path[i - 1].x)).toBeLessThanOrEqual(1);
      expect(Math.abs(path[i].z - path[i - 1].z)).toBeLessThanOrEqual(1);
      expect(same(path[i], path[i - 1])).toBe(false);
    }
  });
});

describe('frontStep', () => {
  it('faces +z at rot 0 and turns through -x, -z, +x', () => {
    expect(frontStep(0)).toEqual({ x: 0, z: 1 });
    expect(frontStep(1)).toEqual({ x: -1, z: 0 });
    expect(frontStep(2)).toEqual({ x: 0, z: -1 });
    expect(frontStep(3)).toEqual({ x: 1, z: 0 });
  });

  it('wraps large and negative rot', () => {
    expect(frontStep(4)).toEqual(frontStep(0));
    expect(frontStep(7)).toEqual(frontStep(3));
    expect(frontStep(102)).toEqual(frontStep(2));
    expect(frontStep(-1)).toEqual(frontStep(3));
    expect(frontStep(-2)).toEqual(frontStep(2));
    expect(frontStep(-5)).toEqual(frontStep(3));
  });
});

describe('isSeat', () => {
  it('knows seats from other furniture', () => {
    expect(isSeat('sofa')).toBe(true);
    expect(isSeat('stool')).toBe(true);
    expect(isSeat('table')).toBe(false);
    expect(isSeat('plant')).toBe(false);
  });
});

describe('seatSpots', () => {
  it('gives a stool one spot, approached from z+1, facing 0', () => {
    const stool = entry('s', 'stool', 3, 3);
    const spots = seatSpots([stool], stool);
    expect(spots).toHaveLength(1);
    expect(spots[0].seat).toEqual({ x: 3, z: 3 });
    expect(spots[0].approach).toEqual({ x: 3, z: 4 });
    expect(spots[0].facing).toBe(0);
    expect(spots[0].y).toBeGreaterThan(0);
  });

  it('faces -x for a stool turned once (approach x-1, facing -PI/2)', () => {
    const stool = entry('s', 'stool', 3, 3, 1);
    const spots = seatSpots([stool], stool);
    expect(spots).toHaveLength(1);
    expect(spots[0].approach).toEqual({ x: 2, z: 3 });
    expect(spots[0].facing).toBeCloseTo(-Math.PI / 2);
  });

  it('gives a sofa three spots', () => {
    const sofa = entry('s', 'sofa', 2, 3);
    const spots = seatSpots([sofa], sofa);
    expect(spots.map((s) => s.seat)).toEqual([
      { x: 2, z: 3 },
      { x: 3, z: 3 },
      { x: 4, z: 3 },
    ]);
    expect(spots.map((s) => s.approach)).toEqual([
      { x: 2, z: 4 },
      { x: 3, z: 4 },
      { x: 4, z: 4 },
    ]);
  });

  it('gives none for a sofa pushed face-first against the room edge', () => {
    const sofa = entry('s', 'sofa', 2, 7);
    expect(seatSpots([sofa], sofa)).toEqual([]);
  });

  it('loses a spot whose front cell holds another solid item', () => {
    const sofa = entry('s', 'sofa', 2, 3);
    const plant = entry('p', 'plant', 3, 4);
    const spots = seatSpots([sofa, plant], sofa);
    expect(spots.map((s) => s.seat.x)).toEqual([2, 4]);
  });

  it('keeps a spot whose front cell holds a rug', () => {
    const sofa = entry('s', 'sofa', 2, 3);
    const rug = entry('r', 'rug', 2, 4);
    expect(seatSpots([sofa, rug], sofa)).toHaveLength(3);
  });

  it('gives [] for non-seats', () => {
    const table = entry('t', 'table', 2, 2);
    const plant = entry('p', 'plant', 5, 5);
    expect(seatSpots([table, plant], table)).toEqual([]);
    expect(seatSpots([table, plant], plant)).toEqual([]);
  });

  it('gives [] for an unknown item', () => {
    const odd = entry('x', 'nope', 1, 1);
    expect(seatSpots([odd], odd)).toEqual([]);
  });

  it('offers only the front row of a bed', () => {
    const bed = entry('b', 'bed', 1, 1); // cells x 1..2, z 1..3
    const spots = seatSpots([bed], bed);
    expect(spots.map((s) => s.seat)).toEqual([
      { x: 1, z: 3 },
      { x: 2, z: 3 },
    ]);
    expect(spots.map((s) => s.approach)).toEqual([
      { x: 1, z: 4 },
      { x: 2, z: 4 },
    ]);
  });
});

describe('nearestSeat', () => {
  it('picks the sofa cell nearest the point', () => {
    const sofa = entry('s', 'sofa', 2, 3);
    expect(nearestSeat([sofa], sofa, { x: 2.1, z: 3.5 })!.seat).toEqual({ x: 2, z: 3 });
    expect(nearestSeat([sofa], sofa, { x: 3.5, z: 3.5 })!.seat).toEqual({ x: 3, z: 3 });
    expect(nearestSeat([sofa], sofa, { x: 4.9, z: 3.5 })!.seat).toEqual({ x: 4, z: 3 });
  });

  it('returns null when the item has no free seat', () => {
    const sofa = entry('s', 'sofa', 2, 7);
    expect(nearestSeat([sofa], sofa, { x: 3, z: 7 })).toBeNull();
    const table = entry('t', 'table', 2, 2);
    expect(nearestSeat([table], table, { x: 2, z: 2 })).toBeNull();
  });
});

describe('nearestFree', () => {
  it("returns the tap's own cell when it is free", () => {
    expect(nearestFree([], { x: 2.5, z: 3.5 })).toEqual({ x: 2, z: 3 });
  });

  it('returns the closest free cell when the tap is on furniture', () => {
    const plant = entry('p', 'plant', 2, 3);
    expect(nearestFree([plant], { x: 2.1, z: 3.5 })).toEqual({ x: 1, z: 3 });
  });

  it('treats a rug cell as free', () => {
    const rug = entry('r', 'rug', 2, 3);
    expect(nearestFree([rug], { x: 2.5, z: 3.5 })).toEqual({ x: 2, z: 3 });
  });

  it('clamps a tap outside the floor to the nearest edge cell', () => {
    expect(nearestFree([], { x: 20, z: 3.5 })).toEqual({ x: 7, z: 3 });
  });
});
