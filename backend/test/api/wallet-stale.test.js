// test/api/wallet-stale.test.js — milk and cream go stale: every credit is a
// dated batch (wallet_lot), debits take the batch that expires soonest, stale
// batches are swept on every read and debit, and ice cream is bought with cream
// and eaten at once. Time passes by moving wallet_lot.expires_at back.

import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";

// The harness MUST be the first project import — see its header.
import "./harness.js";
import { getQuizAnswerKey } from "../../src/config/quizData.js";
import { CHURN_COST, CREAM_REWARDS, ICE_CREAM, QUIZ_PASS_BITAWARD, SHELF_LIFE_DAYS } from "../../src/config/currency.js";
import { wallet as walletRepo } from "../../src/db/index.js";
import { dayBefore, moscowDay } from "../../src/helpers/moscowDay.js";
import { adminToken, api, db, fundWallet, registerUser, schema, setUserColumns, startServer, stopServer, userRow } from "./harness.js";

before(startServer);
after(stopServer);

const DAY = 86_400_000;

const getWallet = (u) => api("GET", "/api/progress/wallet", { token: u.token });
const getHouse = (u) => api("GET", "/api/progress/house", { token: u.token });
const churn = (u, to) => api("POST", "/api/progress/house/churn", { token: u.token, body: { to } });
const iceCream = (u) => api("POST", "/api/progress/house/ice-cream", { token: u.token });

/** A learner's batches of one currency, soonest to go stale first. */
async function lots(userId, currency) {
  const { and, asc, eq } = await import("drizzle-orm");
  const t = schema.walletLot;
  return db()
    .select()
    .from(t)
    .where(and(eq(t.userId, userId), eq(t.currency, currency)))
    .orderBy(asc(t.expiresAt));
}

/** Set one batch's expiry: `ms` from now (negative = already stale). */
async function setExpiry(lotId, ms) {
  const { eq } = await import("drizzle-orm");
  await db()
    .update(schema.walletLot)
    .set({ expiresAt: new Date(Date.now() + ms) })
    .where(eq(schema.walletLot.id, lotId));
}

function daysAhead(n) {
  return new Date(Date.parse(`${moscowDay()}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
}

describe("batches", () => {
  it("an award creates a batch that goes stale after the shelf life", async () => {
    const u = await registerUser();
    await walletRepo.award(u.id, { bitAward: 4, cream: 2 });
    const [milk] = await lots(u.id, "bitAward");
    const [cream] = await lots(u.id, "cream");
    assert.equal(milk.amount, 4);
    assert.equal(cream.amount, 2);
    const milkDays = (milk.expiresAt.getTime() - Date.now()) / DAY;
    const creamDays = (cream.expiresAt.getTime() - Date.now()) / DAY;
    assert.ok(Math.abs(milkDays - SHELF_LIFE_DAYS.bitAward) < 0.01, `milk keeps ${milkDays} days`);
    assert.ok(Math.abs(creamDays - SHELF_LIFE_DAYS.cream) < 0.01, `cream keeps ${creamDays} days`);
  });

  it("a passed quiz pays its milk as a batch", async () => {
    const u = await registerUser();
    const part = { difficulty: "easy", storyId: "leo", partNumber: 1 };
    const res = await api("POST", "/api/progress/complete", {
      token: u.token,
      body: { ...part, answers: getQuizAnswerKey("easy", "leo", 1) },
    });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const rows = await lots(u.id, "bitAward");
    assert.deepEqual(rows.map((r) => r.amount), [QUIZ_PASS_BITAWARD]);
  });

  it("stale milk is swept on the next wallet read", async () => {
    const u = await registerUser();
    await walletRepo.award(u.id, { bitAward: 3 });
    await walletRepo.award(u.id, { bitAward: 5 });
    const [first] = await lots(u.id, "bitAward");
    await setExpiry(first.id, -1000);
    const stale = (await lots(u.id, "bitAward")).find((r) => r.id === first.id);
    assert.ok(stale.expiresAt.getTime() < Date.now());
    const staleAmount = stale.amount;

    const res = await getWallet(u);
    assert.equal(res.status, 200);
    assert.equal(res.body.wallet.bitAward, 8 - staleAmount);
    assert.equal((await userRow(u.id)).bitAward, 8 - staleAmount);
    const left = await lots(u.id, "bitAward");
    assert.equal(left.length, 1);
    assert.ok(!left.some((r) => r.id === first.id), "the stale batch is still there");
  });

  it("a stale batch is swept before a debit, so it cannot pay for anything", async () => {
    const u = await registerUser();
    await walletRepo.award(u.id, { bitAward: 5 });
    const [only] = await lots(u.id, "bitAward");
    await setExpiry(only.id, -1000);
    const spent = await walletRepo.spend(u.id, 1);
    assert.equal(spent, null);
    assert.equal((await userRow(u.id)).bitAward, 0);
    assert.equal((await lots(u.id, "bitAward")).length, 0);
  });

  it("cream goes stale on its own, longer, clock", async () => {
    const u = await registerUser();
    await walletRepo.award(u.id, { bitAward: 2, cream: 3 });
    const [milk] = await lots(u.id, "bitAward");
    const [cream] = await lots(u.id, "cream");
    // milk a day over its week, cream still well inside its month
    await setExpiry(milk.id, -DAY);
    await setExpiry(cream.id, 20 * DAY);
    assert.deepEqual((await getWallet(u)).body.wallet, { bitAward: 0, cream: 3 });
  });
});

describe("spending", () => {
  it("takes the batch that expires soonest first, even if it was credited later", async () => {
    const u = await registerUser();
    await walletRepo.award(u.id, { bitAward: 4 }); // A
    await walletRepo.award(u.id, { bitAward: 6 }); // B
    const [a, b] = await lots(u.id, "bitAward");
    const byAmount = Object.fromEntries([a, b].map((r) => [r.amount, r.id]));
    // the 6 goes stale first, the 4 a day later
    await setExpiry(byAmount[6], 1 * DAY);
    await setExpiry(byAmount[4], 2 * DAY);

    const after = await walletRepo.spend(u.id, 7);
    assert.equal(after.bitAward, 3);
    const left = await lots(u.id, "bitAward");
    assert.deepEqual(left.map((r) => r.amount), [3]);
    assert.equal(left[0].id, byAmount[4], "the batch with more time left is the one that remains");
    assert.equal((await userRow(u.id)).bitAward, 3);
  });

  it("a partial spend shrinks the oldest batch and leaves the other whole", async () => {
    const u = await registerUser();
    await walletRepo.award(u.id, { bitAward: 5 });
    await walletRepo.award(u.id, { bitAward: 5 });
    const [old, fresh] = await lots(u.id, "bitAward");
    await setExpiry(old.id, 1 * DAY);
    await setExpiry(fresh.id, 5 * DAY);

    await walletRepo.spend(u.id, 3);
    const left = await lots(u.id, "bitAward");
    assert.deepEqual(left.map((r) => [r.id, r.amount]), [
      [old.id, 2],
      [fresh.id, 5],
    ]);
  });

  it("the balance always equals the sum of its batches", async () => {
    const u = await registerUser();
    for (const n of [2, 3, 4]) await walletRepo.award(u.id, { bitAward: n });
    await walletRepo.spend(u.id, 5);
    const sum = (await lots(u.id, "bitAward")).reduce((s, r) => s + r.amount, 0);
    assert.equal(sum, 4);
    assert.equal((await userRow(u.id)).bitAward, sum);
  });

  it("a harness-funded wallet can be spent", async () => {
    const u = await registerUser();
    await fundWallet(u.id, { bitAward: 10, cream: 2 });
    assert.equal((await walletRepo.spend(u.id, 10)).bitAward, 0);
    assert.equal((await walletRepo.spendFrom(u.id, "cream", 2)).cream, 0);
  });
});

describe("churning", () => {
  it("10 milk make 1 cream, a fresh batch that keeps for 30 days", async () => {
    const u = await registerUser();
    await fundWallet(u.id, { bitAward: 12 });
    await getHouse(u);
    const res = await churn(u, "cream");
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.deepEqual(res.body.wallet, { bitAward: 12 - CHURN_COST.cream.bitAward, cream: 1 });

    const [cream] = await lots(u.id, "cream");
    assert.equal(cream.amount, 1);
    const days = (cream.expiresAt.getTime() - Date.now()) / DAY;
    assert.ok(Math.abs(days - 30) < 0.01, `cream keeps ${days} days`);
    assert.deepEqual((await lots(u.id, "bitAward")).map((r) => r.amount), [2]);
  });

  it("churns the milk that would go stale first", async () => {
    const u = await registerUser();
    await walletRepo.award(u.id, { bitAward: 6 });
    await walletRepo.award(u.id, { bitAward: 6 });
    const [a, b] = await lots(u.id, "bitAward");
    await setExpiry(a.id, 1 * DAY);
    await setExpiry(b.id, 6 * DAY);
    await getHouse(u);
    assert.equal((await churn(u, "cream")).status, 200);
    const left = await lots(u.id, "bitAward");
    assert.deepEqual(left.map((r) => [r.id, r.amount]), [[b.id, 2]]);
  });

  it("only cream can be churned", async () => {
    const u = await registerUser();
    await fundWallet(u.id, { bitAward: 100, cream: 10 });
    for (const to of [undefined, "milk", "iceCream", "bitAward"]) {
      assert.equal((await churn(u, to)).status, 400, String(to));
    }
    assert.deepEqual((await getWallet(u)).body.wallet, { bitAward: 100, cream: 10 });
  });
});

describe("POST /progress/house/ice-cream", () => {
  const [[, price]] = Object.entries(ICE_CREAM.cost);

  it("is a 402 with less than 5 cream, and charges nothing", async () => {
    const u = await registerUser();
    await fundWallet(u.id, { cream: price - 1 });
    await getHouse(u);
    const res = await iceCream(u);
    assert.equal(res.status, 402);
    assert.equal((await userRow(u.id)).cream, price - 1);
    assert.equal((await lots(u.id, "cream"))[0].amount, price - 1);
  });

  it("takes 5 cream, feeds him 7 days ahead and makes him happy today", async () => {
    const u = await registerUser();
    await fundWallet(u.id, { cream: price + 2 });
    assert.equal((await getHouse(u)).body.house.treat, false);

    const res = await iceCream(u);
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.wallet.cream, 2);
    assert.equal(res.body.house.cream, 2);
    assert.equal(res.body.house.fedThrough, daysAhead(ICE_CREAM.feedDays));
    assert.equal(res.body.house.treat, true);
    assert.equal((await lots(u.id, "cream"))[0].amount, 2);
    assert.equal((await getHouse(u)).body.house.treat, true);
  });

  it("the treat lasts only that Moscow day", async () => {
    const u = await registerUser();
    await fundWallet(u.id, { cream: price });
    await getHouse(u);
    await iceCream(u);
    const { eq } = await import("drizzle-orm");
    await db().update(schema.userHouse).set({ treatDay: dayBefore(moscowDay()) }).where(eq(schema.userHouse.userId, u.id));
    assert.equal((await getHouse(u)).body.house.treat, false);
  });

  it("two at once with cream for one charge once", async () => {
    const u = await registerUser();
    await fundWallet(u.id, { cream: price });
    await getHouse(u);
    const results = await Promise.all([iceCream(u), iceCream(u)]);
    assert.deepEqual(results.map((r) => r.status).sort(), [200, 402]);
    assert.equal((await userRow(u.id)).cream, 0);
  });

  it("feed takes cream only", async () => {
    const u = await registerUser();
    await fundWallet(u.id, { cream: 3 });
    await getHouse(u);
    const feed = (currency) => api("POST", "/api/progress/house/feed", { token: u.token, body: { currency } });
    assert.equal((await feed("iceCream")).status, 400);
    assert.equal((await feed("bitAward")).status, 400);
    assert.equal((await feed("cream")).status, 200);
  });
});

describe("staleSoon", () => {
  it("is null for both on an empty wallet", async () => {
    const u = await registerUser();
    const res = await getWallet(u);
    assert.deepEqual(res.body.staleSoon, { milk: null, cream: null });
  });

  it("GET /progress/wallet names the next milk and cream to go stale", async () => {
    const u = await registerUser();
    await walletRepo.award(u.id, { bitAward: 3, cream: 2 });
    await walletRepo.award(u.id, { bitAward: 4 });
    const [m1, m2] = await lots(u.id, "bitAward");
    await setExpiry(m1.id, 2 * DAY);
    await setExpiry(m2.id, 5 * DAY);

    const { staleSoon } = (await getWallet(u)).body;
    assert.equal(staleSoon.milk.amount, m1.amount);
    assert.ok(Math.abs(Date.parse(staleSoon.milk.expiresAt) - (Date.now() + 2 * DAY)) < 60_000);
    assert.equal(staleSoon.cream.amount, 2);
    assert.ok(!Number.isNaN(Date.parse(staleSoon.cream.expiresAt)));
  });

  it("the house payload carries it too", async () => {
    const u = await registerUser();
    await walletRepo.award(u.id, { cream: 2 });
    const { house } = (await getHouse(u)).body;
    assert.equal(house.staleSoon.milk, null);
    assert.equal(house.staleSoon.cream.amount, 2);
  });
});

describe("admin grant", () => {
  it("credits milk and cream as batches", async () => {
    const admin = await adminToken();
    const u = await registerUser();
    const res = await api("POST", "/api/admin/grant-currency", {
      token: admin,
      body: { userId: u.id, bitAward: 3, cream: 2 },
    });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.deepEqual((await lots(u.id, "bitAward")).map((r) => r.amount), [3]);
    assert.deepEqual((await lots(u.id, "cream")).map((r) => r.amount), [2]);
    // ice cream is not a currency any more: nothing to grant
    const ice = await api("POST", "/api/admin/grant-currency", { token: admin, body: { userId: u.id, iceCream: 1 } });
    assert.equal(ice.status, 400);
  });
});

describe("cream rewards on POST /progress/complete", () => {
  const part = (storyId, partNumber) => ({ difficulty: "easy", storyId, partNumber });
  const pass = (u, p) =>
    api("POST", "/api/progress/complete", {
      token: u.token,
      body: { ...p, answers: getQuizAnswerKey(p.difficulty, p.storyId, p.partNumber) },
    });

  it("pays 1 cream when the streak reaches a multiple of 7", async () => {
    const u = await registerUser();
    await setUserColumns(u.id, { streakCurrent: 6, streakLongest: 6, streakLastSubmittedDate: dayBefore(moscowDay()) });
    const res = await pass(u, part("leo", 1));
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.deepEqual(res.body.cream, { storyFinished: 0, streakWeek: CREAM_REWARDS.streakWeek });
    assert.equal((await userRow(u.id)).streakCurrent, 7);
    assert.equal((await userRow(u.id)).cream, CREAM_REWARDS.streakWeek);
    assert.deepEqual((await lots(u.id, "cream")).map((r) => r.amount), [CREAM_REWARDS.streakWeek]);
  });

  it("pays no streak cream off a week, and the cream field is null", async () => {
    const u = await registerUser();
    await setUserColumns(u.id, { streakCurrent: 4, streakLongest: 4, streakLastSubmittedDate: dayBefore(moscowDay()) });
    const res = await pass(u, part("leo", 1));
    assert.equal(res.status, 200);
    assert.equal(res.body.cream, null);
    assert.equal((await userRow(u.id)).cream, 0);
  });

  it("pays 2 cream when the first pass completes every part of a story", async () => {
    // news-roland-garros has two parts, both with a static quiz; part 2 is paid
    const u = await registerUser();
    const grant = await api("POST", "/api/admin/grant-entitlement", {
      token: await adminToken(),
      body: { userId: u.id, sku: "story-easy-news-roland-garros" },
    });
    assert.equal(grant.status, 200, JSON.stringify(grant.body));
    const first = await pass(u, part("news-roland-garros", 1));
    if (first.status !== 200) {
      assert.fail(`could not pass part 1 of a short story: ${first.status} ${JSON.stringify(first.body)}`);
    }
    assert.equal(first.body.cream, null, "one part of two is not the story");
    const last = await pass(u, part("news-roland-garros", 2));
    assert.equal(last.status, 200, JSON.stringify(last.body));
    assert.equal(last.body.cream.storyFinished, CREAM_REWARDS.storyFinished);
    assert.equal((await userRow(u.id)).cream, CREAM_REWARDS.storyFinished + last.body.cream.streakWeek);

    // passing it again pays nothing more
    const again = await pass(u, part("news-roland-garros", 2));
    assert.equal(again.body.cream, null);
  });
});
