// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { FURNITURE_SLOTS, SHOP_ITEMS, type Placed } from '../../config/houseShop';
import { cabinLiving } from './cabinLiving';
import { deriveLiving } from './livingLayout';
import { insidePolygon, type Floor } from './roomGeometry';

const EVERYTHING = SHOP_ITEMS.map((i) => i.id);

/** Every way to furnish the cabin: each slot empty or holding one of its things. */
const ways: Placed[] = FURNITURE_SLOTS.reduce<Placed[]>(
  (all, slot) => {
    const options = [null, ...SHOP_ITEMS.filter((i) => i.slot === slot).map((i) => i.id)];
    return all.flatMap((p) => options.map((id) => ({ ...p, [slot]: id })));
  },
  [{ home: 'cabin' }],
);

/** Does the walk from `from` along `path` stay out of every piece's margin? */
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

describe('the cabin, however it is furnished', () => {
  it('he can walk to everything there is to do in it', () => {
    const stuck = new Set<string>();
    for (const placed of ways) {
      const spec = cabinLiving(placed, EVERYTHING);
      const L = deriveLiving(spec);
      const home = L.paths.settle(spec.home);
      const places: Record<string, Floor> = {
        door: L.entry,
        window: L.window.to!,
        snow: L.snowWatch.to!,
        ...(spec.hearth ? { fire: L.warm.to!, stoke: L.stoke.to!, basket: L.basketStand } : {}),
      };
      for (const s of L.seats) places[s.id] = L.paths.settle(s.approach);
      for (const [name, at] of Object.entries(places)) {
        if (!L.paths.free(at) || !staysClear(L.paths.keep, home, L.paths.route(home, at))) stuck.add(`${name}: ${JSON.stringify(placed)}`);
      }
    }
    expect([...stuck].slice(0, 5)).toEqual([]);
  });

  it('has a fire only once something that burns stands there, and only what is owned', () => {
    expect(cabinLiving({}, []).hearth).toBe(false);
    expect(cabinLiving({ heat: 'stove' }, ['stove']).hearth).toBe(true);
    expect(cabinLiving({ heat: 'stove' }, []).hearth).toBe(false);
  });

  it('the same choice is the same room, so its paths are worked out once', () => {
    expect(cabinLiving({ seat: 'chair' }, ['chair'])).toBe(cabinLiving({ seat: 'chair', home: 'cabin' }, ['chair', 'stove']));
  });
});
