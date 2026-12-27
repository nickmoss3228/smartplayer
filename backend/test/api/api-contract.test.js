// test/api/api-contract.test.js — real responses, parsed against the API
// contract in src/api/. The frontend and the mobile app compile against those
// schemas, so a response that stops matching them is a break for every app
// version already installed, even when no test of the feature itself notices.
//
// Each endpoint gets the shapes that matter: a fresh account (nulls, zeros) and
// a lived-in one. When a schema in src/api/ grows, add its endpoint here.

import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";

// The harness MUST be the first project import — see its header.
import { api, fundWallet, registerUser, startServer, stopServer } from "./harness.js";
import { PhraseRepeatResponse, WalletResponse } from "../../src/api/wallet.js";

before(startServer);
after(stopServer);

/** Parse a body against a schema; on a mismatch, fail with zod's own report. */
function matches(schema, body) {
  const result = schema.safeParse(body);
  assert.ok(result.success, result.success ? "" : JSON.stringify(result.error.issues, null, 2));
  return result.data;
}

describe("contract: wallet", () => {
  it("GET /api/progress/wallet, new account: zero balances, nothing going stale", async () => {
    const u = await registerUser();
    const res = await api("GET", "/api/progress/wallet", { token: u.token });
    assert.equal(res.status, 200);
    const body = matches(WalletResponse, res.body);
    assert.equal(body.staleSoon.milk, null);
    assert.equal(body.staleSoon.cream, null);
  });

  it("GET /api/progress/wallet, funded account: the next stale batches", async () => {
    const u = await registerUser();
    await fundWallet(u.id, { bitAward: 40, cream: 3 });
    const res = await api("GET", "/api/progress/wallet", { token: u.token });
    assert.equal(res.status, 200);
    const body = matches(WalletResponse, res.body);
    assert.deepEqual(body.wallet, { bitAward: 40, cream: 3 });
    assert.equal(body.staleSoon.milk?.amount, 40);
    assert.equal(body.staleSoon.cream?.amount, 3);
  });

  it("POST /api/progress/phrase-repeat pays nothing and answers in the contract's shape", async () => {
    const u = await registerUser();
    const res = await api("POST", "/api/progress/phrase-repeat", { token: u.token, body: { repeatCount: 2 } });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const body = matches(PhraseRepeatResponse, res.body);
    assert.equal(body.milkAwarded, 0);
    assert.equal(body.bonus, null);
  });

  it("POST /api/progress/phrase-repeat refuses what it always refused, with the same message", async () => {
    const u = await registerUser();
    for (const body of [{ repeatCount: 4 }, { repeatCount: "2" }, {}, [2]]) {
      const res = await api("POST", "/api/progress/phrase-repeat", { token: u.token, body });
      assert.equal(res.status, 400, JSON.stringify(body));
      assert.equal(res.body.message, "repeatCount must be 1, 2, or 3");
    }
  });
});
