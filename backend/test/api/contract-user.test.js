// test/api/contract-user.test.js — the learner's account, parsed against the API
// contract in src/api/user.ts. See api-contract.test.js for the idea.

import assert from "node:assert/strict";
import crypto from "node:crypto";
import { after, before, describe, it } from "node:test";

// The harness MUST be the first project import — see its header.
import { api, db, registerUser, schema, startServer, stopServer } from "./harness.js";
import {
  DeleteAccountResponse,
  EntitlementsResponse,
  HeartbeatResponse,
  OnboardingResponse,
  ProfileResponse,
  SearchPlayersResponse,
} from "../../src/api/user.js";

before(startServer);
after(stopServer);

/** Parse a body against a schema; on a mismatch, fail with zod's own report. */
function matches(schema, body) {
  const result = schema.safeParse(body);
  assert.ok(result.success, result.success ? "" : JSON.stringify(result.error.issues, null, 2));
  return result.data;
}

describe("contract: profile", () => {
  it("GET /api/user/profile, no email, no password change yet", async () => {
    const u = await registerUser();
    const res = await api("GET", "/api/user/profile", { token: u.token });
    assert.equal(res.status, 200);
    const body = matches(ProfileResponse, res.body);
    assert.equal(body.username, u.username);
    assert.equal(body.nickname, u.username);
    assert.equal(body.passwordChangedAt, null);
  });

  it("GET /api/user/profile, with an email", async () => {
    const email = `c-${crypto.randomUUID().slice(0, 8)}@example.com`;
    const u = await registerUser({ email });
    const res = await api("GET", "/api/user/profile", { token: u.token });
    assert.equal(res.status, 200);
    assert.equal(matches(ProfileResponse, res.body).email, email);
  });

  it("PATCH /api/user/profile sets the nickname", async () => {
    const u = await registerUser();
    const res = await api("PATCH", "/api/user/profile", { token: u.token, body: { nickname: "  Pingu  " } });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(matches(ProfileResponse, res.body).nickname, "Pingu");
  });

  it("GET /api/user/profile after a password change: passwordChangedAt is an ISO string", async () => {
    const u = await registerUser();
    const change = await api("POST", "/api/change-password", {
      token: u.token,
      device: u.device,
      body: { currentPassword: u.password, newPassword: `${u.password}-new1` },
    });
    assert.equal(change.status, 200, JSON.stringify(change.body));
    const token = change.body.token ?? u.token;
    const res = await api("GET", "/api/user/profile", { token });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const body = matches(ProfileResponse, res.body);
    assert.equal(typeof body.passwordChangedAt, "string");
    assert.ok(!Number.isNaN(Date.parse(body.passwordChangedAt)));
  });
});

describe("contract: onboarding", () => {
  it("PATCH, complete and restart answer in the contract's shape", async () => {
    const u = await registerUser();

    const saved = await api("PATCH", "/api/user/onboarding", { token: u.token, body: { englishLevel: "beginner" } });
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    assert.deepEqual(matches(OnboardingResponse, saved.body).onboarding, {
      englishLevel: "beginner",
      listeningExperience: null,
      onboardedAt: null,
    });

    const done = await api("POST", "/api/user/onboarding/complete", {
      token: u.token,
      body: { englishLevel: "advanced", listeningExperience: "immersion" },
    });
    assert.equal(done.status, 200, JSON.stringify(done.body));
    const finished = matches(OnboardingResponse, done.body).onboarding;
    assert.equal(finished.englishLevel, "advanced");
    assert.equal(typeof finished.onboardedAt, "string");
    assert.ok(!Number.isNaN(Date.parse(finished.onboardedAt)));

    const restarted = await api("POST", "/api/user/onboarding/restart", { token: u.token });
    assert.equal(restarted.status, 200, JSON.stringify(restarted.body));
    assert.deepEqual(matches(OnboardingResponse, restarted.body).onboarding, {
      englishLevel: null,
      listeningExperience: null,
      onboardedAt: null,
    });
  });

  it("POST /api/user/onboarding/complete with skipped: true and no answers", async () => {
    const u = await registerUser();
    const res = await api("POST", "/api/user/onboarding/complete", { token: u.token, body: { skipped: true } });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(typeof matches(OnboardingResponse, res.body).onboarding.onboardedAt, "string");
  });
});

describe("contract: heartbeat", () => {
  it("PATCH /api/user/heartbeat", async () => {
    const u = await registerUser();
    const res = await api("PATCH", "/api/user/heartbeat", { token: u.token });
    assert.equal(res.status, 200);
    matches(HeartbeatResponse, res.body);
  });
});

describe("contract: player search", () => {
  it("GET /api/user/search finds another player, and answers empty for a short query", async () => {
    const me = await registerUser();
    const other = await registerUser();
    const res = await api("GET", `/api/user/search?q=${encodeURIComponent(other.username)}`, { token: me.token });
    assert.equal(res.status, 200);
    const body = matches(SearchPlayersResponse, res.body);
    const found = body.players.find((p) => p.id === other.id);
    assert.ok(found, "the other player is listed");
    assert.equal(found.username, other.username);
    assert.ok(!body.players.some((p) => p.id === me.id), "not myself");

    const short = await api("GET", "/api/user/search?q=a", { token: me.token });
    assert.equal(short.status, 200);
    assert.deepEqual(matches(SearchPlayersResponse, short.body).players, []);
  });
});

describe("contract: entitlements", () => {
  it("GET /api/user/entitlements, new account: nothing owned", async () => {
    const u = await registerUser();
    const res = await api("GET", "/api/user/entitlements", { token: u.token });
    assert.equal(res.status, 200);
    const body = matches(EntitlementsResponse, res.body);
    assert.deepEqual(body.entitlements, []);
    assert.equal(body.currency, "RUB");
  });

  it("GET /api/user/entitlements, with a perpetual and an expiring row", async () => {
    const u = await registerUser();
    await db().insert(schema.userEntitlement).values([
      { id: crypto.randomUUID(), userId: u.id, sku: "set-leo", source: "purchase" },
      { id: crypto.randomUUID(), userId: u.id, sku: "pack-easy", source: "admin", expiresAt: new Date(Date.now() + 7 * 864e5) },
    ]);
    const res = await api("GET", "/api/user/entitlements", { token: u.token });
    assert.equal(res.status, 200);
    const body = matches(EntitlementsResponse, res.body);
    assert.equal(body.entitlements.length, 2);
    const perpetual = body.entitlements.find((e) => e.sku === "set-leo");
    const expiring = body.entitlements.find((e) => e.sku === "pack-easy");
    assert.equal(perpetual.expiresAt, null);
    assert.ok(!Number.isNaN(Date.parse(perpetual.grantedAt)));
    assert.equal(typeof expiring.expiresAt, "string");
  });
});

describe("contract: account deletion", () => {
  it("DELETE /api/user/account", async () => {
    const u = await registerUser();
    const res = await api("DELETE", "/api/user/account", { token: u.token, device: u.device, body: { password: u.password } });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    matches(DeleteAccountResponse, res.body);
  });
});
