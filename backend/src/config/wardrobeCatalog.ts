// config/wardrobeCatalog.js
//
// The penguin's wardrobe: the colours he can be and the hats, shoes and
// clothes he can wear. It replaced the voxel character creator
// (config/characterLook.js), and the penguin is now every learner's picture.
// MIRRORED by src/config/wardrobeCatalog.ts (wardrobeCatalog.test.ts there
// compares the two); the server prices everything from here and a client
// never sends a price.
//
// Everything is bought, colours too, each in ONE currency by tier like the
// house shop (config/houseCatalog.js): milk (bitAward) for small things, cream
// for the bigger ones, and the most cream (8-15) for the rare ones. Blue, the colour he was made in, is
// free and owned from the start. The prices are placeholders the user will tune.
//
// Slots: one colour, at most one hat, one pair of shoes, one outfit. The 3D
// model (assets-src/mascot/build_penguin.py) has a prop named `wear_<id>` for
// every item that is not a colour; the colours recolour his back (Clay.Body).

export type WardrobeSlot = "color" | "hat" | "shoes" | "outfit";
export type WardrobeCurrency = "bitAward" | "cream";

export interface WardrobeItem {
  id: string;
  slot: WardrobeSlot;
  /** Colours only: his back and flippers. */
  hex?: string;
  price: number;
  currency: WardrobeCurrency;
  starter?: boolean;
}

/** What he wears: an item id per slot, or null for nothing (the colour is never null). */
export type PenguinLook = Record<WardrobeSlot, string | null>;

export const WARDROBE_SLOTS: readonly WardrobeSlot[] = Object.freeze(["color", "hat", "shoes", "outfit"]);

export const WARDROBE_ITEMS: readonly WardrobeItem[] = Object.freeze([
  // colours: `hex` is his back and flippers; the belly stays white
  { id: "blue", slot: "color", hex: "#3f7fea", price: 0, currency: "bitAward", starter: true },
  { id: "black", slot: "color", hex: "#25272e", price: 3, currency: "cream" },
  { id: "pink", slot: "color", hex: "#e3789f", price: 4, currency: "cream" },
  { id: "white", slot: "color", hex: "#dfe6ee", price: 10, currency: "cream" },
  // hats
  { id: "beanie", slot: "hat", price: 15, currency: "bitAward" },
  { id: "cap", slot: "hat", price: 20, currency: "bitAward" },
  { id: "santa", slot: "hat", price: 3, currency: "cream" },
  { id: "tophat", slot: "hat", price: 5, currency: "cream" },
  { id: "crown", slot: "hat", price: 15, currency: "cream" },
  { id: "beret", slot: "hat", price: 18, currency: "bitAward" },
  { id: "party", slot: "hat", price: 2, currency: "cream" },
  { id: "viking", slot: "hat", price: 12, currency: "cream" },
  { id: "headphones", slot: "hat", price: 4, currency: "cream" },
  { id: "goggles", slot: "hat", price: 20, currency: "bitAward" },
  { id: "graduate", slot: "hat", price: 6, currency: "cream" },
  { id: "captain", slot: "hat", price: 8, currency: "cream" },
  // shoes
  { id: "rainboots", slot: "shoes", price: 15, currency: "bitAward" },
  { id: "sneakers", slot: "shoes", price: 2, currency: "cream" },
  { id: "valenki", slot: "shoes", price: 3, currency: "cream" },
  { id: "skates", slot: "shoes", price: 8, currency: "cream" },
  // clothes
  { id: "scarf", slot: "outfit", price: 12, currency: "bitAward" },
  { id: "bowtie", slot: "outfit", price: 15, currency: "bitAward" },
  { id: "sweater", slot: "outfit", price: 4, currency: "cream" },
  { id: "cape", slot: "outfit", price: 10, currency: "cream" },
  { id: "medal", slot: "outfit", price: 20, currency: "bitAward" },
  { id: "backpack", slot: "outfit", price: 5, currency: "cream" },
]);

const BY_ID = new Map(WARDROBE_ITEMS.map((i): [string, WardrobeItem] => [i.id, i]));

export function getWardrobeItem(id: unknown): WardrobeItem | null {
  return typeof id === "string" ? BY_ID.get(id) ?? null : null;
}

/** What every penguin wears before anything is bought. */
export const DEFAULT_PENGUIN_LOOK: Readonly<PenguinLook> = Object.freeze({ color: "blue", hat: null, shoes: null, outfit: null });

/** Owned from the start, never sold. */
export const STARTER_ITEM_IDS: readonly string[] = Object.freeze(WARDROBE_ITEMS.filter((i) => i.starter).map((i) => i.id));

/**
 * A look as sent by a client, checked: every slot present, each item of that
 * slot and owned (`owned` includes the starters), colour never empty. Returns
 * the clean look, or a string saying what is wrong.
 */
export function lookProblem(look: unknown, owned: Iterable<string>): string | { look: PenguinLook } {
  if (!look || typeof look !== "object" || Array.isArray(look)) return "look must be an object";
  const have = new Set([...STARTER_ITEM_IDS, ...owned]);
  const asked = look as Record<string, unknown>; // a plain object, checked just above
  const clean = {} as PenguinLook; // every slot is set in the loop, or a string is returned
  for (const slot of WARDROBE_SLOTS) {
    const id = asked[slot];
    if (id === null && slot !== "color") {
      clean[slot] = null;
      continue;
    }
    const item = getWardrobeItem(id);
    if (!item || item.slot !== slot) return `unknown ${slot}`;
    if (!have.has(item.id)) return `${item.id} is not owned`;
    clean[slot] = item.id;
  }
  const extra = Object.keys(look).filter((k) => !(WARDROBE_SLOTS as readonly string[]).includes(k));
  if (extra.length) return `unexpected field ${extra[0]}`;
  return { look: clean };
}

/** A stored look made safe to show: unknown or unowned ids fall back to the default. */
export function normalizeLook(stored: unknown, owned: Iterable<string>): PenguinLook {
  const have = new Set([...STARTER_ITEM_IDS, ...owned]);
  const out = { ...DEFAULT_PENGUIN_LOOK };
  if (!stored || typeof stored !== "object") return out;
  const saved = stored as Record<string, unknown>; // an object, checked just above
  for (const slot of WARDROBE_SLOTS) {
    const item = getWardrobeItem(saved[slot]);
    if (item && item.slot === slot && have.has(item.id)) out[slot] = item.id;
  }
  return out;
}
