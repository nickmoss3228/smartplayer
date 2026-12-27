// controllers/penguin.controller.ts
//
// The penguin's wardrobe (config/wardrobeCatalog.js): colours, hats, shoes and
// clothes, every one bought in its own currency tier, then worn. The penguin
// is every learner's picture, so the look is also served with the players
// list and a player's page.
//
// A purchase names an item; its price comes from the catalog, never from the
// request, and it runs in one transaction that locks the wardrobe row, so an
// item is paid for once. Wearing checks that everything worn is owned.

import type { Response } from "express";
import type { AuthedRequest } from "../types/express.js";
import { db, penguin, users as usersRepo, wallet as walletRepo } from "../db/index.js";
import type { Tx } from "../db/index.js";
import type { UserPenguin } from "../db/schema.js";
import { DEFAULT_PENGUIN_LOOK, getWardrobeItem, lookProblem, normalizeLook } from "../config/wardrobeCatalog.js";
import { levelInfo } from "../api/economyMath.js";
import { isLevelGift, wardrobeFromLevel } from "../config/unlocks.js";
import { getEconomy } from "../helpers/economyStore.js";
import type { PenguinResponse, PenguinState } from "../api/penguin.js";

/** What was put on stays on: a look is checked when it is saved, not each time it is shown. */
const wearable = (row: Pick<UserPenguin, "look" | "ownedItemIds">) => [
  ...row.ownedItemIds,
  ...Object.values(row.look ?? {}).filter((id) => id !== null),
];

/** `gifts` are the pieces the learner's level has given them (config/unlocks.ts). */
function serialize(row: Pick<UserPenguin, "look" | "ownedItemIds">, gifts: string[]) {
  // colour is never empty (normalizeLook falls back to the default), though the catalog's type allows null
  return {
    look: normalizeLook(row.look, wearable(row)),
    ownedItemIds: [...new Set([...row.ownedItemIds, ...gifts])],
  } as PenguinState;
}

/** The look to show for a learner, from their stored row (or none yet). */
export function publicLook(row: Pick<UserPenguin, "look" | "ownedItemIds"> | null | undefined) {
  return row ? normalizeLook(row.look, wearable(row)) : { ...DEFAULT_PENGUIN_LOOK };
}

async function open(userId: string, tx: Tx) {
  const row = await penguin.loadForUpdate(userId, { ...DEFAULT_PENGUIN_LOOK } as UserPenguin["look"], tx);
  const wallet = await walletRepo.get(userId, tx);
  if (!wallet) return null;
  const economy = await getEconomy();
  const user = await usersRepo.findById(userId, tx);
  const gifts = wardrobeFromLevel(economy, levelInfo(economy, user?.xp ?? 0).level);
  return { row, wallet, gifts };
}

// GET /progress/penguin
export async function getPenguin(req: AuthedRequest, res: Response) {
  try {
    const out = await db().transaction(async (tx) => {
      const o = await open(req.user._id, tx);
      if (!o) return { status: 404, body: { message: "User not found" } };
      return { status: 200, body: { penguin: serialize(o.row, o.gifts), wallet: o.wallet } satisfies PenguinResponse };
    });
    res.status(out.status).json(out.body);
  } catch (error) {
    console.error("getPenguin error:", error);
    res.status(500).json({ message: "Server error" });
  }
}

// POST /progress/penguin/items  { itemId, wear?: boolean }
// Buys one item at the catalog price, in its own currency, and (by default)
// puts it on straight away.
export async function buyWardrobeItem(req: AuthedRequest, res: Response) {
  try {
    const userId = req.user._id;
    const { itemId, wear = true } = req.body ?? {};
    const item = getWardrobeItem(itemId);
    if (!item || item.starter) return res.status(400).json({ message: "Unknown item" });
    // A piece a level gives is free on reaching it and not for sale before.
    if (isLevelGift(await getEconomy(), item.id)) return res.status(409).json({ message: "This piece comes with a level" });
    const out = await db().transaction(async (tx) => {
      const o = await open(userId, tx);
      if (!o) return { status: 404, body: { message: "User not found" } };
      if (o.row.ownedItemIds.includes(item.id)) return { status: 409, body: { message: "Already owned" } };
      const wallet = await walletRepo.spendFrom(userId, item.currency, item.price, tx);
      if (!wallet) return { status: 402, body: { message: "Not enough yet", currency: item.currency, wallet: o.wallet } };
      const ownedItemIds = [...o.row.ownedItemIds, item.id];
      const worn = normalizeLook(o.row.look, wearable(o.row));
      const look = wear === false ? worn : { ...worn, [item.slot]: item.id };
      await penguin.save(userId, { ownedItemIds, look: look as UserPenguin["look"] }, tx);
      return { status: 200, body: { penguin: serialize({ look: look as UserPenguin["look"], ownedItemIds }, o.gifts), wallet } satisfies PenguinResponse };
    });
    res.status(out.status).json(out.body);
  } catch (error) {
    console.error("buyWardrobeItem error:", error);
    res.status(500).json({ message: "Server error" });
  }
}

// PUT /progress/penguin/look  { look: { color, hat, shoes, outfit } }
// Dresses him in things he owns; a slot can be emptied (null), colour cannot.
export async function setPenguinLook(req: AuthedRequest, res: Response) {
  try {
    const userId = req.user._id;
    const out = await db().transaction(async (tx) => {
      const o = await open(userId, tx);
      if (!o) return { status: 404, body: { message: "User not found" } };
      const checked = lookProblem(req.body?.look, [...o.row.ownedItemIds, ...o.gifts]);
      if (typeof checked === "string") return { status: 400, body: { message: checked } };
      await penguin.save(userId, { look: checked.look as UserPenguin["look"] }, tx);
      return { status: 200, body: { penguin: serialize({ look: checked.look as UserPenguin["look"], ownedItemIds: o.row.ownedItemIds }, o.gifts), wallet: o.wallet } satisfies PenguinResponse };
    });
    res.status(out.status).json(out.body);
  } catch (error) {
    console.error("setPenguinLook error:", error);
    res.status(500).json({ message: "Server error" });
  }
}
