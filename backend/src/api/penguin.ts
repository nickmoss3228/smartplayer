// backend/src/api/penguin.ts
//
// The penguin's wardrobe as it travels over the wire. Same rules as wallet.ts:
// import only zod and siblings, describe the JSON, only ever ADD optional
// fields to a response.

import { z } from "zod";
import { Wallet } from "./wallet.js";

/** What he wears: item ids, null for an empty slot (colour is never empty). */
export const PenguinLook = z.object({
  color: z.string(),
  hat: z.string().nullable(),
  shoes: z.string().nullable(),
  outfit: z.string().nullable(),
});
export type PenguinLook = z.infer<typeof PenguinLook>;

export const PenguinState = z.object({
  look: PenguinLook,
  ownedItemIds: z.array(z.string()),
});
export type PenguinState = z.infer<typeof PenguinState>;

/** The answer to GET /api/progress/penguin, POST .../penguin/items and PUT .../penguin/look. */
export const PenguinResponse = z.object({
  penguin: PenguinState,
  wallet: Wallet,
});
export type PenguinResponse = z.infer<typeof PenguinResponse>;

/** POST /api/progress/penguin/items: buys one item and wears it unless `wear` is false. */
export const BuyWardrobeItemBody = z.object({
  itemId: z.string(),
  wear: z.boolean().optional(),
});
export type BuyWardrobeItemBody = z.infer<typeof BuyWardrobeItemBody>;

/** PUT /api/progress/penguin/look */
export const SavePenguinLookBody = z.object({
  look: PenguinLook,
});
export type SavePenguinLookBody = z.infer<typeof SavePenguinLookBody>;
