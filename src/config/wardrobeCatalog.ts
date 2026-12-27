// config/wardrobeCatalog.ts
//
// MIRROR of backend/src/config/wardrobeCatalog.js (wardrobeCatalog.test.ts
// compares the two): the penguin's colours, hats, shoes and clothes, so the
// wardrobe can show prices and dress him without a round-trip. The server
// re-checks every purchase and look.

export type WardrobeSlot = 'color' | 'hat' | 'shoes' | 'outfit';
export type WardrobeCurrency = 'bitAward' | 'cream';

export interface WardrobeItem {
  id: string;
  slot: WardrobeSlot;
  /** colours only: his back and flippers */
  hex?: string;
  price: number;
  currency: WardrobeCurrency;
  starter?: boolean;
}

export interface PenguinLook {
  color: string;
  hat: string | null;
  shoes: string | null;
  outfit: string | null;
}

export const WARDROBE_SLOTS: readonly WardrobeSlot[] = Object.freeze(['color', 'hat', 'shoes', 'outfit']);

export const WARDROBE_ITEMS: readonly WardrobeItem[] = Object.freeze([
  // colours: `hex` is his back and flippers; the belly stays white
  { id: 'blue', slot: 'color', hex: '#3f7fea', price: 0, currency: 'bitAward', starter: true },
  { id: 'black', slot: 'color', hex: '#25272e', price: 3, currency: 'cream' },
  { id: 'pink', slot: 'color', hex: '#e3789f', price: 4, currency: 'cream' },
  { id: 'white', slot: 'color', hex: '#dfe6ee', price: 10, currency: 'cream' },
  // hats
  { id: 'beanie', slot: 'hat', price: 15, currency: 'bitAward' },
  { id: 'cap', slot: 'hat', price: 20, currency: 'bitAward' },
  { id: 'santa', slot: 'hat', price: 3, currency: 'cream' },
  { id: 'tophat', slot: 'hat', price: 5, currency: 'cream' },
  { id: 'crown', slot: 'hat', price: 15, currency: 'cream' },
  { id: 'beret', slot: 'hat', price: 18, currency: 'bitAward' },
  { id: 'party', slot: 'hat', price: 2, currency: 'cream' },
  { id: 'viking', slot: 'hat', price: 12, currency: 'cream' },
  { id: 'headphones', slot: 'hat', price: 4, currency: 'cream' },
  { id: 'goggles', slot: 'hat', price: 20, currency: 'bitAward' },
  { id: 'graduate', slot: 'hat', price: 6, currency: 'cream' },
  { id: 'captain', slot: 'hat', price: 8, currency: 'cream' },
  // shoes
  { id: 'rainboots', slot: 'shoes', price: 15, currency: 'bitAward' },
  { id: 'sneakers', slot: 'shoes', price: 2, currency: 'cream' },
  { id: 'valenki', slot: 'shoes', price: 3, currency: 'cream' },
  { id: 'skates', slot: 'shoes', price: 8, currency: 'cream' },
  // clothes
  { id: 'scarf', slot: 'outfit', price: 12, currency: 'bitAward' },
  { id: 'bowtie', slot: 'outfit', price: 15, currency: 'bitAward' },
  { id: 'sweater', slot: 'outfit', price: 4, currency: 'cream' },
  { id: 'cape', slot: 'outfit', price: 10, currency: 'cream' },
  { id: 'medal', slot: 'outfit', price: 20, currency: 'bitAward' },
  { id: 'backpack', slot: 'outfit', price: 5, currency: 'cream' },
]);

const BY_ID = new Map(WARDROBE_ITEMS.map((i) => [i.id, i]));

export function getWardrobeItem(id: unknown): WardrobeItem | null {
  return typeof id === 'string' ? BY_ID.get(id) ?? null : null;
}

/** What every penguin wears before anything is bought. */
export const DEFAULT_PENGUIN_LOOK: Readonly<PenguinLook> = Object.freeze({ color: 'blue', hat: null, shoes: null, outfit: null });

/** Owned from the start, never sold. */
export const STARTER_ITEM_IDS: readonly string[] = Object.freeze(WARDROBE_ITEMS.filter((i) => i.starter).map((i) => i.id));

/**
 * A look as sent by a client, checked: every slot present, each item of that
 * slot and owned (`owned` includes the starters), colour never empty. Returns
 * the clean look, or a string saying what is wrong.
 */
export function lookProblem(look: unknown, owned: readonly string[]): string | { look: PenguinLook } {
  if (!look || typeof look !== 'object' || Array.isArray(look)) return 'look must be an object';
  const given = look as Record<string, unknown>;
  const have = new Set([...STARTER_ITEM_IDS, ...owned]);
  const clean: Record<string, string | null> = {};
  for (const slot of WARDROBE_SLOTS) {
    const id = given[slot];
    if (id === null && slot !== 'color') {
      clean[slot] = null;
      continue;
    }
    const item = getWardrobeItem(id);
    if (!item || item.slot !== slot) return `unknown ${slot}`;
    if (!have.has(item.id)) return `${item.id} is not owned`;
    clean[slot] = item.id;
  }
  const extra = Object.keys(given).filter((k) => !WARDROBE_SLOTS.includes(k as WardrobeSlot));
  if (extra.length) return `unexpected field ${extra[0]}`;
  return { look: clean as unknown as PenguinLook };
}

/** A stored look made safe to show: unknown or unowned ids fall back to the default. */
export function normalizeLook(stored: unknown, owned: readonly string[]): PenguinLook {
  const have = new Set([...STARTER_ITEM_IDS, ...owned]);
  const out: PenguinLook = { ...DEFAULT_PENGUIN_LOOK };
  if (!stored || typeof stored !== 'object') return out;
  const given = stored as Record<string, unknown>;
  for (const slot of WARDROBE_SLOTS) {
    const item = getWardrobeItem(given[slot]);
    if (item && item.slot === slot && have.has(item.id)) (out as unknown as Record<string, string>)[slot] = item.id;
  }
  return out;
}
