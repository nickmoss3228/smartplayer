// controllers/house.controller.ts
//
// The penguin's house: a room the learner furnishes with milk (the bitAward
// balance, 1 = a glass), and a fridge the penguin drinks from every day.
//
// Every request runs in one transaction that locks the house row: it first
// settles the days since the penguin last drank (helpers/penguinDrink.js),
// then does its own work. A purchase names an item and where it stands; the
// price comes from config/houseCatalog.js, never from the request. A layout
// save may only move and turn what is already in the house: the same things,
// by id, before and after.

import { randomBytes } from "node:crypto";
import type { Response } from "express";
import type { AuthedRequest } from "../types/express.js";
import { db, house, users as usersRepo, wallet as walletRepo } from "../db/index.js";
import type { Tx } from "../db/index.js";
import type { HouseEntry, UserHouse } from "../db/schema.js";
import { FIRE, getHouseItem, layoutProblem, starterLayout } from "../config/houseCatalog.js";
import { addDays, daysBetween, daysOfMilk, drinkPlan, fedAfterFeeding } from "../helpers/penguinDrink.js";
import { moscowDay } from "../helpers/moscowDay.js";
import { CHURN_COST, FEED_DAYS, ICE_CREAM } from "../config/currency.js";
import { ROOM_LOOKS, roomLookOpen } from "../config/unlocks.js";
import { getEconomy } from "../helpers/economyStore.js";
import { levelInfo } from "../api/economyMath.js";
import { BuyShopItemBody, PlaceShopItemBody, RoomLookBody, type HouseResponse, type HouseState } from "../api/house.js";
import { FURNITURE_SLOTS, cleanPlaced, missingFor, ownsShopItem, shopItem } from "../api/houseShop.js";
import type { StaleSoon, Wallet } from "../api/wallet.js";

function serializeHouse(row: UserHouse, wallet: Wallet, hungry: boolean, stale: Partial<Record<"bitAward" | "cream", StaleSoon | null>> | null | undefined) {
  // days already paid for ahead (cream and ice cream feed him days in advance),
  // then the days the milk in the fridge covers
  const ahead = Math.max(0, daysBetween(moscowDay(), row.fedThrough));
  return {
    layout: row.layout,
    fedThrough: row.fedThrough,
    hungry,
    milk: wallet.bitAward,
    cream: wallet.cream,
    daysOfMilk: ahead + daysOfMilk(wallet.bitAward),
    // the next milk and cream to go stale: { amount, expiresAt } or null each
    staleSoon: { milk: stale?.bitAward ?? null, cream: stale?.cream ?? null },
    // he ate an ice cream today, and is happy for it
    treat: row.treatDay === moscowDay(),
    // the fireplace: warm while it has milk to burn, through warmThrough
    warm: Boolean(row.warmThrough) && row.warmThrough! >= moscowDay(),
    warmThrough: row.warmThrough ?? null,
    // milk given back for the old house's furniture (migration 0016), 0 if none
    furnitureRefund: row.furnitureRefund ?? 0,
    roomLook: row.roomLook,
    owned: row.ownedItemIds,
    placed: cleanPlaced(row.ownedItemIds, row.placed),
  } satisfies HouseState;
}

/** Lock the house (making it on first use) and let the penguin drink what he is owed. */
async function openHouse(userId: string, tx: Tx) {
  const today = moscowDay();
  const row = await house.loadForUpdate(userId, { layout: starterLayout(), fedThrough: today }, tx);
  let wallet = await walletRepo.get(userId, tx);
  if (!wallet) return null;
  const plan = drinkPlan({ fedThrough: row.fedThrough, today, balance: wallet.bitAward });
  if (plan.drink > 0) wallet = (await walletRepo.spend(userId, plan.drink, tx)) ?? wallet;
  if (plan.fedThrough !== row.fedThrough) {
    await house.save(userId, { fedThrough: plan.fedThrough }, tx);
    row.fedThrough = plan.fedThrough;
  }
  return { row, wallet, hungry: plan.hungry };
}

/** The house as the client gets it, with what goes stale next read inside the same transaction. */
async function houseBody(userId: string, row: UserHouse, wallet: Wallet, hungry: boolean, tx: Tx) {
  const stale = await walletRepo.nextStale(userId, tx);
  return { house: serializeHouse(row, wallet, hungry, stale), wallet } satisfies HouseResponse;
}

const newUid = () => randomBytes(6).toString("hex");

export async function getHouse(req: AuthedRequest, res: Response) {
  try {
    const userId = req.user._id;
    const out = await db().transaction(async (tx) => {
      const open = await openHouse(userId, tx);
      if (!open) return { status: 404, body: { message: "User not found" } };
      return { status: 200, body: await houseBody(userId, open.row, open.wallet, open.hungry, tx) };
    });
    res.status(out.status).json(out.body);
  } catch (error) {
    console.error("getHouse error:", error);
    res.status(500).json({ message: "Server error" });
  }
}

// The furniture shop of the old 3D house is closed: the new room has no
// furniture to buy yet, and what was bought was refunded in milk (migration
// 0016_furniture_refund). A page still open from before gets a clear 410 and
// is charged nothing. FURNITURE_SHOP_OPEN brings the code below back.
const FURNITURE_SHOP_OPEN = false;

export async function buyHouseItem(req: AuthedRequest, res: Response) {
  if (!FURNITURE_SHOP_OPEN) return res.status(410).json({ message: "The furniture shop is closed" });
  try {
    const userId = req.user._id;
    const { itemId, x, z, rot } = req.body ?? {};
    const item = getHouseItem(itemId);
    if (!item || item.starter) return res.status(404).json({ message: "No such item" });

    const out = await db().transaction(async (tx) => {
      const open = await openHouse(userId, tx);
      if (!open) return { status: 404, body: { message: "User not found" } };
      const layout = [...open.row.layout, { uid: newUid(), itemId, x, z, rot }];
      if (layoutProblem(layout)) return { status: 400, body: { message: "It does not fit there" } };
      // priced in its own tier: milk, cream or ice-cream
      const wallet = item.price > 0 ? await walletRepo.spendFrom(userId, item.currency, item.price, tx) : open.wallet;
      if (!wallet) return { status: 400, body: { message: "Not enough yet", currency: item.currency } };
      await house.save(userId, { layout }, tx);
      open.row.layout = layout;
      return { status: 200, body: await houseBody(userId, open.row, wallet, open.hungry, tx) };
    });
    res.status(out.status).json(out.body);
  } catch (error) {
    console.error("buyHouseItem error:", error);
    res.status(500).json({ message: "Server error" });
  }
}

/** The same things (uid -> itemId) in both layouts: a save may move and turn, not add, drop or swap. */
function sameThings(before: HouseEntry[], after: any) {
  if (!Array.isArray(after) || before.length !== after.length) return false;
  const was = new Map(before.map((e) => [e.uid, e.itemId]));
  return after.every((e) => e && was.get(e.uid) === e.itemId);
}

export async function saveHouseLayout(req: AuthedRequest, res: Response) {
  try {
    const userId = req.user._id;
    const next = req.body?.layout;
    const out = await db().transaction(async (tx) => {
      const open = await openHouse(userId, tx);
      if (!open) return { status: 404, body: { message: "User not found" } };
      if (!sameThings(open.row.layout, next)) return { status: 400, body: { message: "Only moves are allowed" } };
      // keep only the known fields, so nothing else rides along into the stored document
      const layout = next.map(({ uid, itemId, x, z, rot }: HouseEntry) => ({ uid, itemId, x, z, rot }));
      if (layoutProblem(layout)) return { status: 400, body: { message: "That layout does not fit" } };
      await house.save(userId, { layout }, tx);
      open.row.layout = layout;
      return { status: 200, body: await houseBody(userId, open.row, open.wallet, open.hungry, tx) };
    });
    res.status(out.status).json(out.body);
  } catch (error) {
    console.error("saveHouseLayout error:", error);
    res.status(500).json({ message: "Server error" });
  }
}

// POST /progress/house/churn  { to: "cream" }
// Churns one cream out of milk (config/currency.js CHURN_COST), oldest milk
// first, as one guarded write, so a short balance declines cleanly. The cream
// is a fresh bottle with its own 30 days.
export async function churn(req: AuthedRequest, res: Response) {
  try {
    const userId = req.user._id;
    const { to } = req.body ?? {};
    const cost = typeof to === "string" && Object.hasOwn(CHURN_COST, to) ? CHURN_COST[to as "cream"] : null;
    if (!cost) return res.status(400).json({ message: "to must be cream" });
    const out = await db().transaction(async (tx) => {
      const open = await openHouse(userId, tx);
      if (!open) return { status: 404, body: { message: "User not found" } };
      const wallet = await walletRepo.exchange(userId, cost, { [to]: 1 }, tx);
      if (!wallet) return { status: 402, body: { message: "Not enough to churn", wallet: open.wallet } };
      return { status: 200, body: await houseBody(userId, open.row, wallet, open.hungry, tx) };
    });
    res.status(out.status).json(out.body);
  } catch (error) {
    console.error("churn error:", error);
    res.status(500).json({ message: "Server error" });
  }
}

// POST /progress/house/feed  { currency: "cream" }
// Feeds him a bottle of cream: 3 more days fed (FEED_DAYS), counted on from
// the last day he is fed through. Milk is not fed by hand: he drinks it from
// the fridge every day on his own. Ice cream has its own action below.
export async function feed(req: AuthedRequest, res: Response) {
  try {
    const userId = req.user._id;
    const { currency } = req.body ?? {};
    if (currency !== "cream") return res.status(400).json({ message: "currency must be cream" });
    const out = await db().transaction(async (tx) => {
      const open = await openHouse(userId, tx);
      if (!open) return { status: 404, body: { message: "User not found" } };
      const wallet = await walletRepo.spendFrom(userId, currency, 1, tx);
      if (!wallet) return { status: 402, body: { message: "Not enough to feed", wallet: open.wallet } };
      const fedThrough = fedAfterFeeding(open.row.fedThrough, moscowDay(), FEED_DAYS[currency as "cream"]);
      await house.save(userId, { fedThrough }, tx);
      open.row.fedThrough = fedThrough;
      return { status: 200, body: await houseBody(userId, open.row, wallet, false, tx) };
    });
    res.status(out.status).json(out.body);
  } catch (error) {
    console.error("feed error:", error);
    res.status(500).json({ message: "Server error" });
  }
}

// POST /progress/house/ice-cream
// Churns ONE ice cream out of cream (config/currency.js ICE_CREAM) and he eats
// it on the spot: fed ICE_CREAM.feedDays more days, and happy today
// (treatDay). Nothing is kept: there is no ice cream balance.
export async function eatIceCream(req: AuthedRequest, res: Response) {
  try {
    const userId = req.user._id;
    const out = await db().transaction(async (tx) => {
      const open = await openHouse(userId, tx);
      if (!open) return { status: 404, body: { message: "User not found" } };
      const [[currency, amount]] = Object.entries(ICE_CREAM.cost) as [["cream", number]];
      const wallet = await walletRepo.spendFrom(userId, currency, amount, tx);
      if (!wallet) return { status: 402, body: { message: "Not enough cream", wallet: open.wallet } };
      const today = moscowDay();
      const fedThrough = fedAfterFeeding(open.row.fedThrough, today, ICE_CREAM.feedDays);
      await house.save(userId, { fedThrough, treatDay: today }, tx);
      open.row.fedThrough = fedThrough;
      open.row.treatDay = today;
      return { status: 200, body: await houseBody(userId, open.row, wallet, false, tx) };
    });
    res.status(out.status).json(out.body);
  } catch (error) {
    console.error("eatIceCream error:", error);
    res.status(500).json({ message: "Server error" });
  }
}

// POST /progress/house/drink
// A glass of milk he drinks in his room (the learner gave it to him: the Drink
// button, or a tap on the fridge). It comes out of the fridge, so the milk goes
// down by one, and it is a day's milk drunk early: he is fed one more day
// ahead, so the days the milk lasts stay the same. An empty fridge is a 402
// and charges nothing.
export async function drinkGlass(req: AuthedRequest, res: Response) {
  try {
    const userId = req.user._id;
    const out = await db().transaction(async (tx) => {
      const open = await openHouse(userId, tx);
      if (!open) return { status: 404, body: { message: "User not found" } };
      const wallet = await walletRepo.spend(userId, 1, tx);
      if (!wallet) return { status: 402, body: { message: "The fridge is empty", wallet: open.wallet } };
      const fedThrough = fedAfterFeeding(open.row.fedThrough, moscowDay(), FEED_DAYS.bitAward);
      await house.save(userId, { fedThrough }, tx);
      open.row.fedThrough = fedThrough;
      return { status: 200, body: await houseBody(userId, open.row, wallet, false, tx) };
    });
    res.status(out.status).json(out.body);
  } catch (error) {
    console.error("drinkGlass error:", error);
    res.status(500).json({ message: "Server error" });
  }
}

// POST /progress/house/fire
// Stokes the fireplace: it burns FIRE.fuel glasses of milk and keeps the house
// warm FIRE.days more days, counted on from today or from the day it would have
// gone out, whichever is later. Needs a fireplace in the house.
export async function stokeFire(req: AuthedRequest, res: Response) {
  try {
    const userId = req.user._id;
    const out = await db().transaction(async (tx) => {
      const open = await openHouse(userId, tx);
      if (!open) return { status: 404, body: { message: "User not found" } };
      if (!open.row.layout.some((e) => e.itemId === "fireplace")) {
        return { status: 409, body: { message: "No fireplace yet" } };
      }
      const wallet = await walletRepo.spend(userId, FIRE.fuel, tx);
      if (!wallet) return { status: 402, body: { message: "Not enough milk", wallet: open.wallet } };
      const yesterday = addDays(moscowDay(), -1);
      const from = open.row.warmThrough && open.row.warmThrough > yesterday ? open.row.warmThrough : yesterday;
      const warmThrough = addDays(from, FIRE.days);
      await house.save(userId, { warmThrough }, tx);
      open.row.warmThrough = warmThrough;
      return { status: 200, body: await houseBody(userId, open.row, wallet, open.hungry, tx) };
    });
    res.status(out.status).json(out.body);
  } catch (error) {
    console.error("stokeFire error:", error);
    res.status(500).json({ message: "Server error" });
  }
}

// PUT /progress/house/look  { look }
// The colours of the room. The first look is everyone's; the others open with
// levels (config/unlocks.ts), so a closed one is a 403.
export async function setRoomLook(req: AuthedRequest, res: Response) {
  try {
    const userId = req.user._id;
    const parsed = RoomLookBody.safeParse(req.body);
    if (!parsed.success || !ROOM_LOOKS.includes(parsed.data.look)) return res.status(400).json({ message: "Unknown look" });
    const { look } = parsed.data;
    const economy = await getEconomy();
    const out = await db().transaction(async (tx) => {
      const open = await openHouse(userId, tx);
      const user = await usersRepo.findById(userId, tx);
      if (!open || !user) return { status: 404, body: { message: "User not found" } };
      if (!roomLookOpen(economy, levelInfo(economy, user.xp).level, look)) {
        return { status: 403, body: { message: "This look opens with a level", code: "LEVEL_LOCKED" } };
      }
      await house.save(userId, { roomLook: look }, tx);
      open.row.roomLook = look;
      return { status: 200, body: await houseBody(userId, open.row, open.wallet, open.hungry, tx) };
    });
    res.status(out.status).json(out.body);
  } catch (error) {
    console.error("setRoomLook error:", error);
    res.status(500).json({ message: "Server error" });
  }
}
// POST /progress/house/shop  { itemId }
// Buys a piece of the home (api/houseShop.ts) and puts it in its slot at once.
// The price is the catalog's, never the request's.
export async function buyShopItem(req: AuthedRequest, res: Response) {
  try {
    const userId = req.user._id;
    const parsed = BuyShopItemBody.safeParse(req.body);
    const item = parsed.success ? shopItem(parsed.data.itemId) : null;
    if (!item || item.starter) return res.status(404).json({ message: "No such item" });
    const out = await db().transaction(async (tx) => {
      const open = await openHouse(userId, tx);
      if (!open) return { status: 404, body: { message: "User not found" } };
      const owned = open.row.ownedItemIds;
      if (ownsShopItem(owned, item.id)) return { status: 409, body: { message: "Already owned", code: "OWNED" } };
      const missing = missingFor(owned, item);
      if (missing.length > 0) return { status: 409, body: { message: "Something has to be bought first", code: "NEEDS", missing } };
      const wallet = await walletRepo.spendFrom(userId, item.currency, item.price, tx);
      if (!wallet) return { status: 402, body: { message: "Not enough yet", currency: item.currency, wallet: open.wallet } };
      const ownedItemIds = [...owned, item.id];
      const placed = { ...open.row.placed, [item.slot]: item.id };
      await house.save(userId, { ownedItemIds, placed }, tx);
      Object.assign(open.row, { ownedItemIds, placed });
      return { status: 200, body: await houseBody(userId, open.row, wallet, open.hungry, tx) };
    });
    res.status(out.status).json(out.body);
  } catch (error) {
    console.error("buyShopItem error:", error);
    res.status(500).json({ message: "Server error" });
  }
}

// PUT /progress/house/placed  { slot, itemId | null }
// Changes what stands in a slot, or clears it. He always lives somewhere, so
// the home slot cannot be emptied.
export async function placeShopItem(req: AuthedRequest, res: Response) {
  try {
    const userId = req.user._id;
    const parsed = PlaceShopItemBody.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: "Invalid request body" });
    const { slot, itemId } = parsed.data;
    const item = shopItem(itemId);
    if (itemId === null ? !FURNITURE_SLOTS.some((s) => s === slot) : item?.slot !== slot) {
      return res.status(400).json({ message: "That does not go there" });
    }
    const out = await db().transaction(async (tx) => {
      const open = await openHouse(userId, tx);
      if (!open) return { status: 404, body: { message: "User not found" } };
      if (item && !ownsShopItem(open.row.ownedItemIds, item.id)) return { status: 403, body: { message: "Not owned" } };
      const placed = { ...open.row.placed, [slot]: itemId };
      await house.save(userId, { placed }, tx);
      open.row.placed = placed;
      return { status: 200, body: await houseBody(userId, open.row, open.wallet, open.hungry, tx) };
    });
    res.status(out.status).json(out.body);
  } catch (error) {
    console.error("placeShopItem error:", error);
    res.status(500).json({ message: "Server error" });
  }
}
