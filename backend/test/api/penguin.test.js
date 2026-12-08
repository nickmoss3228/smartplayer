// test/api/penguin.test.js — the penguin's wardrobe: first read, buying in each
// currency, and saving a look.

import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";

// The harness MUST be the first project import — see its header.
import "./harness.js";
import { DEFAULT_PENGUIN_LOOK, getWardrobeItem } from "../../src/config/wardrobeCatalog.js";
import { api, fundWallet, registerUser, startServer, stopServer, userRow } from "./harness.js";

before(startServer);
after(stopServer);

const get = (u) => api("GET", "/api/progress/penguin", { token: u.token });
const buy = (u, body) => api("POST", "/api/progress/penguin/items", { token: u.token, body });
const wear = (u, look) => api("PUT", "/api/progress/penguin/look", { token: u.token, body: { look } });

async function richUser(funds = {}) {
  const u = await registerUser();
  await fundWallet(u.id, { bitAward: 500, cream: 50, iceCream: 50, ...funds });
  return u;
}

async function wallet(u) {
  const { bitAward, cream, iceCream } = await userRow(u.id);
  return { bitAward, cream, iceCream };
}

const price = (id) => getWardrobeItem(id).price;

describe("first read", () => {
  it("gives the default look and nothing owned", async () => {
    const u = await richUser();
    const res = await get(u);
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.deepEqual(res.body.penguin.look, DEFAULT_PENGUIN_LOOK);
    assert.deepEqual(res.body.penguin.look, { color: "blue", hat: null, shoes: null, outfit: null });
    assert.deepEqual(res.body.penguin.ownedItemIds, []);
    assert.equal(res.body.wallet.bitAward, 500);
  });

  it("needs a login", async () => {
    const res = await api("GET", "/api/progress/penguin");
    assert.equal(res.status, 401);
  });
});

describe("buying", () => {
  it("a milk item charges only milk and is worn", async () => {
    const u = await richUser();
    const res = await buy(u, { itemId: "beanie" });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.deepEqual(await wallet(u), { bitAward: 500 - price("beanie"), cream: 50, iceCream: 50 });
    assert.equal(res.body.wallet.bitAward, 500 - price("beanie"));
    assert.deepEqual(res.body.penguin.ownedItemIds, ["beanie"]);
    assert.equal(res.body.penguin.look.hat, "beanie");
  });

  it("a cream item charges only cream and is worn", async () => {
    const u = await richUser();
    const res = await buy(u, { itemId: "sneakers" });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.deepEqual(await wallet(u), { bitAward: 500, cream: 50 - price("sneakers"), iceCream: 50 });
    assert.deepEqual(res.body.penguin.ownedItemIds, ["sneakers"]);
    assert.equal(res.body.penguin.look.shoes, "sneakers");
  });

  it("an ice-cream item charges only ice-cream and is worn", async () => {
    const u = await richUser();
    const res = await buy(u, { itemId: "crown" });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.deepEqual(await wallet(u), { bitAward: 500, cream: 50, iceCream: 50 - price("crown") });
    assert.deepEqual(res.body.penguin.ownedItemIds, ["crown"]);
    assert.equal(res.body.penguin.look.hat, "crown");
  });

  it("a colour is bought and worn like the rest", async () => {
    const u = await richUser();
    const res = await buy(u, { itemId: "pink" });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.penguin.look.color, "pink");
    assert.equal((await wallet(u)).cream, 50 - price("pink"));
  });

  it("wear:false buys without wearing", async () => {
    const u = await richUser();
    const res = await buy(u, { itemId: "scarf", wear: false });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.deepEqual(res.body.penguin.ownedItemIds, ["scarf"]);
    assert.equal(res.body.penguin.look.outfit, null);
    assert.equal((await wallet(u)).bitAward, 500 - price("scarf"));
    const again = await get(u);
    assert.equal(again.body.penguin.look.outfit, null);
    assert.deepEqual(again.body.penguin.ownedItemIds, ["scarf"]);
  });

  it("buying twice is a 409 and charges once", async () => {
    const u = await richUser();
    assert.equal((await buy(u, { itemId: "cap" })).status, 200);
    const second = await buy(u, { itemId: "cap" });
    assert.equal(second.status, 409, JSON.stringify(second.body));
    assert.equal((await wallet(u)).bitAward, 500 - price("cap"));
    assert.deepEqual((await get(u)).body.penguin.ownedItemIds, ["cap"]);
  });

  it("an unknown item and the starter colour are a 400", async () => {
    const u = await richUser();
    for (const body of [{ itemId: "nope" }, { itemId: "blue" }, {}, { itemId: 5 }]) {
      const res = await buy(u, body);
      assert.equal(res.status, 400, JSON.stringify(body));
    }
    assert.deepEqual(await wallet(u), { bitAward: 500, cream: 50, iceCream: 50 });
    assert.deepEqual((await get(u)).body.penguin.ownedItemIds, []);
  });

  it("a short balance is a 402 and nothing is charged", async () => {
    const u = await richUser({ bitAward: price("beanie") - 1, cream: price("santa") - 1, iceCream: price("crown") - 1 });
    const before = await wallet(u);
    for (const itemId of ["beanie", "santa", "crown"]) {
      const res = await buy(u, { itemId });
      assert.equal(res.status, 402, `${itemId}: ${JSON.stringify(res.body)}`);
    }
    assert.deepEqual(await wallet(u), before);
    const again = await get(u);
    assert.deepEqual(again.body.penguin.ownedItemIds, []);
    assert.deepEqual(again.body.penguin.look, DEFAULT_PENGUIN_LOOK);
  });

  it("another currency does not pay for it", async () => {
    const u = await richUser({ bitAward: 1000, cream: 0, iceCream: 0 });
    const res = await buy(u, { itemId: "santa" });
    assert.equal(res.status, 402);
    assert.equal((await wallet(u)).bitAward, 1000);
  });

  it("two purchases at once of the same item charge once", async () => {
    const u = await richUser();
    const results = await Promise.all([buy(u, { itemId: "tophat" }), buy(u, { itemId: "tophat" })]);
    const statuses = results.map((r) => r.status).sort();
    assert.deepEqual(statuses, [200, 409], JSON.stringify(results.map((r) => r.body)));
    assert.equal((await wallet(u)).cream, 50 - price("tophat"));
    assert.deepEqual((await get(u)).body.penguin.ownedItemIds, ["tophat"]);
  });
});

describe("wearing", () => {
  async function dressedUser() {
    const u = await richUser();
    for (const itemId of ["beanie", "rainboots", "scarf", "black"]) {
      assert.equal((await buy(u, { itemId, wear: false })).status, 200);
    }
    return u;
  }

  it("owned things can be worn and the next read returns them", async () => {
    const u = await dressedUser();
    const look = { color: "black", hat: "beanie", shoes: "rainboots", outfit: "scarf" };
    const res = await wear(u, look);
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.deepEqual(res.body.penguin.look, look);
    const again = await get(u);
    assert.deepEqual(again.body.penguin.look, look);
  });

  it("the free blue is always wearable", async () => {
    const u = await richUser();
    const res = await wear(u, { ...DEFAULT_PENGUIN_LOOK, color: "blue" });
    assert.equal(res.status, 200, JSON.stringify(res.body));
  });

  it("a slot other than colour can be emptied with null", async () => {
    const u = await dressedUser();
    const full = { color: "black", hat: "beanie", shoes: "rainboots", outfit: "scarf" };
    assert.equal((await wear(u, full)).status, 200);
    const emptied = { color: "black", hat: null, shoes: null, outfit: null };
    const res = await wear(u, emptied);
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.deepEqual((await get(u)).body.penguin.look, emptied);
  });

  it("is a 400 and changes nothing for a bad look", async () => {
    const u = await dressedUser();
    const good = { color: "black", hat: "beanie", shoes: "rainboots", outfit: "scarf" };
    assert.equal((await wear(u, good)).status, 200);

    const bad = {
      "an unowned item": { ...good, hat: "crown" },
      "an unowned colour": { ...good, color: "pink" },
      "an unknown id": { ...good, hat: "nope" },
      "an item of the wrong slot": { ...good, hat: "scarf" },
      "a null colour": { ...good, color: null },
      "a missing slot": { color: "black", hat: "beanie", shoes: "rainboots" },
      "an extra field": { ...good, cape: "cape" },
      "a number": { ...good, hat: 3 },
    };
    for (const [name, look] of Object.entries(bad)) {
      const res = await wear(u, look);
      assert.equal(res.status, 400, `${name}: ${JSON.stringify(res.body)}`);
    }
    for (const look of [null, "blue", [], undefined]) {
      const res = await api("PUT", "/api/progress/penguin/look", { token: u.token, body: { look } });
      assert.equal(res.status, 400, `look ${JSON.stringify(look)}`);
    }
    assert.deepEqual((await get(u)).body.penguin.look, good);
  });

  it("needs a login", async () => {
    const res = await api("PUT", "/api/progress/penguin/look", { body: { look: DEFAULT_PENGUIN_LOOK } });
    assert.equal(res.status, 401);
  });
});
