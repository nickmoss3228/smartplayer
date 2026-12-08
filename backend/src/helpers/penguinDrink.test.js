// helpers/penguinDrink.test.js — the daily drink rule: what a read of the house
// takes out of the fridge, and what is forgiven when the fridge runs dry.

import test from "node:test";
import assert from "node:assert/strict";

import { daysBetween, daysOfMilk, drinkPlan } from "./penguinDrink.js";

test("a new house drinks nothing and is fed today", () => {
  assert.deepEqual(drinkPlan({ fedThrough: null, today: "2026-03-10", balance: 5 }), {
    drink: 0,
    fedThrough: "2026-03-10",
    hungry: false,
  });
});

test("the same day drinks nothing, even with an empty fridge", () => {
  for (const balance of [0, 9]) {
    assert.deepEqual(drinkPlan({ fedThrough: "2026-03-10", today: "2026-03-10", balance }), {
      drink: 0,
      fedThrough: "2026-03-10",
      hungry: false,
    });
  }
});

test("a clock that went backwards drinks nothing", () => {
  const plan = drinkPlan({ fedThrough: "2026-03-12", today: "2026-03-10", balance: 5 });
  assert.equal(plan.drink, 0);
  assert.equal(plan.fedThrough, "2026-03-12");
  assert.equal(plan.hungry, false);
});

test("enough milk pays every owed day and he stays fed", () => {
  assert.deepEqual(drinkPlan({ fedThrough: "2026-03-07", today: "2026-03-10", balance: 3 }), {
    drink: 3,
    fedThrough: "2026-03-10",
    hungry: false,
  });
  assert.equal(drinkPlan({ fedThrough: "2026-03-07", today: "2026-03-10", balance: 50 }).drink, 3);
});

test("too little milk drinks what there is, goes hungry and forgives the rest", () => {
  assert.deepEqual(drinkPlan({ fedThrough: "2026-03-07", today: "2026-03-10", balance: 1 }), {
    drink: 1,
    fedThrough: "2026-03-09",
    hungry: true,
  });
});

test("no milk at all drinks nothing and is hungry", () => {
  assert.deepEqual(drinkPlan({ fedThrough: "2026-03-09", today: "2026-03-10", balance: 0 }), {
    drink: 0,
    fedThrough: "2026-03-09",
    hungry: true,
  });
});

test("a missing, negative or fractional balance counts as whole glasses, never below zero", () => {
  assert.equal(drinkPlan({ fedThrough: "2026-03-09", today: "2026-03-10", balance: undefined }).hungry, true);
  assert.equal(drinkPlan({ fedThrough: "2026-03-09", today: "2026-03-10", balance: -4 }).drink, 0);
  assert.equal(drinkPlan({ fedThrough: "2026-03-08", today: "2026-03-10", balance: 1.9 }).drink, 1);
});

test("hungry day is the day before today, across a month start", () => {
  const plan = drinkPlan({ fedThrough: "2026-02-27", today: "2026-03-01", balance: 0 });
  assert.equal(plan.fedThrough, "2026-02-28");
  assert.equal(plan.hungry, true);
});

test("daysBetween counts across a month end, a year end and a leap day", () => {
  assert.equal(daysBetween("2026-01-30", "2026-02-02"), 3);
  assert.equal(daysBetween("2026-02-27", "2026-03-01"), 2);
  assert.equal(daysBetween("2024-02-27", "2024-03-01"), 3);
  assert.equal(daysBetween("2025-12-31", "2026-01-01"), 1);
  assert.equal(daysBetween("2026-03-10", "2026-03-10"), 0);
  assert.equal(daysBetween("2026-03-10", "2026-03-08"), -2);
});

test("daysOfMilk is whole days the balance feeds", () => {
  assert.equal(daysOfMilk(0), 0);
  assert.equal(daysOfMilk(12), 12);
  assert.equal(daysOfMilk(-3), 0);
  assert.equal(daysOfMilk(undefined), 0);
});
