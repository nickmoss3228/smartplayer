// test/api/house.test.js — the penguin's house: first read, buying, saving a
// layout, and the daily drink. Days pass by moving user_house.fed_through back.

import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";

// The harness MUST be the first project import — see its header.
import "./harness.js";
import { FIRE, getHouseItem } from "../../src/config/houseCatalog.js";
import { CHURN_COST, FEED_DAYS } from "../../src/config/currency.js";
import { dayBefore, moscowDay } from "../../src/helpers/moscowDay.js";
import { api, db, fundWallet, registerUser, schema, startServer, stopServer, userRow } from "./harness.js";

before(startServer);
after(stopServer);

const get = (u) => api("GET", "/api/progress/house", { token: u.token });
const buy = (u, body) => api("POST", "/api/progress/house/items", { token: u.token, body });
const save = (u, layout) => api("PUT", "/api/progress/house/layout", { token: u.token, body: { layout } });
const balance = async (u) => (await userRow(u.id)).bitAward;

async function richUser(glasses = 500, more = {}) {
  const u = await registerUser();
  await fundWallet(u.id, { bitAward: glasses, ...more });
  return u;
}

function daysAgo(n) {
  let day = moscowDay();
  for (let i = 0; i < n; i++) day = dayBefore(day);
  return day;
}

async function setFedThrough(u, day) {
  const { eq } = await import("drizzle-orm");
  await db().update(schema.userHouse).set({ fedThrough: day }).where(eq(schema.userHouse.userId, u.id));
}

async function storedFedThrough(u) {
  const { eq } = await import("drizzle-orm");
  const [row] = await db().select().from(schema.userHouse).where(eq(schema.userHouse.userId, u.id));
  return row.fedThrough;
}

describe("first read", () => {
  it("makes a house with only the fridge, a fed penguin, and milk equal to the wallet", async () => {
    const u = await richUser(7);
    const res = await get(u);
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const { house, wallet } = res.body;
    assert.equal(house.layout.length, 1);
    assert.deepEqual(house.layout[0], { uid: "fridge", itemId: "fridge", x: 0, z: 0, rot: 0 });
    assert.equal(house.hungry, false);
    assert.equal(house.fedThrough, moscowDay());
    assert.equal(house.milk, 7);
    assert.equal(house.milk, wallet.bitAward);
    assert.equal(house.daysOfMilk, 7);
  });

  it("needs a login", async () => {
    const res = await api("GET", "/api/progress/house");
    assert.equal(res.status, 401);
  });
});

describe("buying", () => {
  it("charges the catalog price and adds the item where asked", async () => {
    const u = await richUser(100);
    const res = await buy(u, { itemId: "plant", x: 3, z: 4, rot: 1 });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const price = getHouseItem("plant").price;
    assert.equal(res.body.wallet.bitAward, 100 - price);
    assert.equal(res.body.house.milk, 100 - price);
    assert.equal(res.body.house.layout.length, 2);
    const added = res.body.house.layout[1];
    assert.match(added.uid, /^[a-z0-9]{1,16}$/);
    assert.deepEqual({ ...added, uid: undefined }, { uid: undefined, itemId: "plant", x: 3, z: 4, rot: 1 });
    assert.equal(await balance(u), 100 - price);

    const again = await get(u);
    assert.equal(again.body.house.layout.length, 2);
  });

  it("refuses an unknown item and the starter fridge, charging nothing", async () => {
    const u = await richUser(100);
    for (const itemId of ["no-such-thing", "fridge", undefined, 5]) {
      const res = await buy(u, { itemId, x: 4, z: 4, rot: 0 });
      assert.equal(res.status, 404, String(itemId));
    }
    assert.equal(await balance(u), 100);
  });

  it("refuses a spot that overlaps a solid item or leaves the grid, charging nothing", async () => {
    const u = await richUser(500);
    const bad = [
      { itemId: "plant", x: 0, z: 0, rot: 0 }, // on the fridge
      { itemId: "sofa", x: 6, z: 0, rot: 0 }, // 3 wide at x=6 leaves the 8 wide floor
      { itemId: "table", x: 7, z: 7, rot: 1 }, // turned, it is 1 x 2 at z=7
      { itemId: "plant", x: 8, z: 0, rot: 0 },
      { itemId: "plant", x: -1, z: 0, rot: 0 },
      { itemId: "plant", x: 1.5, z: 0, rot: 0 },
      { itemId: "plant", x: 1, z: 1, rot: 4 },
      { itemId: "plant", x: "1", z: 1, rot: 0 },
      { itemId: "plant" },
    ];
    for (const body of bad) {
      const res = await buy(u, body);
      assert.equal(res.status, 400, JSON.stringify(body));
    }
    assert.equal(await balance(u), 500);
    assert.equal((await get(u)).body.house.layout.length, 1);

    // Two solid things cannot share a cell either.
    assert.equal((await buy(u, { itemId: "plant", x: 4, z: 4, rot: 0 })).status, 200);
    assert.equal((await buy(u, { itemId: "stool", x: 4, z: 4, rot: 0 })).status, 400);
  });

  it("charges furniture in its own tier, not in milk", async () => {
    const table = getHouseItem("table");
    assert.equal(table.currency, "cream");
    const u = await richUser(500, { cream: table.price });
    const res = await buy(u, { itemId: "table", x: 4, z: 4, rot: 0 });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.deepEqual(res.body.wallet, { bitAward: 500, cream: 0, iceCream: 0 });
    // and no amount of milk buys it once the cream is gone
    assert.equal((await buy(u, { itemId: "table", x: 2, z: 2, rot: 0 })).status, 400);
  });

  it("refuses when the balance is too low, charging nothing", async () => {
    const u = await richUser(getHouseItem("plant").price - 1);
    const res = await buy(u, { itemId: "plant", x: 2, z: 2, rot: 0 });
    assert.equal(res.status, 400);
    assert.equal(await balance(u), getHouseItem("plant").price - 1);
    assert.equal((await get(u)).body.house.layout.length, 1);
  });

  it("lets a rug lie under a solid item, but not under another rug", async () => {
    const u = await richUser(500);
    assert.equal((await buy(u, { itemId: "rug", x: 2, z: 2, rot: 0 })).status, 200);
    assert.equal((await buy(u, { itemId: "plant", x: 2, z: 2, rot: 0 })).status, 200);
    assert.equal((await buy(u, { itemId: "rug", x: 0, z: 0, rot: 0 })).status, 200); // under the fridge
    const before = await balance(u);
    assert.equal((await buy(u, { itemId: "rug", x: 3, z: 3, rot: 0 })).status, 400);
    assert.equal(await balance(u), before);
  });
});

describe("saving a layout", () => {
  async function furnished() {
    const u = await richUser(200, { cream: 10 });
    const a = await buy(u, { itemId: "plant", x: 2, z: 2, rot: 0 });
    const b = await buy(u, { itemId: "table", x: 4, z: 4, rot: 0 });
    assert.equal(b.status, 200);
    return { u, layout: b.body.house.layout, wallet: b.body.wallet, a };
  }

  it("moves and rotates items", async () => {
    const { u, layout, wallet } = await furnished();
    const next = layout.map((e) => (e.itemId === "table" ? { ...e, x: 5, z: 1, rot: 1 } : e));
    const res = await save(u, next);
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.deepEqual(res.body.house.layout, next);
    assert.equal(res.body.wallet.bitAward, wallet.bitAward);
    assert.deepEqual((await get(u)).body.house.layout, next);
  });

  it("refuses to add, drop or swap items", async () => {
    const { u, layout } = await furnished();
    const added = [...layout, { uid: "extra1", itemId: "plant", x: 7, z: 7, rot: 0 }];
    const dropped = layout.filter((e) => e.itemId !== "plant");
    const droppedFridge = layout.filter((e) => e.itemId !== "fridge");
    const swapped = layout.map((e) => (e.itemId === "plant" ? { ...e, itemId: "pool" } : e));
    const renamed = layout.map((e) => (e.itemId === "plant" ? { ...e, uid: "newuid" } : e));
    const duplicated = [layout[0], layout[1], layout[1]];
    for (const bad of [added, dropped, droppedFridge, swapped, renamed, duplicated, [], null, "x"]) {
      const res = await save(u, bad);
      assert.equal(res.status, 400, JSON.stringify(bad));
    }
    assert.deepEqual((await get(u)).body.house.layout, layout);
  });

  it("refuses overlaps and positions off the floor", async () => {
    const { u, layout } = await furnished();
    const onto = layout.map((e) => (e.itemId === "plant" ? { ...e, x: 4, z: 4 } : e));
    const offFloor = layout.map((e) => (e.itemId === "table" ? { ...e, x: 7, z: 4 } : e));
    const badRot = layout.map((e) => (e.itemId === "table" ? { ...e, rot: 9 } : e));
    for (const bad of [onto, offFloor, badRot]) {
      assert.equal((await save(u, bad)).status, 400, JSON.stringify(bad));
    }
    assert.deepEqual((await get(u)).body.house.layout, layout);
  });

  it("strips extra fields", async () => {
    const { u, layout } = await furnished();
    const next = layout.map((e) => ({ ...e, price: 0, evil: "<script>", owner: "x" }));
    const res = await save(u, next);
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.deepEqual(res.body.house.layout, layout);
    assert.deepEqual((await get(u)).body.house.layout, layout);
  });
});

describe("the daily drink", () => {
  it("drinks three days at once when there is enough milk, and stays fed", async () => {
    const u = await richUser(10);
    await get(u);
    await setFedThrough(u, daysAgo(3));
    const res = await get(u);
    assert.equal(res.status, 200);
    assert.equal(res.body.house.hungry, false);
    assert.equal(res.body.house.milk, 7);
    assert.equal(res.body.wallet.bitAward, 7);
    assert.equal(res.body.house.fedThrough, moscowDay());
    assert.equal(await balance(u), 7);
  });

  it("goes hungry on one glass for three days, and the missed days are forgiven", async () => {
    const u = await richUser(1);
    await get(u);
    await setFedThrough(u, daysAgo(3));
    const res = await get(u);
    assert.equal(res.body.house.hungry, true);
    assert.equal(res.body.house.milk, 0);
    assert.equal(res.body.house.fedThrough, dayBefore(moscowDay()));
    assert.equal(await balance(u), 0);

    // Milk arrives: he drinks for today only, not the days gone by.
    await fundWallet(u.id, { bitAward: 5 });
    const fed = await get(u);
    assert.equal(fed.body.house.hungry, false);
    assert.equal(fed.body.house.milk, 4);
    assert.equal(fed.body.house.fedThrough, moscowDay());
    assert.equal(await storedFedThrough(u), moscowDay());
  });

  it("never drinks twice on the same day", async () => {
    const u = await richUser(10);
    await get(u);
    await setFedThrough(u, daysAgo(1));
    const first = await get(u);
    const second = await get(u);
    assert.equal(first.body.house.milk, 9);
    assert.equal(second.body.house.milk, 9);
    assert.equal(await balance(u), 9);
  });

  it("a new house is fed on the house, drinking nothing on day one", async () => {
    const u = await richUser(3);
    await get(u);
    await get(u);
    assert.equal(await balance(u), 3);
  });

  it("settles the drink before a purchase", async () => {
    const u = await richUser(20);
    await get(u);
    await setFedThrough(u, daysAgo(2));
    const res = await buy(u, { itemId: "plant", x: 2, z: 2, rot: 0 });
    assert.equal(res.status, 200);
    assert.equal(res.body.wallet.bitAward, 20 - 2 - getHouseItem("plant").price);
    assert.equal(res.body.house.hungry, false);
  });
});

// ── the currency ladder: churning up, feeding cream and ice-cream ───────────
const churn = (u, to) => api("POST", "/api/progress/house/churn", { token: u.token, body: { to } });
const feed = (u, currency) => api("POST", "/api/progress/house/feed", { token: u.token, body: { currency } });

function daysAhead(n) {
  return new Date(Date.parse(`${moscowDay()}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
}

describe("churning", () => {
  it("makes one cream from the milk it costs", async () => {
    const u = await richUser(25);
    await get(u);
    const res = await churn(u, "cream");
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.deepEqual(res.body.wallet, { bitAward: 25 - CHURN_COST.cream.bitAward, cream: 1, iceCream: 0 });
    assert.equal(res.body.house.cream, 1);
  });

  it("makes ice-cream from cream and milk, and refuses without the cream", async () => {
    const u = await richUser(100);
    await get(u);
    const short = await churn(u, "iceCream");
    assert.equal(short.status, 402);
    assert.equal(await balance(u), 100, "charged milk for an ice-cream it could not make");

    await fundWallet(u.id, { bitAward: 100, cream: CHURN_COST.iceCream.cream });
    const res = await churn(u, "iceCream");
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.deepEqual(res.body.wallet, { bitAward: 100 - CHURN_COST.iceCream.bitAward, cream: 0, iceCream: 1 });
  });

  it("never overdraws when two churns race for the milk of one", async () => {
    const u = await richUser(CHURN_COST.cream.bitAward);
    await get(u);
    const results = await Promise.all([churn(u, "cream"), churn(u, "cream"), churn(u, "cream")]);
    assert.equal(results.filter((r) => r.status === 200).length, 1);
    const row = await userRow(u.id);
    assert.equal(row.bitAward, 0);
    assert.equal(row.cream, 1);
  });

  it("refuses an unknown target", async () => {
    const u = await richUser(100);
    for (const to of [undefined, "milk", "bitAward", "gold"]) {
      assert.equal((await churn(u, to)).status, 400, String(to));
    }
    assert.equal(await balance(u), 100);
  });
});

describe("feeding", () => {
  it("cream feeds him three days ahead and ice-cream seven more", async () => {
    const u = await registerUser();
    await fundWallet(u.id, { cream: 1, iceCream: 1 });
    await get(u);
    const c = await feed(u, "cream");
    assert.equal(c.status, 200, JSON.stringify(c.body));
    assert.equal(c.body.house.fedThrough, daysAhead(FEED_DAYS.cream));
    assert.equal(c.body.house.daysOfMilk, FEED_DAYS.cream);
    const i = await feed(u, "iceCream");
    assert.equal(i.body.house.fedThrough, daysAhead(FEED_DAYS.cream + FEED_DAYS.iceCream));
    assert.deepEqual(i.body.wallet, { bitAward: 0, cream: 0, iceCream: 0 });
  });

  it("a hungry penguin is fed from today, not for the days he went without", async () => {
    const u = await registerUser();
    await get(u);
    await setFedThrough(u, daysAgo(4));
    await fundWallet(u.id, { cream: 1 });
    const res = await feed(u, "cream");
    assert.equal(res.body.house.hungry, false);
    assert.equal(res.body.house.fedThrough, daysAhead(FEED_DAYS.cream - 1));
  });

  it("drinks no milk while fed ahead", async () => {
    const u = await registerUser();
    await fundWallet(u.id, { bitAward: 10, cream: 1 });
    await get(u);
    await feed(u, "cream");
    await get(u);
    assert.equal(await balance(u), 10);
  });

  it("refuses milk, unknown currencies and an empty jar", async () => {
    const u = await registerUser();
    await get(u);
    assert.equal((await feed(u, "bitAward")).status, 400);
    assert.equal((await feed(u, "gold")).status, 400);
    assert.equal((await feed(u, "cream")).status, 402);
    assert.equal(await storedFedThrough(u), moscowDay());
  });
});

const stoke = (u) => api("POST", "/api/progress/house/fire", { token: u.token });

async function setWarmThrough(u, day) {
  const { eq } = await import("drizzle-orm");
  await db().update(schema.userHouse).set({ warmThrough: day }).where(eq(schema.userHouse.userId, u.id));
}

describe("the fireplace", () => {
  async function withFireplace(glasses) {
    const fp = getHouseItem("fireplace");
    const u = await richUser(glasses, { cream: fp.price });
    const res = await buy(u, { itemId: "fireplace", x: 3, z: 0, rot: 0 });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    return u;
  }

  it("starts cold", async () => {
    const u = await richUser(0);
    const { house } = (await get(u)).body;
    assert.equal(house.warm, false);
    assert.equal(house.warmThrough, null);
  });

  it("needs a fireplace before it can be lit", async () => {
    const u = await richUser(100);
    await get(u);
    assert.equal((await stoke(u)).status, 409);
    assert.equal(await balance(u), 100);
  });

  it("burns milk and keeps the house warm for days, stacking on what is left", async () => {
    const u = await withFireplace(FIRE.fuel * 2 + 3);
    const first = await stoke(u);
    assert.equal(first.status, 200, JSON.stringify(first.body));
    assert.equal(first.body.house.warm, true);
    assert.equal(first.body.house.warmThrough, daysAhead(FIRE.days - 1));
    const second = await stoke(u);
    assert.equal(second.body.house.warmThrough, daysAhead(FIRE.days * 2 - 1));
    assert.equal(await balance(u), 3);
  });

  it("a fire that went out is lit from today", async () => {
    const u = await withFireplace(FIRE.fuel);
    await setWarmThrough(u, daysAgo(5));
    assert.equal((await get(u)).body.house.warm, false);
    const res = await stoke(u);
    assert.equal(res.body.house.warmThrough, daysAhead(FIRE.days - 1));
  });

  it("refuses without enough milk, burning nothing", async () => {
    const u = await withFireplace(FIRE.fuel - 1);
    assert.equal((await stoke(u)).status, 402);
    assert.equal(await balance(u), FIRE.fuel - 1);
    assert.equal((await get(u)).body.house.warm, false);
  });
});
