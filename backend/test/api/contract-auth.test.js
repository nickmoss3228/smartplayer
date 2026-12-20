// test/api/contract-auth.test.js — signing in, parsed against src/api/auth.ts.
// auth.controller.ts does not check its bodies with `satisfies` (see the
// header of src/api/auth.ts), so this file is the only thing holding the
// sign-in shapes to the contract the frontend and the mobile app rely on.

import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";

// The harness MUST be the first project import — see its header.
import { api, freshIdentity, lastCode, signupBody, startServer, stopServer } from "./harness.js";
import {
  AuthRefusal,
  DeviceLimitReached,
  LoginResponse,
  LogoutResponse,
  PhoneVerificationRequired,
  SignedIn,
  SignupResponse,
  ValidateTokenResponse,
} from "../../src/api/auth.js";

before(startServer);
after(stopServer);

/** Parse a body against a schema; on a mismatch, fail with zod's own report. */
function matches(schema, body) {
  const result = schema.safeParse(body);
  assert.ok(result.success, result.success ? "" : JSON.stringify(result.error.issues, null, 2));
  return result.data;
}

const login = (identity, device) =>
  api("POST", "/api/login", {
    body: { usernameOrEmail: identity.username, password: identity.password },
    device,
  });

/** Signup, then verification: returns the identity and the verified body. */
async function signedUp(device = "contract-dev-1") {
  const identity = freshIdentity("auth");
  const signup = await api("POST", "/api/signup", { body: signupBody(identity) });
  assert.equal(signup.status, 201, JSON.stringify(signup.body));
  matches(SignupResponse, signup.body);
  const pending = matches(PhoneVerificationRequired, signup.body);
  assert.notEqual(pending.phoneNumber, identity.phoneNumber, "the number must come back masked");

  const verify = await api("POST", "/api/verify-phone", {
    body: { ticket: pending.ticket, code: lastCode(identity.phoneNumber) },
    device,
  });
  assert.equal(verify.status, 200, JSON.stringify(verify.body));
  return { identity, verified: matches(SignedIn, verify.body) };
}

describe("contract: signing in", () => {
  it("signup asks for the phone, verification signs in, a new account is not onboarded", async () => {
    const { verified } = await signedUp();
    assert.equal(verified.user.onboardedAt, null);
    assert.equal(verified.user.englishLevel, null);
    assert.equal(verified.user.email, undefined, "a phone-only account sends no email");
  });

  it("login, validate-token and logout", async () => {
    const { identity } = await signedUp("contract-dev-a");
    const res = await login(identity, "contract-dev-a");
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const body = matches(LoginResponse, res.body);

    const valid = await api("GET", "/api/validate-token", { token: body.token });
    assert.equal(valid.status, 200);
    assert.equal(matches(ValidateTokenResponse, valid.body).user.id, body.user.id);

    const out = await api("POST", "/api/logout", { token: body.token });
    assert.equal(out.status, 200);
    assert.equal(matches(LogoutResponse, out.body).success, true);
  });

  it("a wrong password is a refusal with a message", async () => {
    const { identity } = await signedUp("contract-dev-b");
    const res = await login({ ...identity, password: "wrong-password-1" }, "contract-dev-b");
    assert.equal(res.status, 401);
    matches(AuthRefusal, res.body);
  });

  it("a fourth device gets the device picker", async () => {
    const { identity } = await signedUp("cd-1");
    assert.equal((await login(identity, "cd-2")).status, 200);
    assert.equal((await login(identity, "cd-3")).status, 200);
    const fourth = await login(identity, "cd-4");
    assert.equal(fourth.status, 409);
    const body = matches(DeviceLimitReached, fourth.body);
    assert.equal(body.devices.length, 3);
  });
});
