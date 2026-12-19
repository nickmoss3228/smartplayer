// test/api/account-delete.test.js — Settings → «Удалить аккаунт».

import assert from "node:assert/strict";
import crypto from "node:crypto";
import { after, before, describe, it } from "node:test";

import { api, db, registerUser, schema, startServer, stopServer, userRow } from "./harness.js";

before(startServer);
after(stopServer);

const remove = (u, password) =>
  api("DELETE", "/api/user/account", { token: u.token, device: u.device, body: password === undefined ? {} : { password } });

describe("DELETE /api/user/account", () => {
  it("deletes the account with the right password, and it can no longer sign in", async () => {
    const u = await registerUser();
    const res = await remove(u, u.password);
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.deleted, true);
    assert.equal(await userRow(u.id), null);

    const login = await api("POST", "/api/login", { body: { usernameOrEmail: u.username, password: u.password } });
    assert.equal(login.status, 401);
    assert.notEqual((await api("GET", "/api/user/profile", { token: u.token })).status, 200);
  });

  it("refuses a wrong password with 400 (not 401) and keeps the account", async () => {
    const u = await registerUser();
    const res = await remove(u, "not-my-password");
    assert.equal(res.status, 400);
    assert.equal(res.body.code, "WRONG_PASSWORD");
    assert.ok(await userRow(u.id));
  });

  it("asks for the password", async () => {
    const u = await registerUser();
    const res = await remove(u);
    assert.equal(res.status, 400);
    assert.equal(res.body.code, "PASSWORD_REQUIRED");
    assert.ok(await userRow(u.id));
  });

  it("needs a session", async () => {
    const res = await api("DELETE", "/api/user/account", { body: { password: "x" } });
    assert.equal(res.status, 401);
  });

  it("keeps an account that has payment records, with 409", async () => {
    const u = await registerUser();
    await db().insert(schema.payment).values({ id: crypto.randomUUID(), userId: u.id, amountMinor: 100 });
    const res = await remove(u, u.password);
    assert.equal(res.status, 409, JSON.stringify(res.body));
    assert.equal(res.body.code, "HAS_PAYMENTS");
    assert.ok(await userRow(u.id));
  });
});
