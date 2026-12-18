// config/houseCatalog.test.js — the rules a layout must keep, the footprint of a
// turned item and how a balance is shown as containers.

import test from "node:test";
import assert from "node:assert/strict";

import {
  HOUSE_ITEMS,
  MAX_HOUSE_ITEMS,
  footprint,
  getHouseItem,
  layoutProblem,
  milkContainers,
  starterLayout,
} from "./houseCatalog.js";

// x and z are `unknown` so a test can pass the junk a request body might carry.
const e = (uid: string, itemId: string, x: unknown, z: unknown, rot = 0) => ({ uid, itemId, x, z, rot });
const fridge = () => e("fridge", "fridge", 0, 0);

test("the starter layout is allowed", () => {
  assert.equal(layoutProblem(starterLayout()), null);
});

test("getHouseItem finds ids and nothing else", () => {
  assert.equal(getHouseItem("rug")?.flat, true);
  assert.equal(getHouseItem("nope"), null);
  assert.equal(getHouseItem(undefined), null);
  assert.equal(getHouseItem("toString"), null);
});

test("every item has a positive price except the starter, and fits the floor", () => {
  for (const item of HOUSE_ITEMS) {
    assert.ok(item.starter ? item.price === 0 : item.price > 0, item.id);
    assert.equal(layoutProblem([fridge(), ...(item.starter ? [] : [e("a", item.id, 7 - item.w + 1, 7 - item.d + 1)])]), null, item.id);
  }
});

test("layoutProblem names each reason", () => {
  assert.equal(layoutProblem(null), "not a list");
  assert.equal(layoutProblem({}), "not a list");
  assert.equal(layoutProblem(Array.from({ length: MAX_HOUSE_ITEMS + 1 }, () => fridge())), "too many things");
  assert.equal(layoutProblem([fridge(), null]), "bad entry");
  assert.equal(layoutProblem([fridge(), 5]), "bad entry");
  assert.equal(layoutProblem([fridge(), e("a", "ghost", 1, 1)]), "unknown item");
  assert.equal(layoutProblem([fridge(), e("a", "plant", 1, 1), e("a", "stool", 2, 2)]), "bad id");
  assert.equal(layoutProblem([fridge(), e("BAD", "plant", 1, 1)]), "bad id");
  assert.equal(layoutProblem([fridge(), e("", "plant", 1, 1)]), "bad id");
  assert.equal(layoutProblem([fridge(), e("a".repeat(17), "plant", 1, 1)]), "bad id");
  assert.equal(layoutProblem([fridge(), { itemId: "plant", x: 1, z: 1, rot: 0 }]), "bad id");
  assert.equal(layoutProblem([fridge(), e("a", "plant", -1, 1)]), "bad position");
  assert.equal(layoutProblem([fridge(), e("a", "plant", 1.5, 1)]), "bad position");
  assert.equal(layoutProblem([fridge(), e("a", "plant", "1", 1)]), "bad position");
  assert.equal(layoutProblem([fridge(), e("a", "plant", 1, 1, 4)]), "bad position");
  assert.equal(layoutProblem([fridge(), e("a", "plant", 1, 1, 1.5)]), "bad position");
  assert.equal(layoutProblem([fridge(), e("a", "plant", 8, 0)]), "outside the house");
  assert.equal(layoutProblem([fridge(), e("a", "sofa", 6, 0)]), "outside the house");
  assert.equal(layoutProblem([fridge(), e("a", "table", 7, 7, 1)]), "outside the house");
  assert.equal(layoutProblem([fridge(), e("a", "plant", 0, 0)]), "overlap");
  assert.equal(layoutProblem([fridge(), e("a", "sofa", 0, 0, 1)]), "overlap");
  assert.equal(layoutProblem([e("a", "plant", 1, 1)]), "missing starter");
  assert.equal(layoutProblem([fridge(), e("fridge2", "fridge", 3, 3)]), "missing starter");
});

test("a table turned a quarter and the sofa's last cell stay inside; one more cell does not", () => {
  assert.equal(layoutProblem([fridge(), e("a", "table", 7, 6, 1)]), null);
  assert.equal(layoutProblem([fridge(), e("a", "sofa", 5, 0)]), null);
  assert.equal(layoutProblem([fridge(), e("a", "sofa", 6, 0)]), "outside the house");
});

test("flat things go under solid ones but not under each other", () => {
  assert.equal(layoutProblem([fridge(), e("r", "rug", 0, 0), e("p", "plant", 1, 1)]), null);
  assert.equal(layoutProblem([fridge(), e("r", "rug", 2, 2), e("s", "rug", 3, 3)]), "overlap");
  assert.equal(layoutProblem([fridge(), e("r", "rug", 2, 2), e("s", "rug", 4, 2)]), null);
});

test("footprint swaps width and depth on odd turns", () => {
  const bed = getHouseItem("bed");
  assert.ok(bed);
  assert.deepEqual(footprint(bed, 0), { w: 2, d: 3 });
  assert.deepEqual(footprint(bed, 1), { w: 3, d: 2 });
  assert.deepEqual(footprint(bed, 2), { w: 2, d: 3 });
  assert.deepEqual(footprint(bed, 3), { w: 3, d: 2 });
});

test("milkContainers uses the biggest containers that fit", () => {
  assert.deepEqual(milkContainers(37), [
    { id: "jug", count: 1 },
    { id: "bottle", count: 2 },
    { id: "glass", count: 2 },
  ]);
  assert.deepEqual(milkContainers(0), []);
  assert.deepEqual(milkContainers(100), [{ id: "churn", count: 1 }]);
  assert.deepEqual(milkContainers(230), [
    { id: "churn", count: 2 },
    { id: "jug", count: 1 },
    { id: "bottle", count: 1 },
  ]);
  assert.deepEqual(milkContainers(-5), []);
  assert.deepEqual(milkContainers(undefined), []);
  assert.deepEqual(milkContainers(4.9), [{ id: "glass", count: 4 }]);
});
