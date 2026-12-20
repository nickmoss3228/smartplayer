// test/api/contract-vocab.test.js — real vocabulary responses, parsed against
// the API contract in src/api/vocab.ts. See api-contract.test.js for why.

import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";

// The harness MUST be the first project import — see its header.
import { adminToken, api, db, fundWallet, registerUser, schema, startServer, stopServer } from "./harness.js";
import { and, eq, sql } from "drizzle-orm";
import { newId } from "../../src/db/ids.js";
import { LEGACY_VOCAB_KEYS } from "../../src/config/vocabKeys.js";
import {
  GapFillResponse,
  LearnedWordsResponse,
  VocabBookmarksResponse,
  VocabCompleteResponse,
  VocabLookupResponse,
  VocabReviewResult,
  VocabReviewSession,
  VocabStagesResponse,
} from "../../src/api/vocab.js";

/** Parse a body against a schema; on a mismatch, fail with zod's own report. */
function matches(schema, body) {
  const result = schema.safeParse(body);
  assert.ok(result.success, result.success ? "" : JSON.stringify(result.error.issues, null, 2));
  return result.data;
}

const WORDS = [...LEGACY_VOCAB_KEYS].slice(0, 3);
const storyId = `test-cv-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6)}`;
const word = (audioKey, ru) => ({ audioKey, word: ru, definition: "", audioUrl: `https://example.test/${audioKey}.mp3` });
const VOCAB = [word("flat", "квартира"), word("local shop", "местный магазин"), word("convenient", "удобный"), word("near", "около")];
const PHRASES = [
  { n: 1, start: 0.1, text: "Here I am. I am Leo." },
  { n: 2, start: 6.4, text: "I live in a small flat with my cat, Ginger." },
  { n: 3, start: 16.9, text: "A local shop. I work at a local shop." },
  { n: 4, start: 29.5, text: "Because the shop is near my house, it is convenient for me." },
];

before(async () => {
  await startServer();
  const admin = await adminToken();
  const create = await api("POST", "/api/admin/stories", {
    token: admin,
    body: { difficulty: "easy", storyId, storyName: "Contract vocab test", totalParts: 1 },
  });
  assert.equal(create.status, 201, JSON.stringify(create.body));
  const vocab = await api("PUT", `/api/admin/stories/${create.body.story._id}/parts/1/vocabulary`, {
    token: admin,
    body: { vocabulary: VOCAB },
  });
  assert.equal(vocab.status, 200, JSON.stringify(vocab.body));
  await db().insert(schema.partPhrases).values({ difficulty: "easy", storyId, partNumber: 1, phrases: PHRASES });
  // Publishing needs audio and time markers on every part (see sitemap.test.js).
  const audio = await api("PATCH", `/api/admin/stories/${create.body.story._id}/parts/1/markers`, {
    token: admin,
    body: {
      timeMarkers: [
        { time: 0, label: "start", color: "#ff0000" },
        { time: 5, label: "end", color: "#00ff00" },
      ],
      audioUrl: "https://example.test/1.mp3",
    },
  });
  assert.equal(audio.status, 200, JSON.stringify(audio.body));
  const publish = await api("PATCH", `/api/admin/stories/${create.body.story._id}/publish`, {
    token: admin,
    body: { published: true },
  });
  assert.equal(publish.status, 200, JSON.stringify(publish.body));
});
after(stopServer);

/** A user who learned WORDS through the real endpoint. */
async function learner() {
  const u = await registerUser();
  const res = await api("POST", "/api/progress/vocab-complete", { token: u.token, body: { words: WORDS } });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  await fundWallet(u.id, {});
  return u;
}

async function makeDue(userId) {
  const t = schema.userLearnedWord;
  for (const w of WORDS) {
    await db()
      .update(t)
      .set({ nextReviewAt: sql`now() - interval '1 minute'` })
      .where(and(eq(t.userId, userId), eq(t.word, w)));
  }
}

describe("contract: vocabulary", () => {
  it("POST /api/progress/vocab-complete and GET /vocab-learned", async () => {
    const u = await registerUser();
    const empty = await api("GET", "/api/progress/vocab-learned", { token: u.token });
    assert.equal(empty.status, 200);
    assert.deepEqual(matches(LearnedWordsResponse, empty.body).learnedWords, []);

    const res = await api("POST", "/api/progress/vocab-complete", { token: u.token, body: { words: WORDS } });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const body = matches(VocabCompleteResponse, res.body);
    assert.deepEqual([...body.learnedWords].sort(), [...WORDS].sort());

    // Resent: nothing new, no bonus, the balance still comes back.
    const again = await api("POST", "/api/progress/vocab-complete", { token: u.token, body: { words: WORDS } });
    const second = matches(VocabCompleteResponse, again.body);
    assert.equal(second.bonus, null);

    const learned = await api("GET", "/api/progress/vocab-learned", { token: u.token });
    assert.equal(matches(LearnedWordsResponse, learned.body).learnedWords.length, WORDS.length);
  });

  it("POST /api/progress/vocab-complete with only unknown words", async () => {
    const u = await registerUser();
    const res = await api("POST", "/api/progress/vocab-complete", { token: u.token, body: { words: ["zzz-not-a-word"] } });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const body = matches(VocabCompleteResponse, res.body);
    assert.deepEqual(body.learnedWords, []);
    assert.equal(body.bonus, null);
  });

  it("GET and PUT /api/progress/vocab-bookmarks", async () => {
    const u = await registerUser();
    const empty = await api("GET", "/api/progress/vocab-bookmarks", { token: u.token });
    assert.equal(empty.status, 200);
    assert.deepEqual(matches(VocabBookmarksResponse, empty.body).bookmarks, []);

    const put = await api("PUT", "/api/progress/vocab-bookmarks", { token: u.token, body: { key: WORDS[0], bookmarked: true } });
    assert.equal(put.status, 200, JSON.stringify(put.body));
    assert.deepEqual(matches(VocabBookmarksResponse, put.body).bookmarks, [WORDS[0]]);

    const off = await api("PUT", "/api/progress/vocab-bookmarks", { token: u.token, body: { key: WORDS[0], bookmarked: false } });
    assert.deepEqual(matches(VocabBookmarksResponse, off.body).bookmarks, []);
  });

  it("POST /api/progress/vocab-lookup: a guest gets the places of a published story's word", async () => {
    const res = await api("POST", "/api/progress/vocab-lookup", { body: { keys: ["flat", "local shop"] } });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const body = matches(VocabLookupResponse, res.body);
    assert.ok(body.places.some((p) => p.storyId === storyId && p.key === "flat"));

    const none = await api("POST", "/api/progress/vocab-lookup", { body: { keys: [] } });
    assert.deepEqual(matches(VocabLookupResponse, none.body).places, []);
  });

  it("GET /api/progress/vocab-stages and vocab-review", async () => {
    const fresh = await registerUser();
    const none = await api("GET", "/api/progress/vocab-stages", { token: fresh.token });
    assert.deepEqual(matches(VocabStagesResponse, none.body).words, []);
    const noneReview = await api("GET", "/api/progress/vocab-review", { token: fresh.token });
    const emptySession = matches(VocabReviewSession, noneReview.body);
    assert.equal(emptySession.nextDueAt, null);

    const u = await learner();
    const stages = await api("GET", "/api/progress/vocab-stages", { token: u.token });
    assert.equal(stages.status, 200);
    assert.equal(matches(VocabStagesResponse, stages.body).words.length, WORDS.length);

    const waiting = await api("GET", "/api/progress/vocab-review", { token: u.token });
    const session = matches(VocabReviewSession, waiting.body);
    assert.equal(session.due, 0);
    assert.ok(session.nextDueAt);

    await makeDue(u.id);
    const due = await api("GET", "/api/progress/vocab-review", { token: u.token });
    assert.equal(matches(VocabReviewSession, due.body).words.length, WORDS.length);
  });

  it("POST /api/progress/vocab-review pays in the contract's shape", async () => {
    const u = await learner();
    await makeDue(u.id);
    const res = await api("POST", "/api/progress/vocab-review", {
      token: u.token,
      body: { results: WORDS.map((w) => ({ word: w, correct: true })) },
    });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const body = matches(VocabReviewResult, res.body);
    assert.equal(body.reviewed, WORDS.length);
    assert.ok(body.milk > 0);
    assert.ok(body.wallet);

    // Nothing due now: nothing paid, the balance still comes back.
    const again = await api("POST", "/api/progress/vocab-review", {
      token: u.token,
      body: { results: [{ word: WORDS[0], correct: true }] },
    });
    const second = matches(VocabReviewResult, again.body);
    assert.equal(second.reviewed, 0);
    assert.ok(second.wallet);
  });

  it("GET /api/progress/gap-fill/... answers items in the contract's shape", async () => {
    const u = await registerUser();
    await db()
      .insert(schema.storyProgress)
      .values({ id: newId(), userId: u.id, difficulty: "easy", storyId, completedParts: [1], currentPart: 1 });
    const res = await api("GET", `/api/progress/gap-fill/easy/${storyId}/1`, { token: u.token });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const body = matches(GapFillResponse, res.body);
    assert.ok(body.items.length > 0);
    assert.ok(body.items.some((i) => i.end === null), "the last phrase runs to the end of the track");

    const t = schema.partPhrases;
    await db().delete(t).where(and(eq(t.difficulty, "easy"), eq(t.storyId, storyId)));
    const empty = await api("GET", `/api/progress/gap-fill/easy/${storyId}/1`, { token: u.token });
    assert.deepEqual(matches(GapFillResponse, empty.body).items, []);
  });
});
