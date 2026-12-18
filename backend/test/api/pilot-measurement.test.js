// test/api/pilot-measurement.test.js — the two measurement changes made for the
// pilot: the per-day activity counters (user_activity_day) and feedback that
// carries the sender and the page it was sent from.

import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";

// The harness MUST be the first project import — see its header.
import "./harness.js";
import { getQuizAnswerKey } from "../../src/config/quizData.js";
import { cleanPage } from "../../src/controllers/feedback.controller.js";
import { moscowDay } from "../../src/helpers/moscowDay.js";
import { adminToken, api, db, registerUser, schema, startServer, stopServer } from "./harness.js";

before(startServer);
after(stopServer);

const FREE = { difficulty: "easy", storyId: "leo", partNumber: 1 };
const answers = ({ difficulty, storyId, partNumber }, correct) =>
  getQuizAnswerKey(difficulty, storyId, partNumber).map((a) => (correct ? a : (a + 1) % 4));

async function days(userId) {
  const { eq } = await import("drizzle-orm");
  return db().select().from(schema.userActivityDay).where(eq(schema.userActivityDay.userId, userId));
}

/** Today's row, or undefined. The test runs well inside one Moscow day. */
async function today(userId) {
  const today = moscowDay();
  return (await days(userId)).find((r) => r.day === today);
}

async function feedbackRow(id) {
  const { eq } = await import("drizzle-orm");
  const [row] = await db().select().from(schema.feedback).where(eq(schema.feedback.id, id));
  return row;
}

const sendFeedback = (token, extra = {}) =>
  api("POST", "/api/feedback", { token, body: { name: "Tester", message: "It works", ...extra } });

describe("activity days", () => {
  it("a heartbeat creates today's Moscow row and the next one increments it", async () => {
    const u = await registerUser();
    assert.equal(await today(u.id), undefined);

    const first = await api("PATCH", "/api/user/heartbeat", { token: u.token });
    assert.equal(first.status, 200, JSON.stringify(first.body));
    assert.equal((await today(u.id)).heartbeats, 1);

    await api("PATCH", "/api/user/heartbeat", { token: u.token });
    const row = await today(u.id);
    assert.equal(row.heartbeats, 2);
    assert.equal((await days(u.id)).length, 1);
  });

  it("a listening sync adds exactly the raised amount; a sync that raises nothing adds nothing", async () => {
    const u = await registerUser();
    const sync = (totalSeconds) =>
      api("PATCH", "/api/progress/listening-time", { token: u.token, body: { totalSeconds } });

    assert.equal((await sync(100)).status, 200);
    assert.equal((await today(u.id)).listeningSeconds, 100);

    assert.equal((await sync(250)).status, 200);
    assert.equal((await today(u.id)).listeningSeconds, 250);

    // Lower and equal totals raise nothing.
    await sync(250);
    await sync(40);
    assert.equal((await today(u.id)).listeningSeconds, 250);
  });

  it("a quiz completion counts a submission, and a part passed only when it passes", async () => {
    const u = await registerUser();
    const complete = (correct) =>
      api("POST", "/api/progress/complete", { token: u.token, body: { ...FREE, answers: answers(FREE, correct) } });

    const failed = await complete(false);
    assert.equal(failed.status, 200, JSON.stringify(failed.body));
    let row = await today(u.id);
    assert.equal(row.quizSubmissions, 1);
    assert.equal(row.partsPassed, 0);

    const passed = await complete(true);
    assert.equal(passed.status, 200, JSON.stringify(passed.body));
    row = await today(u.id);
    assert.equal(row.quizSubmissions, 2);
    assert.equal(row.partsPassed, 1);
  });
});

describe("feedback", () => {
  it("stores the signed-in sender and a cleaned page", async () => {
    const u = await registerUser();
    const res = await sendFeedback(u.token, { page: "/levels/easy?token=x#a" });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    const row = await feedbackRow(res.body.feedback._id);
    assert.equal(row.userId, u.id);
    assert.equal(row.page, "/levels/easy");
  });

  it("stores a null sender for a guest", async () => {
    const res = await sendFeedback(undefined, { page: "/" });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    const row = await feedbackRow(res.body.feedback._id);
    assert.equal(row.userId, null);
    assert.equal(row.page, "/");
  });

  it("still accepts a message with an invalid token, as a guest", async () => {
    const res = await sendFeedback("not-a-real-token");
    assert.equal(res.status, 201, JSON.stringify(res.body));
    const row = await feedbackRow(res.body.feedback._id);
    assert.equal(row.userId, null);
    assert.equal(row.page, null);
  });

  it("the admin list returns userId and page", async () => {
    const u = await registerUser();
    const sent = await sendFeedback(u.token, { page: "/play/leo?x=1" });
    const admin = await adminToken();
    const list = await api("GET", "/api/feedback", { token: admin });
    assert.equal(list.status, 200);
    const item = list.body.feedback.find((f) => f._id === sent.body.feedback._id);
    assert.ok(item, "the new message is in the admin list");
    assert.equal(item.userId, u.id);
    assert.equal(item.page, "/play/leo");
  });
});

describe("cleanPage", () => {
  it("keeps a pathname and drops query and hash", () => {
    assert.equal(cleanPage("/a/b?x=1#h"), "/a/b");
    assert.equal(cleanPage("/a#h"), "/a");
  });
  it("refuses anything that is not a local path", () => {
    assert.equal(cleanPage("//evil.com"), null);
    assert.equal(cleanPage("https://x/y"), null);
    assert.equal(cleanPage("relative/path"), null);
    assert.equal(cleanPage(undefined), null);
    assert.equal(cleanPage(42), null);
    assert.equal(cleanPage({ a: 1 }), null);
  });
  it("truncates to 200 characters", () => {
    const out = cleanPage("/" + "a".repeat(299));
    assert.equal(out.length, 200);
    assert.ok(out.startsWith("/aaa"));
  });
});
