// backend/src/api/house.ts
//
// The penguin's house as it travels over the wire: the body every house
// endpoint answers with, and the bodies the mutating ones accept. Same rules
// as wallet.ts: import only zod and siblings, describe the JSON, only ever ADD
// optional fields to a response.

import { z } from "zod";
import { Wallet, StaleSoon } from "./wallet.js";

/** One thing in the house: which catalog item, where on the floor grid, turned how many quarters. */
export const HouseEntry = z.object({
  uid: z.string(),
  itemId: z.string(),
  x: z.number(),
  z: z.number(),
  /** Quarter turns, 0-3. */
  rot: z.number(),
});
export type HouseEntry = z.infer<typeof HouseEntry>;

/** The house itself, as every house endpoint serialises it. */
export const HouseState = z.object({
  layout: z.array(HouseEntry),
  /** The last Moscow day ("YYYY-MM-DD") he has had his milk for. */
  fedThrough: z.string(),
  /** The fridge ran out: he is hungry until the learner earns more milk. */
  hungry: z.boolean(),
  /** Glasses of milk in the fridge (the bitAward balance). */
  milk: z.number().int(),
  /** Cream in the wallet. */
  cream: z.number().int(),
  /** How many more days the fed-ahead days and the milk feed him. */
  daysOfMilk: z.number().int(),
  /** The next milk and the next cream to go stale, or null when there is none. */
  staleSoon: z.object({
    milk: StaleSoon.nullable(),
    cream: StaleSoon.nullable(),
  }),
  /** He ate an ice cream today and is happy for it. */
  treat: z.boolean(),
  /** The fireplace has been stoked and the house is warm today. */
  warm: z.boolean(),
  /** The last Moscow day the house stays warm, or null when it never was. */
  warmThrough: z.string().nullable(),
  /** Milk given back for the old house's furniture; 0 if none. */
  furnitureRefund: z.number().int(),
  /** The colours of the room: "classic", or one a level opened. */
  roomLook: z.string().optional(),
  /** Ids from ./houseShop.ts bought for the home. */
  owned: z.array(z.string()).optional(),
  /** Slot -> the item standing in it (houseShop.ts Placed). */
  placed: z.record(z.string(), z.string().nullable()).optional(),
});
export type HouseState = z.infer<typeof HouseState>;

/**
 * The answer to GET /api/progress/house and to every successful house action
 * (items, layout, churn, feed, ice-cream, drink, fire).
 */
export const HouseResponse = z.object({
  house: HouseState,
  wallet: Wallet,
});
export type HouseResponse = z.infer<typeof HouseResponse>;

/** POST /api/progress/house/items (the furniture shop is closed: it answers 410). */
export const BuyHouseItemBody = z.object({
  itemId: z.string(),
  x: z.number(),
  z: z.number(),
  rot: z.number(),
});
export type BuyHouseItemBody = z.infer<typeof BuyHouseItemBody>;

/** PUT /api/progress/house/layout: the same things, by uid, moved and turned. */
export const SaveHouseLayoutBody = z.object({
  layout: z.array(HouseEntry),
});
export type SaveHouseLayoutBody = z.infer<typeof SaveHouseLayoutBody>;

/** POST /api/progress/house/shop: buys the item and puts it in its slot. */
export const BuyShopItemBody = z.object({ itemId: z.string().max(40) });
export type BuyShopItemBody = z.infer<typeof BuyShopItemBody>;

/** PUT /api/progress/house/placed: what stands in a slot, or null to clear it. */
export const PlaceShopItemBody = z.object({ slot: z.string().max(20), itemId: z.string().max(40).nullable() });
export type PlaceShopItemBody = z.infer<typeof PlaceShopItemBody>;

/** PUT /api/progress/house/look */
export const RoomLookBody = z.object({ look: z.string().max(40) });
export type RoomLookBody = z.infer<typeof RoomLookBody>;

/** POST /api/progress/house/churn */
export const ChurnBody = z.object({
  to: z.literal("cream"),
});
export type ChurnBody = z.infer<typeof ChurnBody>;

/** POST /api/progress/house/feed */
export const FeedBody = z.object({
  currency: z.literal("cream"),
});
export type FeedBody = z.infer<typeof FeedBody>;

/** The 402 a house action answers with when the learner is short: no house, just the wallet. */
export const HouseShortResponse = z.object({
  message: z.string(),
  wallet: Wallet,
});
export type HouseShortResponse = z.infer<typeof HouseShortResponse>;
