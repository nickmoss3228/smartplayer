// test/api/test-items.test.js — the admin Test Bank (/api/admin/test-items):
// drafts are saved half-written, approval waits for a complete item, an
// approved item is frozen until it goes back to draft, and only a never-
// approved draft can be deleted. Audio upload is tested up to its refusals;
// the tests give an item audio by writing the row, since the bucket is not
// reachable from here.

import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";

// The harness MUST be the first project import — see its header.
import { adminToken, api, db, schema, startServer, stopServer } from "./harness.js";
import { eq } from "drizzle-orm";

before(startServer);
after(stopServer);

const BASE = "/api/admin/test-items";

const quiz = (id) => ({
  id,
  kind: "quiz",
  question: "Where are they?",
  options: ["At home", "At work", "In a shop", "On a bus"],
  answer: 2,
});

const complete = {
  title: "Buying bread",
  script: "A: Hello. B: Hi.",
  tasks: ["a", "b", "c", "d"].map(quiz),
};

async function newItem(admin, body = { level: "A1" }) {
  const res = await api("POST", BASE, { token: admin, body });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  return res.body.item;
}

const giveAudio = (id) =>
  db()
    .update(schema.testItem)
    .set({ audioKey: `testbank/A1/${id}/test.mp3`, durationSeconds: 40 })
    .where(eq(schema.testItem.id, id));

const setStatus = (admin, id, status) => api("POST", `${BASE}/${id}/status`, { token: admin, body: { status } });

describe("admin Test Bank", () => {
  it("is closed without an admin token", async () => {
    assert.equal((await api("GET", BASE)).status, 401);
    assert.equal((await api("POST", BASE, { body: { level: "A1" } })).status, 401);
  });

  it("creates a draft, lists it with its counts, and reports what it lacks", async () => {
    const admin = await adminToken();
    const item = await newItem(admin, { level: "B1", title: "Flat" });
    assert.equal(item.status, "draft");
    assert.equal(item.source, "manual");
    assert.deepEqual(
      item.problems.filter((p) => p.task === null).map((p) => p.code),
      ["noAudio", "noScript", "tooFewTasks"],
    );

    const listed = await api("GET", `${BASE}?level=B1&status=draft`, { token: admin });
    assert.equal(listed.status, 200);
    assert.ok(listed.body.items.some((i) => i.id === item.id && i.problemCount === 3));
    assert.ok(listed.body.items.every((i) => i.level === "B1" && i.status === "draft"));
    assert.ok(listed.body.counts.some((c) => c.level === "B1" && c.status === "draft" && c.count >= 1));
  });

  it("refuses a malformed create or save", async () => {
    const admin = await adminToken();
    assert.equal((await api("POST", BASE, { token: admin, body: {} })).status, 400, "no level");
    assert.equal((await api("POST", BASE, { token: admin, body: { level: "D1" } })).status, 400);
    const item = await newItem(admin);
    const bad = await api("PATCH", `${BASE}/${item.id}`, {
      token: admin,
      body: { tasks: [{ ...quiz("a"), answer: 7 }] },
    });
    assert.equal(bad.status, 400);
    assert.equal((await api("PATCH", `${BASE}/not-an-id`, { token: admin, body: {} })).status, 400);
    const missing = "00000000-0000-4000-8000-000000000000";
    assert.equal((await api("GET", `${BASE}/${missing}`, { token: admin })).status, 404);
  });

  it("saves half-written tasks, and approves only once nothing is missing", async () => {
    const admin = await adminToken();
    const item = await newItem(admin);

    const half = await api("PATCH", `${BASE}/${item.id}`, {
      token: admin,
      body: { tasks: [{ ...quiz("a"), question: "" }] },
    });
    assert.equal(half.status, 200, JSON.stringify(half.body));
    assert.ok(half.body.item.problems.some((p) => p.task === 0 && p.code === "questionEmpty"));

    const early = await setStatus(admin, item.id, "approved");
    assert.equal(early.status, 422);
    assert.ok(early.body.problems.some((p) => p.code === "noAudio"));

    const saved = await api("PATCH", `${BASE}/${item.id}`, { token: admin, body: complete });
    assert.equal(saved.status, 200);
    await giveAudio(item.id);

    const approved = await setStatus(admin, item.id, "approved");
    assert.equal(approved.status, 200, JSON.stringify(approved.body));
    assert.equal(approved.body.item.status, "approved");
    assert.equal(approved.body.item.approvedBy, "tester");
    assert.deepEqual(approved.body.item.problems, []);
  });

  it("freezes an approved item until it goes back to draft, and never deletes it", async () => {
    const admin = await adminToken();
    const item = await newItem(admin);
    await api("PATCH", `${BASE}/${item.id}`, { token: admin, body: complete });
    await giveAudio(item.id);
    assert.equal((await setStatus(admin, item.id, "approved")).status, 200);

    const edit = await api("PATCH", `${BASE}/${item.id}`, { token: admin, body: { title: "New" } });
    assert.equal(edit.status, 409);
    assert.equal((await api("POST", `${BASE}/${item.id}/audio`, { token: admin })).status, 409);
    assert.equal((await api("DELETE", `${BASE}/${item.id}`, { token: admin })).status, 409);

    assert.equal((await setStatus(admin, item.id, "draft")).status, 200);
    assert.equal((await api("PATCH", `${BASE}/${item.id}`, { token: admin, body: { title: "New" } })).status, 200);
    assert.equal((await api("DELETE", `${BASE}/${item.id}`, { token: admin })).status, 409, "it was approved once");

    assert.equal((await setStatus(admin, item.id, "retired")).status, 200);
    assert.equal((await setStatus(admin, item.id, "approved")).status, 409, "retired goes back through draft");
  });

  it("deletes a draft that was never approved", async () => {
    const admin = await adminToken();
    const item = await newItem(admin);
    const res = await api("DELETE", `${BASE}/${item.id}`, { token: admin });
    assert.equal(res.status, 204);
    assert.equal((await api("GET", `${BASE}/${item.id}`, { token: admin })).status, 404);
  });

  it("refuses an audio upload without a file", async () => {
    const admin = await adminToken();
    const item = await newItem(admin);
    const res = await api("POST", `${BASE}/${item.id}/audio`, { token: admin });
    assert.equal(res.status, 400);
  });
});
