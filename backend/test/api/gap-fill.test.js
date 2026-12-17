// Gap-fill of a passed part: GET /api/progress/gap-fill/:difficulty/:storyId/:partNumber.
import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";

// The harness MUST be the first project import — see its header.
import { adminToken, api, db, registerUser, schema, startServer, stopServer } from "./harness.js";
import { and, eq } from "drizzle-orm";
import { newId } from "../../src/db/ids.js";

const storyId = `test-gf-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6)}`;
const PART = { difficulty: "easy", storyId, partNumber: 1 };
const path = (p = PART) => `/api/progress/gap-fill/${p.difficulty}/${p.storyId}/${p.partNumber}`;

const word = (audioKey, ru) => ({ audioKey, word: ru, definition: "", audioUrl: `https://example.test/${audioKey}.mp3` });
const VOCAB = [word("flat", "квартира"), word("local shop", "местный магазин"), word("convenient", "удобный"), word("near", "около")];

/** As scripts/alignPhrases.py splits a part: the script's text per marker. */
const PHRASES = [
  { n: 1, start: 0.1, text: "Here I am. I am Leo." },
  { n: 2, start: 6.4, text: "I live in a smaaaall flat with my cat, Ginger." },
  { n: 3, start: 16.9, text: "A local shop. I work at a local shop." },
  { n: 4, start: 29.5, text: "Because the shop is near my house, it is convenient for me." },
];

before(async () => {
  await startServer();
  const admin = await adminToken();
  const create = await api("POST", "/api/admin/stories", {
    token: admin,
    body: { difficulty: "easy", storyId, storyName: "Gap-fill test", totalParts: 1 },
  });
  assert.equal(create.status, 201, JSON.stringify(create.body));
  const vocab = await api("PUT", `/api/admin/stories/${create.body.story._id}/parts/1/vocabulary`, {
    token: admin,
    body: { vocabulary: VOCAB },
  });
  assert.equal(vocab.status, 200, JSON.stringify(vocab.body));
  await db().insert(schema.partPhrases).values({ ...PART, phrases: PHRASES });
});
after(stopServer);

/** The part's quiz passed (what /progress/complete records). */
async function passPart(u) {
  await db()
    .insert(schema.storyProgress)
    .values({ id: newId(), userId: u.id, difficulty: PART.difficulty, storyId, completedParts: [1], currentPart: 1 });
}

describe("gap-fill", () => {
  it("needs an account", async () => {
    assert.equal((await api("GET", path())).status, 401);
  });

  it("rejects a bad part", async () => {
    const u = await registerUser();
    assert.equal((await api("GET", path({ ...PART, difficulty: "extreme" }), { token: u.token })).status, 400);
    assert.equal((await api("GET", path({ ...PART, partNumber: 0 }), { token: u.token })).status, 400);
  });

  it("shows no text before the part's quiz is passed", async () => {
    const u = await registerUser();
    const res = await api("GET", path(), { token: u.token });
    assert.equal(res.status, 403);
    assert.equal(res.body.items, undefined);
  });

  it("after a pass: each phrase with one of the part's words taken out, four options each", async () => {
    const u = await registerUser();
    await passPart(u);
    const res = await api("GET", path(), { token: u.token });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.deepEqual(
      res.body.items.map((i) => [i.n, i.answer]),
      [
        [2, "flat"],
        [3, "local shop"],
        [4, "convenient"],
      ],
    );
    const [flat] = res.body.items;
    assert.equal(flat.before, "I live in a small ");
    assert.equal(flat.after, " with my cat, Ginger.");
    assert.equal(flat.start, 6.4);
    assert.equal(flat.end, 16.9);
    assert.equal(flat.meaning, "квартира");
    for (const item of res.body.items) {
      assert.equal(item.options.length, 4);
      assert.ok(item.options.includes(item.answer.toLowerCase()));
    }
    const again = await api("GET", path(), { token: u.token });
    assert.deepEqual(again.body, res.body, "the same part asks the same way");
  });

  it("a passed part with no aligned phrases has no items", async () => {
    const u = await registerUser();
    await passPart(u);
    const t = schema.partPhrases;
    await db().delete(t).where(and(eq(t.difficulty, PART.difficulty), eq(t.storyId, storyId)));
    const res = await api("GET", path(), { token: u.token });
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.items, []);
  });
});
