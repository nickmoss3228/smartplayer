// test/api/contract-house.test.js — the penguin's house and wardrobe, parsed
// against the API contract in src/api/ (house.ts, penguin.ts). A fresh account
// and a lived-in one for each endpoint; see api-contract.test.js for why.

import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";

// The harness MUST be the first project import — see its header.
import { api, db, fundWallet, registerUser, schema, startServer, stopServer } from "./harness.js";
import { HouseResponse } from "../../src/api/house.js";
import { PenguinResponse } from "../../src/api/penguin.js";

before(startServer);
after(stopServer);

/** Parse a body against a schema; on a mismatch, fail with zod's own report. */
function matches(schema, body) {
  const result = schema.safeParse(body);
  assert.ok(result.success, result.success ? "" : JSON.stringify(result.error.issues, null, 2));
  return result.data;
}

const house = (u, method, path, body) => api(method, `/api/progress/house${path}`, { token: u.token, body });
const penguin = (u, method, path, body) => api(method, `/api/progress/penguin${path}`, { token: u.token, body });

async function funded(wallet = { bitAward: 100, cream: 20 }) {
  const u = await registerUser();
  await fundWallet(u.id, wallet);
  return u;
}

/** Put things in his house as the old (now closed) shop would have. */
async function furnish(u, entries) {
  const { eq } = await import("drizzle-orm");
  await house(u, "GET", "");
  const layout = [{ uid: "fridge", itemId: "fridge", x: 0, z: 0, rot: 0 }, ...entries];
  await db().update(schema.userHouse).set({ layout }).where(eq(schema.userHouse.userId, u.id));
  return layout;
}

describe("contract: house", () => {
  it("GET /api/progress/house, fresh account: only the fridge, nothing stale", async () => {
    const u = await registerUser();
    const res = await house(u, "GET", "");
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const body = matches(HouseResponse, res.body);
    assert.equal(body.house.layout.length, 1);
    assert.equal(body.house.warmThrough, null);
    assert.equal(body.house.staleSoon.milk, null);
    assert.equal(body.house.staleSoon.cream, null);
  });

  it("GET /api/progress/house, funded account with furniture: stale batches and layout", async () => {
    const u = await funded();
    const layout = await furnish(u, [{ uid: "fire1", itemId: "fireplace", x: 3, z: 0, rot: 1 }]);
    const res = await house(u, "GET", "");
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const body = matches(HouseResponse, res.body);
    assert.deepEqual(body.house.layout, layout);
    assert.equal(body.house.milk, 100);
    assert.equal(body.house.staleSoon.milk?.amount, 100);
    assert.equal(body.house.staleSoon.cream?.amount, 20);
  });

  it("POST /api/progress/house/items answers 410 while the shop is closed", async () => {
    const u = await funded();
    const res = await house(u, "POST", "/items", { itemId: "fireplace", x: 3, z: 0, rot: 0 });
    assert.equal(res.status, 410);
  });

  it("PUT /api/progress/house/layout answers in the contract's shape", async () => {
    const u = await funded();
    const layout = await furnish(u, [{ uid: "fire1", itemId: "fireplace", x: 3, z: 0, rot: 0 }]);
    const moved = layout.map((e) => (e.uid === "fire1" ? { ...e, x: 4, rot: 2 } : e));
    const res = await house(u, "PUT", "/layout", { layout: moved });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const body = matches(HouseResponse, res.body);
    assert.deepEqual(body.house.layout, moved);
  });

  it("POST /api/progress/house/churn turns milk into cream", async () => {
    const u = await funded({ bitAward: 500, cream: 0 });
    const res = await house(u, "POST", "/churn", { to: "cream" });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const body = matches(HouseResponse, res.body);
    assert.equal(body.wallet.cream, 1);
    assert.equal(body.house.cream, 1);
  });

  it("POST /api/progress/house/feed feeds a bottle of cream", async () => {
    const u = await funded();
    const res = await house(u, "POST", "/feed", { currency: "cream" });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const body = matches(HouseResponse, res.body);
    assert.equal(body.wallet.cream, 19);
  });

  it("POST /api/progress/house/ice-cream: he eats it and is happy", async () => {
    const u = await funded();
    const res = await house(u, "POST", "/ice-cream", {});
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const body = matches(HouseResponse, res.body);
    assert.equal(body.house.treat, true);
  });

  it("POST /api/progress/house/drink: one glass less in the fridge", async () => {
    const u = await funded();
    const res = await house(u, "POST", "/drink", {});
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const body = matches(HouseResponse, res.body);
    assert.equal(body.wallet.bitAward, 99);
  });

  it("POST /api/progress/house/fire: a fireplace burns milk and the house is warm", async () => {
    const u = await funded();
    await furnish(u, [{ uid: "fire1", itemId: "fireplace", x: 3, z: 0, rot: 0 }]);
    const res = await house(u, "POST", "/fire", {});
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const body = matches(HouseResponse, res.body);
    assert.equal(body.house.warm, true);
    assert.equal(typeof body.house.warmThrough, "string");
  });
});

describe("contract: penguin wardrobe", () => {
  it("GET /api/progress/penguin, fresh account: the default look, nothing owned", async () => {
    const u = await funded();
    const res = await penguin(u, "GET", "");
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const body = matches(PenguinResponse, res.body);
    assert.deepEqual(body.penguin.look, { color: "blue", hat: null, shoes: null, outfit: null });
    assert.deepEqual(body.penguin.ownedItemIds, []);
  });

  it("POST /api/progress/penguin/items buys and wears, GET then shows it owned", async () => {
    const u = await funded({ bitAward: 500, cream: 50 });
    const res = await penguin(u, "POST", "/items", { itemId: "beanie" });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const body = matches(PenguinResponse, res.body);
    assert.equal(body.penguin.look.hat, "beanie");
    assert.deepEqual(body.penguin.ownedItemIds, ["beanie"]);

    const again = await penguin(u, "GET", "");
    assert.deepEqual(matches(PenguinResponse, again.body).penguin.ownedItemIds, ["beanie"]);
  });

  it("PUT /api/progress/penguin/look takes the hat off again", async () => {
    const u = await funded({ bitAward: 500, cream: 50 });
    await penguin(u, "POST", "/items", { itemId: "beanie" });
    const res = await penguin(u, "PUT", "/look", { look: { color: "blue", hat: null, shoes: null, outfit: null } });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const body = matches(PenguinResponse, res.body);
    assert.equal(body.penguin.look.hat, null);
    assert.deepEqual(body.penguin.ownedItemIds, ["beanie"]);
  });
});
