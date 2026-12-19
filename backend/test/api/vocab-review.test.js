// Spaced repetition of the копилка: GET/POST /api/progress/vocab-review.
import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";

// The harness MUST be the first project import — see its header.
import { api, db, fundWallet, registerUser, schema, startServer, stopServer, userRow } from "./harness.js";
import { LEGACY_VOCAB_KEYS } from "../../src/config/vocabKeys.js";
import { CREAM_REWARDS, VOCAB_MASTERED_PER_CREAM, VOCAB_REVIEW_MILK } from "../../src/config/currency.js";
import { and, eq, sql } from "drizzle-orm";

before(startServer);
after(stopServer);

const WORDS = [...LEGACY_VOCAB_KEYS].slice(0, 3);

/** A user who learned WORDS, with an empty wallet afterwards. */
async function learner() {
  const u = await registerUser();
  const res = await api("POST", "/api/progress/vocab-complete", { token: u.token, body: { words: WORDS } });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  await fundWallet(u.id, {});
  return u;
}

/** Make the user's words due now (time travel, as the review waits days). */
async function makeDue(userId, words = WORDS) {
  const t = schema.userLearnedWord;
  for (const word of words) {
    await db()
      .update(t)
      .set({ nextReviewAt: sql`now() - interval '1 minute'` })
      .where(and(eq(t.userId, userId), eq(t.word, word)));
  }
}

async function stages(userId) {
  const t = schema.userLearnedWord;
  const rows = await db().select({ word: t.word, stage: t.reviewStage }).from(t).where(eq(t.userId, userId));
  return Object.fromEntries(rows.map((r) => [r.word, r.stage]));
}

describe("GET /api/progress/vocab-stages", () => {
  it("lists every learned word with its stage, and flags due ones", async () => {
    const u = await learner();
    const res = await api("GET", "/api/progress/vocab-stages", { token: u.token });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.deepEqual(res.body.words.map((w) => w.word).sort(), [...WORDS].sort());
    for (const w of res.body.words) {
      assert.equal(w.stage, 0);
      assert.equal(w.due, false);
      assert.ok(!Number.isNaN(Date.parse(w.learnedAt)), "learnedAt is an ISO date");
      assert.ok(w.nextReviewAt, "the next review is scheduled");
    }

    await makeDue(u.id);
    const due = await api("GET", "/api/progress/vocab-stages", { token: u.token });
    assert.equal(due.body.words.length, WORDS.length);
    assert.ok(due.body.words.every((w) => w.due === true));
  });

  it("is empty for a user with no words and needs a login", async () => {
    const u = await registerUser();
    const res = await api("GET", "/api/progress/vocab-stages", { token: u.token });
    assert.equal(res.status, 200);
    assert.deepEqual(res.body, { words: [] });
    assert.equal((await api("GET", "/api/progress/vocab-stages")).status, 401);
  });
});

describe("vocabulary spaced repetition", () => {
  it("a word just learned is not due; it is due a day later", async () => {
    const u = await learner();
    const none = await api("GET", "/api/progress/vocab-review", { token: u.token });
    assert.equal(none.status, 200);
    assert.equal(none.body.due, 0);
    assert.deepEqual(none.body.words, []);
    assert.ok(none.body.nextDueAt, "the next review is scheduled");

    await makeDue(u.id);
    const due = await api("GET", "/api/progress/vocab-review", { token: u.token });
    assert.equal(due.body.due, WORDS.length);
    assert.deepEqual(due.body.words.map((w) => w.word).sort(), [...WORDS].sort());
  });

  it("pays for right answers on due words only, once, and resets a miss", async () => {
    const u = await learner();
    // Not due yet: worth nothing.
    const early = await api("POST", "/api/progress/vocab-review", {
      token: u.token,
      body: { results: WORDS.map((word) => ({ word, correct: true })) },
    });
    assert.equal(early.status, 200);
    assert.equal(early.body.reviewed, 0);
    assert.equal((await userRow(u.id)).bitAward, 0);

    await makeDue(u.id);
    const res = await api("POST", "/api/progress/vocab-review", {
      token: u.token,
      body: {
        results: [
          { word: WORDS[0], correct: true },
          { word: WORDS[1], correct: false },
          { word: WORDS[0], correct: false }, // a second answer for the same word is ignored
          { word: "definitely-not-learned", correct: true },
        ],
      },
    });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.reviewed, 2);
    assert.equal(res.body.milk, VOCAB_REVIEW_MILK[1]);
    assert.equal((await userRow(u.id)).bitAward, VOCAB_REVIEW_MILK[1]);

    const s = await stages(u.id);
    assert.equal(s[WORDS[0]], 1);
    assert.equal(s[WORDS[1]], 0);

    // The same answers again: nothing is due any more, nothing is paid.
    const again = await api("POST", "/api/progress/vocab-review", {
      token: u.token,
      body: { results: [{ word: WORDS[0], correct: true }] },
    });
    assert.equal(again.body.reviewed, 0);
    assert.equal((await userRow(u.id)).bitAward, VOCAB_REVIEW_MILK[1]);
  });

  it("the 7-day review masters the word and pays the most; every 10 mastered pay 3 cream", async () => {
    const u = await learner();
    let paid = 0;
    for (const stage of [1, 2, 3]) {
      await makeDue(u.id, [WORDS[0]]);
      const res = await api("POST", "/api/progress/vocab-review", {
        token: u.token,
        body: { results: [{ word: WORDS[0], correct: true }] },
      });
      assert.equal(res.body.reviewed, 1, `stage ${stage}`);
      paid += VOCAB_REVIEW_MILK[stage];
    }
    assert.equal((await stages(u.id))[WORDS[0]], 3);
    assert.equal((await userRow(u.id)).bitAward, paid);

    // A mastered word is never due again.
    await makeDue(u.id, [WORDS[0]]);
    const done = await api("POST", "/api/progress/vocab-review", {
      token: u.token,
      body: { results: [{ word: WORDS[0], correct: true }] },
    });
    assert.equal(done.body.reviewed, 0);

    // Cream: put the learner one word short of the next multiple, then
    // master one more.
    const t = schema.userLearnedWord;
    const fillers = Array.from({ length: VOCAB_MASTERED_PER_CREAM - 2 }, (_, i) => `filler-${i}`);
    await db().insert(t).values(fillers.map((word) => ({ userId: u.id, word, reviewStage: 3, nextReviewAt: null })));
    await db()
      .update(t)
      .set({ reviewStage: 2, nextReviewAt: sql`now() - interval '1 minute'` })
      .where(and(eq(t.userId, u.id), eq(t.word, WORDS[1])));
    const last = await api("POST", "/api/progress/vocab-review", {
      token: u.token,
      body: { results: [{ word: WORDS[1], correct: true }] },
    });
    assert.equal(last.body.mastered, 1);
    assert.equal(last.body.cream, CREAM_REWARDS.masteredWords);
    assert.equal((await userRow(u.id)).cream, CREAM_REWARDS.masteredWords);
  });

  it("refuses malformed bodies and needs a login", async () => {
    const u = await learner();
    for (const body of [{}, { results: [] }, { results: [{ word: 1, correct: true }] }, { results: [{ word: "a" }] }]) {
      const res = await api("POST", "/api/progress/vocab-review", { token: u.token, body });
      assert.equal(res.status, 400, JSON.stringify(body));
    }
    assert.equal((await api("GET", "/api/progress/vocab-review")).status, 401);
  });
});
