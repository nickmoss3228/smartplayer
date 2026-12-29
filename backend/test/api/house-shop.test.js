// test/api/house-shop.test.js — the shop for the penguin's home: buying from
// api/houseShop.ts, what stands where, and the house he lives in.

import assert from "node:assert/strict";
import fs from "node:fs";
import { after, before, describe, it } from "node:test";

// The harness MUST be the first project import — see its header.
import { api, db, fundWallet, registerUser, schema, startServer, stopServer, userRow } from "./harness.js";
import { HouseResponse } from "../../src/api/house.js";
import { SHOP_ITEMS, shopItem } from "../../src/api/houseShop.js";

before(startServer);
after(stopServer);

const get = (u) => api("GET", "/api/progress/house", { token: u.token });
const buy = (u, itemId) => api("POST", "/api/progress/house/shop", { token: u.token, body: { itemId } });
const place = (u, slot, itemId) => api("PUT", "/api/progress/house/placed", { token: u.token, body: { slot, itemId } });

async function rich(wallet = { bitAward: 200, cream: 60 }) {
  const u = await registerUser();
  await fundWallet(u.id, wallet);
  return u;
}
function ok(res) {
  assert.equal(res.status, 200, JSON.stringify(res.body));
  return HouseResponse.parse(res.body);
}

describe("the catalog", () => {
  it("sells every id once, needs only things it sells, and starts with one free home", () => {
    const ids = SHOP_ITEMS.map((i) => i.id);
    assert.equal(new Set(ids).size, ids.length);
    for (const i of SHOP_ITEMS) for (const need of i.needs ?? []) assert.ok(shopItem(need), need);
    assert.deepEqual(SHOP_ITEMS.filter((i) => i.starter).map((i) => i.id), ["cabin"]);
  });
});

describe("the home shop", () => {
  it("a new penguin has the bare cabin", async () => {
    const { house } = ok(await get(await registerUser()));
    assert.deepEqual(house.owned, []);
    assert.deepEqual(house.placed, { home: "cabin" });
  });

  it("charges the catalog price in its own currency and puts the thing in place", async () => {
    const u = await rich();
    const { house, wallet } = ok(await buy(u, "stove"));
    assert.equal(wallet.bitAward, 200 - shopItem("stove").price);
    assert.equal(wallet.cream, 60);
    assert.deepEqual(house.owned, ["stove"]);
    assert.equal(house.placed.heat, "stove");

    const better = ok(await buy(u, "fireplace"));
    assert.equal(better.wallet.cream, 60 - shopItem("fireplace").price);
    assert.equal(better.house.placed.heat, "fireplace", "the better one takes the slot");
    assert.deepEqual(better.house.owned, ["stove", "fireplace"], "the old one stays owned");
  });

  it("refuses a second one, an unknown one, a starter, and one he cannot afford, charging nothing", async () => {
    const u = await rich({ bitAward: 10, cream: 0 });
    ok(await buy(u, "stove"));
    const again = await buy(u, "stove");
    assert.equal(again.status, 409);
    assert.equal(again.body.code, "OWNED");
    assert.equal((await buy(u, "castle")).status, 404);
    assert.equal((await buy(u, "cabin")).status, 404);
    const poor = await buy(u, "chair");
    assert.equal(poor.status, 402);
    assert.equal(poor.body.currency, "bitAward");
    assert.equal((await userRow(u.id)).bitAward, 0);
  });

  it("charges once when the same thing is bought twice at the same moment", async () => {
    const u = await rich();
    const both = await Promise.all([buy(u, "chair"), buy(u, "chair")]);
    assert.deepEqual(both.map((r) => r.status).sort(), [200, 409]);
    assert.equal((await userRow(u.id)).bitAward, 200 - shopItem("chair").price);
  });

  it("the big house waits for the fireplace and the armchair", async () => {
    const u = await rich();
    const early = await buy(u, "bigHouse");
    assert.equal(early.status, 409);
    assert.equal(early.body.code, "NEEDS");
    assert.deepEqual(early.body.missing, ["fireplace", "armchair"]);
    assert.equal((await userRow(u.id)).cream, 60);
    ok(await buy(u, "fireplace"));
    ok(await buy(u, "armchair"));
    assert.equal(ok(await buy(u, "bigHouse")).house.placed.home, "bigHouse");
    assert.equal(ok(await place(u, "home", "cabin")).house.placed.home, "cabin", "he can move back");
  });

  it("swaps and clears a slot, but only with what is owned and fits", async () => {
    const u = await rich();
    ok(await buy(u, "chair"));
    ok(await buy(u, "armchair"));
    assert.equal(ok(await place(u, "seat", "chair")).house.placed.seat, "chair");
    assert.equal(ok(await place(u, "seat", null)).house.placed.seat, undefined);
    assert.equal((await place(u, "seat", "stove")).status, 400);
    assert.equal((await place(u, "heat", "stove")).status, 403);
    assert.equal((await place(u, "home", null)).status, 400);
    assert.equal((await place(u, "home", "bigHouse")).status, 403);
    assert.equal((await place(u, "roof", null)).status, 400);
  });

  it("needs a login", async () => {
    assert.equal((await api("POST", "/api/progress/house/shop", { body: { itemId: "stove" } })).status, 401);
    assert.equal((await api("PUT", "/api/progress/house/placed", { body: { slot: "seat", itemId: null } })).status, 401);
  });
});

describe("migration 0024: houses from before the shop", () => {
  const FILE = new URL("../../src/db/migrations/0024_sos_and_house_shop.sql", import.meta.url);

  it("leaves the big house to everyone who already had one", async () => {
    const { and, eq, sql } = await import("drizzle-orm");
    const u = await registerUser();
    ok(await get(u));
    const update = fs.readFileSync(FILE, "utf8").split("--> statement-breakpoint").pop();
    // for this one house only: the other tests' houses are not the migration's
    await db().execute(sql.raw(`${update.trim().replace(/;$/, "")} WHERE "user_id" = '${u.id}'`));
    const { house } = ok(await get(u));
    assert.deepEqual(house.owned, ["bigHouse"]);
    assert.equal(house.placed.home, "bigHouse");
    const [row] = await db().select().from(schema.userHouse).where(and(eq(schema.userHouse.userId, u.id)));
    assert.deepEqual(row.ownedItemIds, ["bigHouse"]);
  });
});
