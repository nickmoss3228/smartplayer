// test/api/telegram.test.js — what the owner is told on Telegram, and that a
// broken relay never reaches the person using the app. A local HTTP server
// stands in for the Google Apps Script, 302 and all.

import assert from "node:assert/strict";
import http from "node:http";
import { after, before, beforeEach, describe, it } from "node:test";

// The harness MUST be the first project import — see its header.
import { api, registerUser, startServer, stopServer } from "./harness.js";
import { config } from "../../src/config/env.js";
import { alertError, closeAlertWindow, describeError, safePath } from "../../src/helpers/errorAlerts.js";
import { flushNotifications, notify } from "../../src/services/telegram.service.js";

const SECRET = "test-relay-secret";
let relay;
let received = [];
let failures = 0; // how many of the next posts the relay refuses

before(async () => {
  await startServer();
  relay = http.createServer((req, res) => {
    if (req.method === "GET") return res.end(req.url === "/ok" ? '{"ok":true}' : '{"ok":false,"error":"nope"}');
    let raw = "";
    req.on("data", (chunk) => (raw += chunk));
    req.on("end", () => {
      const ok = failures-- <= 0;
      if (ok) received.push(JSON.parse(raw));
      res.writeHead(302, { Location: ok ? "/ok" : "/refused" }).end();
    });
  });
  await new Promise((resolve) => relay.listen(0, "127.0.0.1", resolve));
});

beforeEach(async () => {
  await flushNotifications(5000);
  received = [];
  failures = 0;
  config.telegram.relayUrl = `http://127.0.0.1:${relay.address().port}/`;
  config.telegram.relaySecret = SECRET;
});

after(async () => {
  config.telegram.relayUrl = null;
  relay.closeAllConnections();
  await new Promise((resolve) => relay.close(resolve));
  await stopServer();
});

const texts = async () => {
  await flushNotifications(5000);
  return received.map((m) => m.text);
};

/** Payment messages are queued after the callback is answered, so wait. */
async function waitForText(pattern) {
  for (let i = 0; i < 100; i++) {
    const hit = (await texts()).find((t) => pattern.test(t));
    if (hit) return hit;
    await new Promise((r) => setTimeout(r, 50));
  }
  assert.fail(`no message matched ${pattern}: ${JSON.stringify(received)}`);
}

async function pay(u, sim) {
  const order = await api("POST", "/api/payments/orders", { token: u.token, body: { skus: ["story-easy-leo"] } });
  assert.equal(order.status, 200, JSON.stringify(order.body));
  const fp = new URL(order.body.confirmationUrl).searchParams.get("fp");
  await api("POST", `/api/payments/fake/${fp}/act`, { body: { action: "pay", sim } });
  return order.body;
}

describe("telegram notifications", () => {
  it("reports a new account once, without the username or phone number", async () => {
    const u = await registerUser();
    const all = await texts();
    assert.equal(all.length, 1, JSON.stringify(all));
    assert.match(all[0], /^New account\nDevice: /);
    assert.ok(!all[0].includes(u.username));
    assert.ok(!all[0].includes(u.phoneNumber.slice(1)));
    assert.equal(received[0].secret, SECRET);
  });

  it("reports a login, and not a failed one", async () => {
    const u = await registerUser();
    await texts();
    received = [];
    const bad = await api("POST", "/api/login", { body: { usernameOrEmail: u.username, password: "wrong-one-1" } });
    assert.equal(bad.status, 401);
    const good = await api("POST", "/api/login", {
      device: u.device,
      body: { usernameOrEmail: u.username, password: u.password },
    });
    assert.equal(good.status, 200, JSON.stringify(good.body));
    const all = await texts();
    assert.equal(all.length, 1, JSON.stringify(all));
    assert.match(all[0], /^Login\nDevice: /);
    assert.ok(!all[0].includes(u.username));
  });

  it("reports feedback from a guest and from an account, without the name or the words", async () => {
    const u = await registerUser();
    const body = { name: "Anna", message: "Too <b>fast</b>", page: "/lessons?x=1" };
    assert.equal((await api("POST", "/api/feedback", { body })).status, 201);
    assert.equal((await api("POST", "/api/feedback", { token: u.token, body })).status, 201);
    assert.deepEqual((await texts()).slice(1), [
      "New feedback (not signed in)\nPage: /lessons\nRead it in the admin panel.",
      "New feedback (signed in)\nPage: /lessons\nRead it in the admin panel.",
    ]);
  });

  it("reports a purchase once, even when the callback is delivered twice", async () => {
    const u = await registerUser();
    const order = await pay(u, { deliver: "twice" });
    const text = await waitForText(/^Purchase/);
    assert.match(text, /^Purchase\nItems: story-easy-leo\nOrder total: 290\.00 /);
    assert.ok(!text.includes(u.username));
    assert.ok(text.includes(order.orderId));
    await new Promise((r) => setTimeout(r, 600)); // the duplicate lands ~200ms behind
    assert.equal((await texts()).filter((t) => t.startsWith("Purchase")).length, 1);
  });

  it("reports a payment whose amount does not match", async () => {
    const u = await registerUser();
    await pay(u, { amount: "wrong" });
    await waitForText(/^Payment needs checking/);
  });

  it("retries a refused message, then gives up and carries on", async () => {
    failures = 1;
    notify("second try", [10]);
    assert.deepEqual(await texts(), ["second try"]);

    failures = 2;
    notify("lost", [10]);
    notify("next", [10]);
    assert.deepEqual(await texts(), ["second try", "next"]);
  });

  it("sends nothing when unconfigured", async () => {
    config.telegram.relaySecret = null;
    await registerUser();
    assert.deepEqual(await texts(), []);
  });

  it("reports a 500 a controller answered itself, and counts repeats into one summary", async () => {
    closeAlertWindow();
    await texts();
    received = [];
    // Makes the real endpoint fail inside its own try/catch.
    const { db } = await import("./harness.js");
    const { sql } = await import("drizzle-orm");
    await db().execute(sql`ALTER TABLE feedback RENAME TO feedback_hidden`);
    try {
      for (let i = 0; i < 3; i++) {
        const res = await api("POST", "/api/feedback?x=secret", { body: { name: "Anna", message: "private words" } });
        assert.equal(res.status, 500);
      }
    } finally {
      await db().execute(sql`ALTER TABLE feedback_hidden RENAME TO feedback`);
    }
    assert.deepEqual(await texts(), ["Server error\n500 POST /api/feedback"]);
    closeAlertWindow();
    assert.equal((await texts())[1], "More server errors in the last 10 minutes:\n2 x 500 POST /api/feedback");
  });

  it("a refused request (4xx) is not an error alert", async () => {
    assert.equal((await api("POST", "/api/feedback", { body: {} })).status, 400);
    assert.deepEqual(await texts(), []);
  });

  it("a storm of different errors sends five alerts and one summary", async () => {
    for (let i = 0; i < 300; i++) alertError(`problem ${i}`);
    assert.equal((await texts()).length, 5);
    closeAlertWindow();
    const all = await texts();
    assert.equal(all.length, 6);
    assert.match(all[5], /200 x other errors/);
    assert.match(all[5], /and \d+ other kinds$/);
  });

  it("alerts carry no ids, tokens or error messages", () => {
    assert.equal(safePath("/api/orders/98406277-e3c3-4fc0-985e-e006bfab1d28/7?t=abc"), "/api/orders/:id/:id");
    const error = Object.assign(new TypeError("phone +79990001122"), { code: "23505" });
    assert.match(describeError(error), /^TypeError 23505/);
    assert.ok(!describeError(error).includes("7999"));
  });

  it("an unreachable relay does not affect the request", async () => {
    config.telegram.relayUrl = "http://127.0.0.1:1/";
    const res = await api("POST", "/api/feedback", { body: { name: "Anna", message: "Hi" } });
    assert.equal(res.status, 201);
    config.telegram.relayUrl = null; // the pending retry then ends at once
  });
});
