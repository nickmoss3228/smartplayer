import { describe, it, expect } from 'vitest';

import { WARDROBE_ITEMS, WARDROBE_SLOTS, DEFAULT_PENGUIN_LOOK, STARTER_ITEM_IDS, lookProblem, normalizeLook } from './wardrobeCatalog';
import {
  WARDROBE_ITEMS as SERVER_ITEMS,
  WARDROBE_SLOTS as SERVER_SLOTS,
  DEFAULT_PENGUIN_LOOK as SERVER_DEFAULT,
  STARTER_ITEM_IDS as SERVER_STARTERS,
  lookProblem as serverLookProblem,
  normalizeLook as serverNormalizeLook,
} from '../../backend/src/config/wardrobeCatalog.js';

describe('wardrobe catalog mirror', () => {
  it('matches the server catalog', () => {
    expect(WARDROBE_ITEMS).toEqual(SERVER_ITEMS);
    expect(WARDROBE_SLOTS).toEqual(SERVER_SLOTS);
    expect(DEFAULT_PENGUIN_LOOK).toEqual(SERVER_DEFAULT);
    expect(STARTER_ITEM_IDS).toEqual(SERVER_STARTERS);
  });

  it('has unique ids, a colour per item of that slot, and blue as the only free starter', () => {
    const ids = WARDROBE_ITEMS.map((i) => i.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const item of WARDROBE_ITEMS) {
      expect(WARDROBE_SLOTS).toContain(item.slot);
      if (item.slot === 'color') expect(item.hex).toMatch(/^#[0-9a-f]{6}$/);
      if (!item.starter) expect(item.price).toBeGreaterThan(0);
    }
    expect(STARTER_ITEM_IDS).toEqual(['blue']);
  });

  it('checks looks the way the server does', () => {
    const cases: [unknown, string[]][] = [
      [{ color: 'blue', hat: null, shoes: null, outfit: null }, []],
      [{ color: 'pink', hat: null, shoes: null, outfit: null }, []],
      [{ color: 'pink', hat: 'crown', shoes: null, outfit: 'scarf' }, ['pink', 'crown', 'scarf']],
      [{ color: null, hat: null, shoes: null, outfit: null }, []],
      [{ color: 'blue', hat: 'scarf', shoes: null, outfit: null }, ['scarf']],
      [{ color: 'blue', hat: null, shoes: null }, []],
      [{ color: 'blue', hat: null, shoes: null, outfit: null, price: 0 }, []],
      ['blue', []],
    ];
    for (const [look, owned] of cases) expect(lookProblem(look, owned)).toEqual(serverLookProblem(look, owned));
    expect(normalizeLook({ color: 'pink', hat: 'crown' }, ['crown'])).toEqual(
      serverNormalizeLook({ color: 'pink', hat: 'crown' }, ['crown']),
    );
    expect(normalizeLook({ color: 'pink', hat: 'crown' }, ['crown'])).toEqual({ ...DEFAULT_PENGUIN_LOOK, hat: 'crown' });
  });
});
