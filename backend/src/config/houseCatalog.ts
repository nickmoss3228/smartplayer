// config/houseCatalog.js
//
// The penguin's house: what can be bought for it, how big each thing is on the
// floor grid, and the rules a layout must keep. MIRRORED by
// src/config/houseCatalog.ts (houseCatalog.test.ts there compares the two), so
// the client can draw the house and quote prices without a round-trip; the
// server re-checks everything here when a request lands, and a client never
// sends a price.
//
// Each item is priced in ONE currency, by tier (config/currency.js): milk
// (bitAward, 1 = a glass) for small things, cream for furniture, and the most
// cream (8-15) for the rare things, which were priced in ice cream until
// 2026-12-18. The numbers are placeholders the user will tune.

export type HouseCurrency = "bitAward" | "cream";

export interface HouseItem {
  id: string;
  price: number;
  currency: HouseCurrency;
  w: number;
  d: number;
  flat?: boolean;
  starter?: boolean;
}

/** One thing standing in a house: `rot` is quarter turns, 0 to 3. */
export interface PlacedItem {
  uid: string;
  itemId: string;
  x: number;
  z: number;
  rot: number;
}

export interface MilkContainer {
  id: string;
  glasses: number;
}

/** The floor, in cells. x runs along the back wall, z out towards the viewer. */
export const HOUSE_GRID = Object.freeze({ w: 8, d: 8 });

/** Glasses the penguin drinks a day, out of the fridge (helpers/penguinDrink.js). */
export const DAILY_DRINK = 1;

/** How a balance is shown in the fridge: the biggest containers that fit. */
export const MILK_CONTAINERS: readonly MilkContainer[] = Object.freeze([
  { id: "churn", glasses: 100 },
  { id: "jug", glasses: 25 },
  { id: "bottle", glasses: 5 },
  { id: "glass", glasses: 1 },
]);

/** Most things one house can hold, so a layout stays a small document. */
export const MAX_HOUSE_ITEMS = 60;

/** The fireplace burns milk: FIRE.fuel glasses keep the house warm for FIRE.days days. Placeholders. */
export const FIRE = Object.freeze({ fuel: 10, days: 7 });

/**
 * w x d: footprint in cells at rotation 0. flat: lies on the floor (a rug), so
 * solid things can stand on it, but two flat things cannot share a cell.
 * starter: in every house from the start, never sold (the fridge holds the milk).
 */
export const HOUSE_ITEMS: readonly HouseItem[] = Object.freeze([
  { id: "fridge", price: 0, currency: "bitAward", w: 1, d: 1, starter: true },
  // milk: the small things
  { id: "plant", price: 8, currency: "bitAward", w: 1, d: 1 },
  { id: "rug", price: 10, currency: "bitAward", w: 2, d: 2, flat: true },
  { id: "stool", price: 10, currency: "bitAward", w: 1, d: 1 },
  { id: "snowman", price: 12, currency: "bitAward", w: 1, d: 1 },
  { id: "lamp", price: 15, currency: "bitAward", w: 1, d: 1 },
  { id: "gifts", price: 15, currency: "bitAward", w: 1, d: 1 },
  { id: "fishbowl", price: 18, currency: "bitAward", w: 1, d: 1 },
  // cream: the furniture
  { id: "table", price: 2, currency: "cream", w: 2, d: 1 },
  { id: "armchair", price: 3, currency: "cream", w: 1, d: 1 },
  { id: "rocker", price: 3, currency: "cream", w: 1, d: 1 },
  { id: "bookshelf", price: 3, currency: "cream", w: 2, d: 1 },
  { id: "xmastree", price: 4, currency: "cream", w: 1, d: 1 },
  { id: "bed", price: 4, currency: "cream", w: 2, d: 3 },
  { id: "sofa", price: 4, currency: "cream", w: 3, d: 1 },
  { id: "fireplace", price: 5, currency: "cream", w: 2, d: 1 },
  { id: "tv", price: 5, currency: "cream", w: 2, d: 1 },
  // the most cream: the rare things
  { id: "aquarium", price: 8, currency: "cream", w: 2, d: 1 },
  { id: "piano", price: 10, currency: "cream", w: 2, d: 1 },
  { id: "pool", price: 12, currency: "cream", w: 3, d: 3 },
  { id: "slide", price: 15, currency: "cream", w: 2, d: 3 },
]);

const BY_ID = new Map(HOUSE_ITEMS.map((i): [string, HouseItem] => [i.id, i]));

export function getHouseItem(id: unknown): HouseItem | null {
  return typeof id === "string" ? BY_ID.get(id) ?? null : null;
}

/** The footprint after turning a quarter `rot` times. */
export function footprint(item: HouseItem, rot: number): { w: number; d: number } {
  return rot % 2 ? { w: item.d, d: item.w } : { w: item.w, d: item.d };
}

/** A new house: the fridge in the back left corner. */
export function starterLayout(): PlacedItem[] {
  return [{ uid: "fridge", itemId: "fridge", x: 0, z: 0, rot: 0 }];
}

const UID = /^[a-z0-9]{1,16}$/;
const isCell = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n) && n >= 0;

/**
 * Why a layout is not allowed, or null when it is: every entry known and well
 * formed, inside the floor, no two solid things (or two flat things) on one
 * cell, unique ids, and exactly one of each starter.
 */
export function layoutProblem(layout: unknown): string | null {
  if (!Array.isArray(layout)) return "not a list";
  if (layout.length > MAX_HOUSE_ITEMS) return "too many things";
  const uids = new Set<string>();
  const taken = { flat: new Set<number>(), solid: new Set<number>() };
  const starters = new Map<string, number>();
  for (const e of layout) {
    if (!e || typeof e !== "object") return "bad entry";
    const item = getHouseItem(e.itemId);
    if (!item) return "unknown item";
    if (typeof e.uid !== "string" || !UID.test(e.uid) || uids.has(e.uid)) return "bad id";
    uids.add(e.uid);
    if (!isCell(e.x) || !isCell(e.z) || ![0, 1, 2, 3].includes(e.rot)) return "bad position";
    const { w, d } = footprint(item, e.rot);
    if (e.x + w > HOUSE_GRID.w || e.z + d > HOUSE_GRID.d) return "outside the house";
    const layer = item.flat ? taken.flat : taken.solid;
    for (let x = e.x; x < e.x + w; x++) {
      for (let z = e.z; z < e.z + d; z++) {
        const cell = x * 100 + z;
        if (layer.has(cell)) return "overlap";
        layer.add(cell);
      }
    }
    if (item.starter) starters.set(item.id, (starters.get(item.id) ?? 0) + 1);
  }
  for (const item of HOUSE_ITEMS) {
    if (item.starter && starters.get(item.id) !== 1) return "missing starter";
  }
  return null;
}

/** A balance as containers, biggest first: 37 -> jug 1, bottle 2, glass 2. */
export function milkContainers(glasses: number | null | undefined): { id: string; count: number }[] {
  let left = Math.max(0, Math.floor(glasses || 0));
  return MILK_CONTAINERS.map(({ id, glasses: size }) => {
    const count = Math.floor(left / size);
    left -= count * size;
    return { id, count };
  }).filter((c) => c.count > 0);
}
