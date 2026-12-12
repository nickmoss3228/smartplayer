import { describe, expect, it } from 'vitest';
import { clampToPolygon, floorToPicture, insidePolygon, inRect, pictureToFloor, worldToPicture } from './roomGeometry';
import { ROOM } from './roomLayout';

const cam = ROOM.camera;
const aspect = ROOM.aspect;

describe('roomGeometry', () => {
  it('puts the horizon where the painting has it', () => {
    const far = worldToPicture(cam, aspect, 0, cam.eye, -1000);
    expect(far[1]).toBeCloseTo(cam.horizon, 4);
    expect(far[0]).toBeCloseTo(0.5, 4);
  });

  it('a floor point goes to the picture and back', () => {
    for (const f of [{ x: 0, z: -3 }, { x: 1.1, z: -2.4 }, { x: -0.7, z: -5.5 }]) {
      const back = pictureToFloor(cam, aspect, floorToPicture(cam, aspect, f));
      expect(back!.x).toBeCloseTo(f.x, 6);
      expect(back!.z).toBeCloseTo(f.z, 6);
    }
  });

  it('matches the placeholder painting (make_placeholder.py printed these)', () => {
    // the pouf stands at (-1.2, -4.3) in the script's world
    const pouf = floorToPicture(cam, aspect, { x: -1.2, z: -4.3 });
    expect(pouf[0]).toBeCloseTo(0.1364, 3);
    expect(pouf[1]).toBeCloseTo(0.6372, 3);
  });

  it('has no floor at or above the horizon', () => {
    expect(pictureToFloor(cam, aspect, [0.5, 0.2])).toBeNull();
    expect(pictureToFloor(cam, aspect, [0.5, 0.8])).not.toBeNull();
  });

  it('keeps a point inside the walk area, or pulls it to the edge', () => {
    const sq = [{ x: -1, z: -1 }, { x: 1, z: -1 }, { x: 1, z: -3 }, { x: -1, z: -3 }];
    expect(clampToPolygon(sq, { x: 0.2, z: -2 })).toEqual({ x: 0.2, z: -2 });
    const out = clampToPolygon(sq, { x: 3, z: -2 });
    expect(out.x).toBeLessThan(1);
    expect(out.x).toBeGreaterThan(0.95);
    expect(insidePolygon(sq, out)).toBe(true);
  });

  it('the walk area, home and seat approaches are all on the floor and inside', () => {
    const poly = ROOM.walk.map((p) => pictureToFloor(cam, aspect, p)!);
    expect(poly.every(Boolean)).toBe(true);
    expect(insidePolygon(poly, pictureToFloor(cam, aspect, ROOM.home)!)).toBe(true);
    for (const s of ROOM.seats) expect(insidePolygon(poly, pictureToFloor(cam, aspect, s.approach)!)).toBe(true);
  });

  it('tests rectangles', () => {
    expect(inRect([0.5, 0.5], [[0.4, 0.4], [0.6, 0.6]])).toBe(true);
    expect(inRect([0.7, 0.5], [[0.4, 0.4], [0.6, 0.6]])).toBe(false);
  });
});
