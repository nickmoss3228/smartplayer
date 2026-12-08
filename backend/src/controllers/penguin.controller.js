// controllers/penguin.controller.js
//
// The penguin's wardrobe (config/wardrobeCatalog.js): colours, hats, shoes and
// clothes, every one bought in its own currency tier, then worn. The penguin
// is every learner's picture, so the look is also served with the players
// list and a player's page.
//
// A purchase names an item; its price comes from the catalog, never from the
// request, and it runs in one transaction that locks the wardrobe row, so an
// item is paid for once. Wearing checks that everything worn is owned.

import { db, penguin, wallet as walletRepo } from "../db/index.js";
import { DEFAULT_PENGUIN_LOOK, getWardrobeItem, lookProblem, normalizeLook } from "../config/wardrobeCatalog.js";

function serialize(row) {
  return { look: normalizeLook(row.look, row.ownedItemIds), ownedItemIds: row.ownedItemIds };
}

/** The look to show for a learner, from their stored row (or none yet). */
export function publicLook(row) {
  return row ? normalizeLook(row.look, row.ownedItemIds) : { ...DEFAULT_PENGUIN_LOOK };
}

async function open(userId, tx) {
  const row = await penguin.loadForUpdate(userId, { ...DEFAULT_PENGUIN_LOOK }, tx);
  const wallet = await walletRepo.get(userId, tx);
  return wallet ? { row, wallet } : null;
}

// GET /progress/penguin
export async function getPenguin(req, res) {
  try {
    const out = await db().transaction(async (tx) => {
      const o = await open(req.user._id, tx);
      if (!o) return { status: 404, body: { message: "User not found" } };
      return { status: 200, body: { penguin: serialize(o.row), wallet: o.wallet } };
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
export async function buyWardrobeItem(req, res) {
  try {
    const userId = req.user._id;
    const { itemId, wear = true } = req.body ?? {};
    const item = getWardrobeItem(itemId);
    if (!item || item.starter) return res.status(400).json({ message: "Unknown item" });
    const out = await db().transaction(async (tx) => {
      const o = await open(userId, tx);
      if (!o) return { status: 404, body: { message: "User not found" } };
      if (o.row.ownedItemIds.includes(item.id)) return { status: 409, body: { message: "Already owned" } };
      const wallet = await walletRepo.spendFrom(userId, item.currency, item.price, tx);
      if (!wallet) return { status: 402, body: { message: "Not enough yet", currency: item.currency, wallet: o.wallet } };
      const ownedItemIds = [...o.row.ownedItemIds, item.id];
      const look = wear === false ? normalizeLook(o.row.look, ownedItemIds) : { ...normalizeLook(o.row.look, ownedItemIds), [item.slot]: item.id };
      await penguin.save(userId, { ownedItemIds, look }, tx);
      return { status: 200, body: { penguin: serialize({ look, ownedItemIds }), wallet } };
    });
    res.status(out.status).json(out.body);
  } catch (error) {
    console.error("buyWardrobeItem error:", error);
    res.status(500).json({ message: "Server error" });
  }
}

// PUT /progress/penguin/look  { look: { color, hat, shoes, outfit } }
// Dresses him in things he owns; a slot can be emptied (null), colour cannot.
export async function setPenguinLook(req, res) {
  try {
    const userId = req.user._id;
    const out = await db().transaction(async (tx) => {
      const o = await open(userId, tx);
      if (!o) return { status: 404, body: { message: "User not found" } };
      const checked = lookProblem(req.body?.look, o.row.ownedItemIds);
      if (typeof checked === "string") return { status: 400, body: { message: checked } };
      await penguin.save(userId, { look: checked.look }, tx);
      return { status: 200, body: { penguin: serialize({ look: checked.look, ownedItemIds: o.row.ownedItemIds }), wallet: o.wallet } };
    });
    res.status(out.status).json(out.body);
  } catch (error) {
    console.error("setPenguinLook error:", error);
    res.status(500).json({ message: "Server error" });
  }
}
