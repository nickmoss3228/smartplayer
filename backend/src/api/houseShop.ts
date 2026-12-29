// backend/src/api/houseShop.ts
//
// What the penguin's home can be made of: the furniture of the log cabin, and
// the two houses. ONE copy: the server prices and checks every purchase by it,
// and the frontend shows it (imported by VALUE, like ./economyMath.ts, so
// nothing may be imported here at runtime).
//
// Each slot holds one thing at a time and goes from cheap to better: a small
// stove, then a fireplace. Small things cost milk, big ones cream, as in the
// wardrobe. Everything bought stays owned, so the old one can be put back.

export type ShopSlot = "home" | "heat" | "seat" | "rug" | "table" | "picture" | "garland" | "tree";
export type ShopCurrency = "bitAward" | "cream";

export interface ShopItem {
  id: string;
  slot: ShopSlot;
  price: number;
  currency: ShopCurrency;
  /** Owned from the start, never sold. */
  starter?: boolean;
  /** Has to be owned first. */
  needs?: readonly string[];
}

/** Cheap first within a slot: this order is the way up. */
export const SHOP_ITEMS: readonly ShopItem[] = [
  { id: "stove", slot: "heat", price: 10, currency: "bitAward" },
  { id: "fireplace", slot: "heat", price: 4, currency: "cream" },
  { id: "chair", slot: "seat", price: 8, currency: "bitAward" },
  { id: "armchair", slot: "seat", price: 3, currency: "cream" },
  { id: "mat", slot: "rug", price: 8, currency: "bitAward" },
  { id: "rug", slot: "rug", price: 2, currency: "cream" },
  { id: "crate", slot: "table", price: 6, currency: "bitAward" },
  { id: "coffeeTable", slot: "table", price: 2, currency: "cream" },
  { id: "picture", slot: "picture", price: 10, currency: "bitAward" },
  { id: "garland", slot: "garland", price: 12, currency: "bitAward" },
  { id: "tree", slot: "tree", price: 3, currency: "cream" },
  { id: "cabin", slot: "home", price: 0, currency: "bitAward", starter: true },
  { id: "bigHouse", slot: "home", price: 15, currency: "cream", needs: ["fireplace", "armchair"] },
];

/** The furniture slots, in the order the shop shows them. */
export const FURNITURE_SLOTS = ["heat", "seat", "rug", "table", "picture", "garland", "tree"] as const satisfies readonly ShopSlot[];
export type FurnitureSlot = (typeof FURNITURE_SLOTS)[number];

/** What stands in each slot; a slot left out, or null, is empty. */
export type Placed = Partial<Record<ShopSlot, string | null>>;

const BY_ID = new Map(SHOP_ITEMS.map((item) => [item.id, item]));

export const shopItem = (id: unknown): ShopItem | null => (typeof id === "string" ? BY_ID.get(id) ?? null : null);

export const ownsShopItem = (owned: readonly string[], id: string): boolean =>
  owned.includes(id) || BY_ID.get(id)?.starter === true;

/** What has to be bought before this can be. */
export const missingFor = (owned: readonly string[], item: ShopItem): string[] =>
  (item.needs ?? []).filter((id) => !ownsShopItem(owned, id));

/** The stored choice made safe: only owned things, each in its own slot, and always a home. */
export function cleanPlaced(owned: readonly string[], placed: Placed): Placed {
  const out: Placed = {};
  for (const [slot, id] of Object.entries(placed) as [ShopSlot, string | null][]) {
    const item = shopItem(id);
    if (item && item.slot === slot && ownsShopItem(owned, item.id)) out[slot] = item.id;
  }
  return { ...out, home: out.home ?? "cabin" };
}
