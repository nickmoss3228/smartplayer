import { describe, expect, it } from 'vitest';
import { ARCHICAD_LIVING } from './archicadLiving';
import { deriveLiving } from './livingLayout';
import { insidePolygon, type Floor } from './roomGeometry';

/** Does the walk from `from` along `path` stay out of every piece's margin, its last step included? */
function staysClear(keep: readonly (readonly Floor[])[], from: Floor, path: readonly Floor[]) {
  let a = from;
  for (const b of path) {
    for (let k = 1; k <= 20; k++) {
      const p = { x: a.x + ((b.x - a.x) * k) / 20, z: a.z + ((b.z - a.z) * k) / 20 };
      if (keep.some((q) => insidePolygon(q, p))) return false;
    }
    a = b;
  }
  return true;
}

// A spot inside a piece's margin has no way round that piece: he walks straight through it. Moving
// the furniture (placement.archicad.json) can do this to the places by the fire.
describe('the ArchiCAD house: the places by the fire', () => {
  const L = deriveLiving(ARCHICAD_LIVING);
  const home = ARCHICAD_LIVING.home;

  it('he can stand where he warms up and where he throws a log on from', () => {
    expect(L.paths.free(L.warm.to!)).toBe(true);
    expect(L.paths.free(L.stoke.to!)).toBe(true);
  });

  it('he walks to the fire from the room and from the log basket without going through the armchair', () => {
    expect(staysClear(L.paths.keep, home, L.paths.route(home, L.warm.to!))).toBe(true);
    const basket = L.basketStand;
    expect(staysClear(L.paths.keep, basket, L.paths.route(basket, L.stoke.to!))).toBe(true);
  });
});
