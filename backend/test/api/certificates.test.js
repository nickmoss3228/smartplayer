// test/api/certificates.test.js — a passed listening test issues a certificate
// that anyone with its code can check; a better pass keeps the code; the holder
// sets the printed name; an admin can revoke it.

import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";

// The harness MUST be the first project import — see its header.
import { adminToken, api, db, registerUser, schema, startServer, stopServer } from "./harness.js";
import { eq } from "drizzle-orm";

before(startServer);
after(stopServer);

const quiz = (id) => ({
  id,
  kind: "quiz",
  question: `Question ${id}?`,
  options: [`${id} one`, `${id} two`, `${id} three`, `${id} four`],
  answer: 2,
});

async function approvedA1(admin, title) {
  const made = await api("POST", "/api/admin/test-items", { token: admin, body: { level: "A1", title } });
  const id = made.body.item.id;
  await api("PATCH", `/api/admin/test-items/${id}`, {
    token: admin,
    body: { script: "A: Hi. B: Hello.", tasks: ["a", "b", "c", "d"].map((t) => quiz(`${id.slice(0, 8)}${t}`)) },
  });
  await db().update(schema.testItem).set({ audioKey: `testbank/A1/${id}/t.mp3`, durationSeconds: 30 }).where(eq(schema.testItem.id, id));
  const ok = await api("POST", `/api/admin/test-items/${id}/status`, { token: admin, body: { status: "approved" } });
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
}

/** Takes an A1 test, answering right all but `wrong` tasks; returns the submit response. */
async function takeA1(token, wrong = 0) {
  const started = await api("POST", "/api/testing/attempts", { token, body: { level: "A1" } });
  assert.equal(started.status, 201, JSON.stringify(started.body));
  const id = started.body.attempt.id;
  const [row] = await db().select().from(schema.testAttempt).where(eq(schema.testAttempt.id, id));
  const tasks = row.plan.sections.flatMap((s) => s.tasks);
  const answers = Object.fromEntries(tasks.map((t, i) => [t.key, i < wrong ? (t.answer + 1) % 4 : t.answer]));
  const res = await api("POST", `/api/testing/attempts/${id}/submit`, { token, body: { answers } });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  // Let the next try start without waiting a day.
  await db()
    .update(schema.testAttempt)
    .set({ submittedAt: new Date(Date.now() - 2 * 24 * 3600 * 1000) })
    .where(eq(schema.testAttempt.id, id));
  return { ...res.body, taskCount: tasks.length };
}

describe("certificates", () => {
  before(async () => {
    const admin = await adminToken();
    for (let i = 0; i < 6; i++) await approvedA1(admin, `Cert item ${i}`);
  });

  it("are issued for a pass and can be checked by anyone with the code", async () => {
    const { token } = await registerUser({ prefix: "crt" });
    const { attempt, certificate } = await takeA1(token);
    assert.equal(attempt.result.passed, true);
    assert.match(certificate.code, /^MLK-[A-Z0-9]{4}-[A-Z0-9]{4}$/);
    assert.equal(certificate.level, "A1");
    assert.equal(certificate.percent, 100);
    assert.equal(certificate.holderName, null);
    assert.equal(certificate.mine, true);

    const pub = await api("GET", `/api/certificates/${certificate.code.toLowerCase()}`);
    assert.equal(pub.status, 200);
    assert.equal(pub.body.certificate.valid, true);
    assert.equal(pub.body.certificate.mine, false);
    assert.equal(JSON.stringify(pub.body).includes("userId"), false);

    const mineToo = await api("GET", `/api/certificates/${certificate.code}`, { token });
    assert.equal(mineToo.body.certificate.mine, true);

    const levels = await api("GET", "/api/testing/levels", { token });
    assert.equal(levels.body.levels.find((l) => l.id === "A1").certificate.code, certificate.code);
    const mine = await api("GET", "/api/certificates/mine", { token });
    assert.deepEqual(mine.body.certificates.map((c) => c.code), [certificate.code]);

    assert.equal((await api("GET", "/api/certificates/MLK-2222-2222")).status, 404);
    assert.equal((await api("GET", "/api/certificates/nonsense")).status, 404);
  });

  it("are not issued for a fail", async () => {
    const { token } = await registerUser({ prefix: "crt" });
    const { attempt, certificate, taskCount } = await takeA1(token, 99);
    assert.ok(taskCount > 0);
    assert.equal(attempt.result.passed, false);
    assert.equal(certificate, null);
    const mine = await api("GET", "/api/certificates/mine", { token });
    assert.deepEqual(mine.body.certificates, []);
  });

  it("keep their code when a better pass replaces the result, and ignore a worse one", async () => {
    const { token } = await registerUser({ prefix: "crt" });
    const first = await takeA1(token, 1);
    assert.equal(first.attempt.result.passed, true, "one wrong of 4 or 8 still passes A1 (70%)");
    assert.ok(first.certificate.percent < 100);

    const better = await takeA1(token);
    assert.equal(better.certificate.code, first.certificate.code);
    assert.equal(better.certificate.percent, 100);

    const worse = await takeA1(token, 1);
    assert.equal(worse.attempt.result.passed, true);
    assert.equal(worse.certificate.code, first.certificate.code);
    assert.equal(worse.certificate.percent, 100, "the best pass stays on the certificate");
  });

  it("print the name the holder sets, and only the holder can set it", async () => {
    const owner = await registerUser({ prefix: "crt" });
    const other = await registerUser({ prefix: "crt" });
    const { certificate } = await takeA1(owner.token);
    const url = `/api/certificates/${certificate.code}/name`;

    assert.equal((await api("PUT", url, { body: { name: "Ann" } })).status, 401);
    assert.equal((await api("PUT", url, { token: other.token, body: { name: "Thief" } })).status, 404);
    assert.equal((await api("PUT", url, { token: owner.token, body: { name: "  " } })).status, 400);

    const set = await api("PUT", url, { token: owner.token, body: { name: "  Анна   Петрова " } });
    assert.equal(set.status, 200);
    assert.equal(set.body.certificate.holderName, "Анна Петрова");
    const pub = await api("GET", `/api/certificates/${certificate.code}`);
    assert.equal(pub.body.certificate.holderName, "Анна Петрова");
  });

  it("can be revoked by an admin, with a reason", async () => {
    const admin = await adminToken();
    const { token } = await registerUser({ prefix: "crt" });
    const { certificate } = await takeA1(token);
    const url = `/api/admin/certificates/${certificate.code}/revoke`;

    assert.equal((await api("POST", url, { token, body: { reason: "x" } })).status, 401);
    assert.equal((await api("POST", url, { token: admin, body: {} })).status, 400);
    const revoked = await api("POST", url, { token: admin, body: { reason: "Shared answers" } });
    assert.equal(revoked.status, 200, JSON.stringify(revoked.body));
    assert.equal(revoked.body.certificate.valid, false);
    assert.equal((await api("POST", url, { token: admin, body: { reason: "again" } })).status, 409);

    const pub = await api("GET", `/api/certificates/${certificate.code}`);
    assert.equal(pub.body.certificate.valid, false);
    assert.ok(pub.body.certificate.revokedAt);
  });
});
