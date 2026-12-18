// test/api/testing.test.js — taking a listening test (/api/testing): a test is
// built from approved items the student was never given, answers never leave
// the server before submitting, plays are counted, the clock closes a test,
// and a student never gets the same item twice.
//
// Plays answer with a signed link, which is computed locally from the bucket
// settings in backend/.env (no request reaches the bucket).

import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";

// The harness MUST be the first project import — see its header.
import { adminToken, api, db, registerUser, schema, startServer, stopServer } from "./harness.js";
import { and, eq } from "drizzle-orm";

before(startServer);
after(stopServer);

const quiz = (id, answer = 1) => ({
  id,
  kind: "quiz",
  question: `Question ${id}?`,
  options: [`${id} one`, `${id} two`, `${id} three`, `${id} four`],
  answer,
});

/** An approved A1 item with four quiz tasks, made through the Test Bank. */
async function approvedA1(admin, title) {
  const made = await api("POST", "/api/admin/test-items", { token: admin, body: { level: "A1", title } });
  assert.equal(made.status, 201, JSON.stringify(made.body));
  const id = made.body.item.id;
  const saved = await api("PATCH", `/api/admin/test-items/${id}`, {
    token: admin,
    body: { script: "A: Hi. B: Hello.", tasks: ["a", "b", "c", "d"].map((t) => quiz(`${id.slice(0, 8)}${t}`)) },
  });
  assert.equal(saved.status, 200, JSON.stringify(saved.body));
  await db()
    .update(schema.testItem)
    .set({ audioKey: `testbank/A1/${id}/test.mp3`, durationSeconds: 30 })
    .where(eq(schema.testItem.id, id));
  const approved = await api("POST", `/api/admin/test-items/${id}/status`, { token: admin, body: { status: "approved" } });
  assert.equal(approved.status, 200, JSON.stringify(approved.body));
  return id;
}

const planOf = async (attemptId) => {
  const [row] = await db().select().from(schema.testAttempt).where(eq(schema.testAttempt.id, attemptId));
  return row.plan;
};

const start = (token, level = "A1") => api("POST", "/api/testing/attempts", { token, body: { level } });

describe("taking a listening test", () => {
  before(async () => {
    const admin = await adminToken();
    // At least four, so a second A1 test can still be built from unseen items.
    for (let i = 0; i < 4; i++) await approvedA1(admin, `Test item ${i}`);
    // C1 stays empty, to see a level that cannot be taken.
    await db()
      .update(schema.testItem)
      .set({ status: "retired" })
      .where(and(eq(schema.testItem.level, "C1"), eq(schema.testItem.status, "approved")));
  });

  it("is closed to guests", async () => {
    assert.equal((await api("GET", "/api/testing/levels")).status, 401);
    assert.equal((await api("POST", "/api/testing/attempts", { body: { level: "A1" } })).status, 401);
  });

  it("says which levels can be taken", async () => {
    const { token } = await registerUser({ prefix: "tst" });
    const res = await api("GET", "/api/testing/levels", { token });
    assert.equal(res.status, 200);
    const byId = Object.fromEntries(res.body.levels.map((l) => [l.id, l]));
    assert.equal(byId.A1.enoughItems, true);
    assert.equal(byId.C1.enoughItems, false);
    assert.equal(byId.A1.attempts, 0);
    assert.equal(res.body.openAttempt, null);

    const refused = await start(token, "C1");
    assert.equal(refused.status, 409);
    assert.equal(refused.body.code, "not_enough_items");
    assert.equal((await start(token, "D1")).status, 400);
  });

  it("starts a test without answers in it, and only one at a time", async () => {
    const { token } = await registerUser({ prefix: "tst" });
    const res = await start(token);
    assert.equal(res.status, 201, JSON.stringify(res.body));
    const attempt = res.body.attempt;
    assert.equal(attempt.status, "in_progress");
    assert.ok(attempt.sections.length >= 1 && attempt.sections.length <= 2, "A1 has 1–2 recordings");
    const text = JSON.stringify(attempt);
    for (const secret of ['"correct"', '"script"', '"itemId"', '"audioKey"', "testbank/"]) {
      assert.equal(text.includes(secret), false, `${secret} must not reach the student`);
    }

    const again = await start(token, "A2");
    assert.equal(again.status, 409);
    assert.equal(again.body.code, "in_progress");
    assert.equal(again.body.attemptId, attempt.id);

    const levels = await api("GET", "/api/testing/levels", { token });
    assert.equal(levels.body.openAttempt.id, attempt.id);
  });

  it("counts plays and stops at the level's limit", async () => {
    const { token } = await registerUser({ prefix: "tst" });
    const { attempt } = (await start(token)).body;
    const play = () => api("POST", `/api/testing/attempts/${attempt.id}/play`, { token, body: { clip: "s0" } });

    for (const left of [2, 1, 0]) {
      const res = await play();
      assert.equal(res.status, 200, JSON.stringify(res.body));
      assert.equal(res.body.playsLeft, left);
      assert.match(res.body.url, /^https?:\/\//);
    }
    const fourth = await play();
    assert.equal(fourth.status, 409);
    assert.equal(fourth.body.code, "no_plays_left");

    const bad = await api("POST", `/api/testing/attempts/${attempt.id}/play`, { token, body: { clip: "s9" } });
    assert.equal(bad.status, 400);
  });

  it("saves answers, marks on submit, then shows everything", async () => {
    const { token } = await registerUser({ prefix: "tst" });
    const { attempt } = (await start(token)).body;
    const plan = await planOf(attempt.id);
    const tasks = plan.sections.flatMap((s) => s.tasks);
    const [first, ...rest] = tasks;

    const wrong = await api("PUT", `/api/testing/attempts/${attempt.id}/answers`, {
      token,
      body: { answers: { [first.key]: 9 } },
    });
    assert.equal(wrong.status, 400);

    const saved = await api("PUT", `/api/testing/attempts/${attempt.id}/answers`, {
      token,
      body: { answers: { [first.key]: first.answer } },
    });
    assert.equal(saved.status, 200);
    assert.deepEqual(saved.body.answers, { [first.key]: first.answer });

    // The rest arrive with the submit; the first one is answered wrong there.
    const answers = Object.fromEntries(rest.map((t) => [t.key, t.answer]));
    const submitted = await api("POST", `/api/testing/attempts/${attempt.id}/submit`, { token, body: { answers } });
    assert.equal(submitted.status, 200, JSON.stringify(submitted.body));
    const result = submitted.body.attempt.result;
    assert.equal(result.score, tasks.length);
    assert.equal(result.maxScore, tasks.length);
    assert.equal(result.passed, true);
    // Other test files add A1 items too, so any script will do; what matters is that it is shown now.
    assert.ok(submitted.body.attempt.sections.every((sec) => typeof sec.script === "string" && sec.script.length > 0));
    assert.ok(submitted.body.attempt.sections[0].tasks.every((t) => "correct" in t));

    const twice = await api("POST", `/api/testing/attempts/${attempt.id}/submit`, { token });
    assert.equal(twice.status, 200);
    assert.deepEqual(twice.body.attempt.result, result);

    const closed = await api("PUT", `/api/testing/attempts/${attempt.id}/answers`, { token, body: { answers: {} } });
    assert.equal(closed.status, 409);
    assert.equal(closed.body.code, "closed");
  });

  it("never gives a student the same item twice, and waits a day between tries", async () => {
    const { token } = await registerUser({ prefix: "tst" });
    const first = (await start(token)).body.attempt;
    await api("POST", `/api/testing/attempts/${first.id}/submit`, { token });
    const firstItems = (await planOf(first.id)).sections.map((s) => s.itemId);

    const tooSoon = await start(token);
    assert.equal(tooSoon.status, 409);
    assert.equal(tooSoon.body.code, "cooldown");
    assert.ok(tooSoon.body.availableAt);

    await db()
      .update(schema.testAttempt)
      .set({ submittedAt: new Date(Date.now() - 2 * 24 * 3600 * 1000) })
      .where(eq(schema.testAttempt.id, first.id));

    const second = await start(token);
    assert.equal(second.status, 201, JSON.stringify(second.body));
    const secondItems = (await planOf(second.body.attempt.id)).sections.map((s) => s.itemId);
    assert.equal(secondItems.some((id) => firstItems.includes(id)), false);

    const seen = await db().select().from(schema.testItemSeen).where(eq(schema.testItemSeen.attemptId, first.id));
    assert.deepEqual(seen.map((s) => s.itemId).sort(), [...firstItems].sort());
  });

  it("closes a test whose time has run out", async () => {
    const { token } = await registerUser({ prefix: "tst" });
    const { attempt } = (await start(token)).body;
    await db()
      .update(schema.testAttempt)
      .set({ deadlineAt: new Date(Date.now() - 60 * 1000) })
      .where(eq(schema.testAttempt.id, attempt.id));

    const res = await api("GET", `/api/testing/attempts/${attempt.id}`, { token });
    assert.equal(res.status, 200);
    assert.equal(res.body.attempt.status, "submitted");
    assert.equal(res.body.attempt.result.timedOut, true);
    assert.equal(res.body.attempt.result.score, 0);

    const play = await api("POST", `/api/testing/attempts/${attempt.id}/play`, { token, body: { clip: "s0" } });
    assert.equal(play.status, 409);
    assert.equal(play.body.code, "closed");
  });

  it("shows a test only to its student", async () => {
    const owner = await registerUser({ prefix: "tst" });
    const other = await registerUser({ prefix: "tst" });
    const { attempt } = (await start(owner.token)).body;
    assert.equal((await api("GET", `/api/testing/attempts/${attempt.id}`, { token: other.token })).status, 404);
    assert.equal(
      (await api("POST", `/api/testing/attempts/${attempt.id}/submit`, { token: other.token })).status,
      404,
    );
  });
});
