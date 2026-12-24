// test/api/guest-login.test.js — the staging-only throwaway tester accounts
// (controllers/guest.controller.js, jobs/expireGuests.js).
//
// Its own file: it flips config.guestLogin, and node --test runs each file in
// its own process, so the switch cannot leak into other suites.

import assert from "node:assert/strict";
import { after, before, beforeEach, describe, it } from "node:test";

// The harness MUST be the first project import — see its header.
import {
  api,
  freshIdentity,
  registerUser,
  setUserColumns,
  signupBody,
  startServer,
  stopServer,
  userRow,
} from "./harness.js";
import { config } from "../../src/config/env.js";
import { getCatalog } from "../../src/helpers/catalogStore.js";
import { expireGuests } from "../../src/jobs/expireGuests.js";

before(startServer);
after(stopServer);

const original = structuredClone(config.guestLogin);
beforeEach(() => {
  config.guestLogin = { ...original, enabled: true, ttlHours: 24 };
});
after(() => {
  config.guestLogin = original;
});

describe("guest login switched off", () => {
  it("both endpoints answer 404, so the login page shows nothing", async () => {
    config.guestLogin.enabled = false;
    assert.equal((await api("GET", "/api/guest-login")).status, 404);
    assert.equal((await api("POST", "/api/guest-login", { body: { preset: "fresh" } })).status, 404);
  });
});

describe("guest login switched on", () => {
  it("reports itself to the login page", async () => {
    const res = await api("GET", "/api/guest-login");
    assert.equal(res.status, 200);
    assert.deepEqual(res.body, { enabled: true, ttlHours: 24 });
  });

  it("fresh: a working session for a brand-new learner", async () => {
    const res = await api("POST", "/api/guest-login", { body: { preset: "fresh" } });
    assert.equal(res.status, 201);
    assert.match(res.body.user.username, /^tester-[0-9a-f]{6}$/);
    assert.equal(res.body.user.onboardedAt, null);

    const profile = await api("GET", "/api/validate-token", { token: res.body.token });
    assert.equal(profile.status, 200);

    const row = await userRow(res.body.user.id);
    assert.equal(row.bitAward, 0);
    assert.equal(row.phoneNumber, null);
    assert.equal(row.email, null);
    const owned = await api("GET", "/api/user/entitlements", { token: res.body.token });
    assert.deepEqual(owned.body.entitlements, []);
  });

  it("unlocked: onboarding done, a full wallet, every level pack", async () => {
    const res = await api("POST", "/api/guest-login", { body: { preset: "unlocked" } });
    assert.equal(res.status, 201);
    assert.ok(res.body.user.onboardedAt, "onboarding is skipped");

    // As the app reads it, so a currency added to the wallet has to be given here too.
    const wallet = await api("GET", "/api/progress/wallet", { token: res.body.token });
    assert.equal(wallet.status, 200);
    assert.deepEqual(wallet.body.wallet, { bitAward: 5000, cream: 1000 });

    const levels = (await getCatalog()).products.filter((p) => p.kind === "level").map((p) => p.sku);
    const owned = await api("GET", "/api/user/entitlements", { token: res.body.token });
    assert.deepEqual(owned.body.entitlements.map((e) => e.sku).sort(), [...levels].sort());
  });

  it("refuses an unknown preset", async () => {
    const res = await api("POST", "/api/guest-login", { body: { preset: "admin" } });
    assert.equal(res.status, 400);
  });

  it("a real signup cannot take a tester- name, or the cleanup would delete it", async () => {
    const id = { ...freshIdentity(), username: "tester-abcdef" };
    const res = await api("POST", "/api/signup", { body: signupBody(id) });
    assert.equal(res.status, 400);
    assert.match(res.body.message, /tester-/);
  });
});

describe("expiry", () => {
  it("deletes testers older than the TTL, keeps young ones and real accounts", async () => {
    const old = (await api("POST", "/api/guest-login", { body: { preset: "unlocked" } })).body;
    const young = (await api("POST", "/api/guest-login", { body: { preset: "fresh" } })).body;
    const real = await registerUser();

    const dayAgo = new Date(Date.now() - 25 * 60 * 60 * 1000);
    await setUserColumns(old.user.id, { createdAt: dayAgo });
    await setUserColumns(real.id, { createdAt: dayAgo });

    const deleted = await expireGuests({ ttlHours: 24 });
    assert.ok(deleted >= 1);
    assert.equal(await userRow(old.user.id), null, "the expired tester is gone");
    assert.ok(await userRow(young.user.id), "a tester made today stays");
    assert.ok(await userRow(real.id), "a real account is never touched");

    // Its token died with it.
    const res = await api("GET", "/api/validate-token", { token: old.token });
    assert.equal(res.status, 401);
  });

  it("is a no-op that does not throw when nothing has expired", async () => {
    assert.equal(typeof (await expireGuests({ ttlHours: 24 * 365 })), "number");
  });
});
