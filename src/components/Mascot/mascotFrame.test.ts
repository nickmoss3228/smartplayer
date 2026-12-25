import { readFileSync } from 'node:fs';
import { PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { ROOM, viewOffset } from './mascotFrame';

const camera = (room: boolean) => {
  const c = new PerspectiveCamera(32, 7 / 9, 0.1, 50);
  c.position.set(-2.1, 1.9, 5.6);
  c.lookAt(0, 1.15, 0);
  if (room) c.setViewOffset(...viewOffset);
  c.aspect = 7 / 9; // what the canvas sets on every resize
  c.updateProjectionMatrix();
  c.updateMatrixWorld();
  return c;
};
/** Where a point lands, as shares of the box from its top left corner. */
const inBox = (p: Vector3, room: boolean) => {
  const v = p.clone().project(camera(room));
  const x = (v.x + 1) / 2;
  const y = (1 - v.y) / 2;
  const total = 1 + 2 * ROOM.side;
  return room ? [x * total - ROOM.side, y * total - ROOM.top] : [x, y];
};

describe('the room round the penguin', () => {
  it('leaves him where he was, as big as he was', () => {
    for (const p of [new Vector3(0, 0, 0), new Vector3(0, 2.3, 0), new Vector3(0.8, 1.2, 0.3), new Vector3(-0.8, 1, 0)]) {
      const before = inBox(p, false);
      const after = inBox(p, true);
      expect(after[0]).toBeCloseTo(before[0], 5);
      expect(after[1]).toBeCloseTo(before[1], 5);
    }
  });

  it('keeps the canvas at 7:9', () => {
    expect(ROOM.top + ROOM.bottom).toBeCloseTo(2 * ROOM.side, 6);
  });

  it('the canvas fills its box whatever size three.js last gave it', () => {
    // Without this rule he is cut off while his box shrinks (the walk back from the glass).
    const css = readFileSync('src/App.css', 'utf8');
    expect(css).toMatch(/\.mascot-canvas canvas \{\s*width: 100% !important;\s*height: 100% !important;/);
    expect(readFileSync('src/components/Mascot/MascotScene.tsx', 'utf8')).toContain('className="mascot-canvas"');
  });
});
