// test/api/experience.test.js — XP, milk and levels over HTTP: hearing
// sentences and words, recording, the quizzes, the whole story, a guest's
// carry-over, level gifts and the admin's numbers.

import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";

// The harness MUST be the first project import — see its header.
import "./harness.js";
import { DEFAULT_ECONOMY, levelThresholds } from "../../src/api/economyMath.js";
import { getQuizAnswerKey } from "../../src/config/quizData.js";
import { LEGACY_VOCAB_KEYS } from "../../src/config/vocabKeys.js";
import { stories as storiesRepo } from "../../src/db/index.js";
import { invalidateEconomy } from "../../src/helpers/economyStore.js";
import {
  adminToken,
  api,
  db,
  registerUser,
  schema,
  setUserColumns,
  startServer,
  stopServer,
  userRow,
} from "./harness.js";

// easy/leo is built in: part 1 is free, part 5 is not.
const FREE = { difficulty: "easy", storyId: "leo", partNumber: 1 };
const LOCKED = { difficulty: "easy", storyId: "leo", partNumber: 5 };
// Three sentences: 3 s (short), 7 s and, with a 20 s audio, 10 s (long).
const MARKERS = [{ time: 0 }, { time: 3 }, { time: 10 }];
const DURATION = 20;
const LEVELS = levelThresholds(DEFAULT_ECONOMY);

async function resetEconomy() {
  await db().delete(schema.economySettings);
  invalidateEconomy();
}

let markersBefore;
before(async () => {
  await startServer();
  await resetEconomy();
  markersBefore = (await storiesRepo.recallMarkers("easy", "leo"))[1];
  await storiesRepo.rememberMarkers("easy", "leo", 1, MARKERS);
});
after(async () => {
  if (markersBefore) await storiesRepo.rememberMarkers("easy", "leo", 1, markersBefore);
  else {
    const { and, eq } = await import("drizzle-orm");
    const t = schema.partMarkers;
    await db().delete(t).where(and(eq(t.difficulty, "easy"), eq(t.storyId, "leo"), eq(t.partNumber, 1)));
  }
  await resetEconomy();
  await stopServer();
});

const hear = (u, sentences, part = FREE, duration = DURATION) =>
  api("POST", "/api/progress/listening", { token: u.token, body: { ...part, duration, sentences } });
const once = (...indexes) => indexes.map((index) => ({ index, repeats: 1 }));
const said = (...indexes) => indexes.map((index) => ({ index, repeats: 1, recorded: true }));
const hearAll = (u) => hear(u, once(0, 1, 2));
const listeningOf = (u, { difficulty, storyId, partNumber } = FREE) =>
  api("GET", `/api/progress/listening/${difficulty}/${storyId}/${partNumber}`, { token: u.token });
const replay = (u, part = FREE) => api("POST", "/api/progress/listening/replay", { token: u.token, body: part });
const experienceOf = async (u) => (await api("GET", "/api/progress/experience", { token: u.token })).body;

function ok(res) {
  assert.equal(res.status, 200, JSON.stringify(res.body));
  return res.body;
}

/** The answers of a static quiz, with the first `wrong` of them spoiled. */
function answers({ difficulty, storyId, partNumber }, wrong = 0) {
  const key = getQuizAnswerKey(difficulty, storyId, partNumber);
  assert.ok(key?.length >= 4, "one wrong answer must still pass");
  return key.map((a, i) => (i < wrong ? (a + 1) % 4 : a));
}
const quiz = (u, part = FREE, wrong = 0) =>
  api("POST", "/api/progress/complete", { token: u.token, body: { ...part, answers: answers(part, wrong) } });

describe("SOS clips", () => {
  const sos = (u, index, part = FREE) => api("POST", "/api/progress/listening/sos", { token: u.token, body: { ...part, index } });

  it("pay XP once each in full, then a little, and milk when the part's are all heard", async () => {
    const u = await registerUser();
    const first = ok(await sos(u, 1));
    assert.equal(first.reward.xp, 10);
    assert.deepEqual(first.reward.milk, []);
    assert.deepEqual(first.sosHeard, [1]);
    assert.equal(first.sosPaid, false);

    const again = ok(await sos(u, 1));
    assert.ok(again.reward.xp >= 2 && again.reward.xp <= 4, `a repeat paid ${again.reward.xp}`);

    ok(await sos(u, 0));
    const last = ok(await sos(u, 2));
    assert.deepEqual(last.reward.milk, [{ reason: "sos", amount: 1 }]);
    assert.equal(last.reward.wallet.bitAward, 1);
    assert.equal(last.sosPaid, true);
    assert.deepEqual(ok(await sos(u, 2)).reward.milk, [], "the milk is paid once");

    // counted as listening, and a normal listen leaves what was heard alone
    ok(await hearAll(u));
    const { listening } = ok(await listeningOf(u));
    assert.deepEqual(listening.sosHeard, [0, 1, 2]);
    assert.equal(listening.sosPaid, true);
    assert.ok((await experienceOf(u)).sources.listening >= 30);
  });

  it("two at once never pay the first-time XP or the milk twice", async () => {
    const u = await registerUser();
    ok(await sos(u, 0));
    ok(await sos(u, 1));
    const both = await Promise.all([sos(u, 2), sos(u, 2)]);
    const rewards = both.map((r) => ok(r).reward);
    assert.equal(rewards.filter((r) => r.milk.length > 0).length, 1);
    assert.equal(rewards.filter((r) => r.xp === 10).length, 1);
  });

  it("refuses a sentence that is not there, a locked part and a guest", async () => {
    const u = await registerUser();
    assert.equal((await sos(u, 3)).status, 400);
    assert.equal((await sos(u, -1)).status, 400);
    assert.equal((await sos(u, 0, LOCKED)).status, 403);
    assert.equal((await api("POST", "/api/progress/listening/sos", { body: { ...FREE, index: 0 } })).status, 401);
  });

  it("in a Story Builder story only the sentences with a clip count", async () => {
    const token = await adminToken();
    const storyId = `sos-${Date.now().toString(36)}`;
    const create = await api("POST", "/api/admin/stories", {
      token,
      body: { difficulty: "medium", storyId, storyName: "SOS pays", totalParts: 1 },
    });
    assert.equal(create.status, 201, JSON.stringify(create.body));
    const base = `/api/admin/stories/${create.body.story._id}`;
    ok(
      await api("PATCH", `${base}/parts/1/markers`, {
        token,
        body: { timeMarkers: MARKERS, audioUrl: "https://example.test/a.mp3" },
      }),
    );
    ok(
      await api("PUT", `${base}/parts/1/help-audio`, {
        token,
        body: { helpAudio: ["https://example.test/1.mp3", "", "https://example.test/3.mp3"] },
      }),
    );
    ok(await api("PATCH", `${base}/publish`, { token, body: { published: true } }));
    const part = { difficulty: "medium", storyId, partNumber: 1 };
    const u = await registerUser();
    ok(
      await api("POST", "/api/admin/grant-entitlement", { token, body: { userId: u.id, sku: `story-medium-${storyId}` } }),
    );
    assert.equal((await sos(u, 1, part)).status, 400);
    assert.equal(ok(await sos(u, 0, part)).reward.xp, 15);
    assert.deepEqual(ok(await sos(u, 2, part)).reward.milk, [{ reason: "sos", amount: 2 }]);
    ok(await api("PATCH", `${base}/publish`, { token, body: { published: false } }));
  });
});

describe("GET /api/economy", () => {
  it("is public and gives the defaults", async () => {
    const res = await api("GET", "/api/economy");
    assert.deepEqual(ok(res).economy, DEFAULT_ECONOMY);
    assert.match(res.headers.get("cache-control"), /public/);
  });
});

describe("POST /api/progress/listening", () => {
  it("pays each sentence, and milk for the first and second full listen only", async () => {
    const u = await registerUser();

    const first = ok(await hearAll(u));
    assert.deepEqual(first.sentences, [
      { index: 0, xp: 10 },
      { index: 1, xp: 20 },
      { index: 2, xp: 20 },
    ]);
    assert.equal(first.reward.xp, 50);
    assert.equal(first.reward.totalXp, 50);
    assert.deepEqual(first.reward.milk, [{ reason: "listen", amount: 1 }]);
    assert.equal(first.reward.wallet.bitAward, 1);
    assert.deepEqual(first.finished, { listen: 1, xp: 50, setComplete: false });
    assert.deepEqual(first.listening.best, [1, 1, 1]);
    assert.deepEqual(first.listening.heard, []);

    const second = ok(await hearAll(u));
    assert.equal(second.reward.xp, 50);
    assert.deepEqual(second.reward.milk, [{ reason: "secondListen", amount: 1 }]);
    assert.equal(second.reward.wallet.bitAward, 2);

    const third = ok(await hearAll(u));
    assert.ok(third.reward.xp >= 6 && third.reward.xp <= 12, String(third.reward.xp));
    assert.deepEqual(third.reward.milk, []);
    assert.equal(third.reward.wallet, null);
    assert.equal(third.finished.listen, 3);

    const row = await userRow(u.id);
    assert.equal(row.bitAward, 2);
    assert.equal(row.xp, 100 + third.reward.xp);

    const { listening } = ok(await listeningOf(u));
    assert.equal(listening.sentenceCount, 3);
    assert.equal(listening.fullListens, 3);
    assert.deepEqual(listening.best, [1, 1, 1]);
  });

  it("a skipped sentence keeps the listen unfinished until it is heard", async () => {
    const u = await registerUser();
    const some = ok(await hear(u, [{ index: 0, repeats: 3 }, { index: 2, repeats: 1 }]));
    assert.equal(some.reward.xp, 50);
    assert.equal(some.finished, null);
    assert.deepEqual(some.reward.milk, []);

    const { listening } = ok(await listeningOf(u));
    assert.deepEqual(listening.heard, [0, 2]);
    assert.deepEqual(listening.best, [3, 0, 1]);
    assert.equal(listening.fullListens, 0);

    const rest = ok(await hear(u, once(1)));
    assert.equal(rest.finished.listen, 1);
    assert.equal(rest.finished.xp, 70);
    assert.deepEqual(rest.reward.milk, [{ reason: "listen", amount: 1 }]);
  });

  it("refuses bad bodies, unknown and locked parts, and guests", async () => {
    const u = await registerUser();
    const good = { ...FREE, sentences: once(0) };
    for (const body of [
      {},
      { ...good, sentences: [] },
      { ...good, sentences: [{ index: 0, repeats: 4 }] },
      { ...good, sentences: [{ index: -1, repeats: 1 }] },
      { ...good, difficulty: "extreme" },
      { ...good, partNumber: 0 },
      { ...good, partNumber: 99 },
      { ...good, storyId: "no-such-story" },
    ]) {
      const res = await api("POST", "/api/progress/listening", { token: u.token, body });
      assert.equal(res.status, 400, JSON.stringify(body));
    }
    const locked = await hear(u, once(0), LOCKED);
    assert.equal(locked.status, 403);
    assert.equal(locked.body.code, "PART_LOCKED");
    assert.equal((await api("POST", "/api/progress/listening", { body: good })).status, 401);
    assert.equal((await userRow(u.id)).xp, 0);
  });

  it("words pay 1 XP each", async () => {
    const u = await registerUser();
    const words = (count) => api("POST", "/api/progress/listening/words", { token: u.token, body: { count } });
    const res = ok(await words(5));
    assert.equal(res.reward.xp, 5);
    assert.deepEqual(res.reward.milk, []);
    for (const count of [0, 61, 1.5, "2"]) assert.equal((await words(count)).status, 400, String(count));
    assert.equal((await experienceOf(u)).sources.words, 5);
  });
});

describe("recording", () => {
  it("pays 5 milk once, after every sentence is recorded and listened back", async () => {
    const u = await registerUser();
    const heard = ok(await hear(u, said(0, 1, 2)));
    assert.deepEqual(heard.sentences.map((s) => s.xp), [40, 80, 80]);
    assert.deepEqual(heard.listening.recorded, [0, 1, 2]);
    assert.equal(heard.listening.recordingPaid, false);

    const done = ok(await replay(u));
    assert.deepEqual(done.reward.milk, [{ reason: "recording", amount: 5 }]);
    assert.equal(done.reward.wallet.bitAward, 6); // 1 for the listen
    const { listening } = ok(await listeningOf(u));
    assert.equal(listening.recordingPaid, true);
    assert.deepEqual(listening.recorded, []);

    assert.deepEqual(ok(await replay(u)).reward.milk, []);
    ok(await hear(u, said(0, 1, 2)));
    assert.deepEqual(ok(await replay(u)).reward.milk, []);
    assert.equal((await experienceOf(u)).sources.recording, 2 * 150);
  });

  it("pays nothing while a sentence is not recorded", async () => {
    const u = await registerUser();
    ok(await hear(u, said(0, 1)));
    const res = ok(await replay(u));
    assert.deepEqual(res.reward.milk, []);
    assert.equal(res.reward.xp, 0);
    const { listening } = ok(await listeningOf(u));
    assert.equal(listening.recordingPaid, false);
    assert.deepEqual(listening.recorded, [0, 1]);
    assert.equal((await userRow(u.id)).bitAward, 0);
  });

  it("refuses a locked part", async () => {
    const u = await registerUser();
    assert.equal((await replay(u, LOCKED)).status, 403);
  });
});

describe("quizzes", () => {
  it("an imperfect pass gives XP, a later perfect one the milk, each once", async () => {
    const u = await registerUser();
    const passed = ok(await quiz(u, FREE, 1));
    assert.equal(passed.completed, true);
    assert.equal(passed.reward.xp, 250);
    assert.deepEqual(passed.reward.milk, []);

    const perfect = ok(await quiz(u));
    assert.equal(perfect.reward.xp, 0);
    assert.deepEqual(perfect.reward.milk, [{ reason: "audioQuiz", amount: 1 }]);

    const again = ok(await quiz(u));
    assert.equal(again.reward.xp, 0);
    assert.deepEqual(again.reward.milk, []);
    assert.equal((await userRow(u.id)).bitAward, 1);
    assert.equal((await experienceOf(u)).sources.quizzes, 250);
    assert.equal(ok(await listeningOf(u)).listening.quizMilkPaid.audio, true);
  });

  it("a part's word quiz pays when vocab-complete names the round", async () => {
    const u = await registerUser();
    const words = [...LEGACY_VOCAB_KEYS].slice(0, 4);
    const finish = async (correct, total = words.length) =>
      ok(
        await api("POST", "/api/progress/vocab-complete", {
          token: u.token,
          body: { words, round: { ...FREE, correct, total } },
        }),
      );

    assert.equal((await finish(4, 9)).reward, null, "a board that does not match the words");
    const passed = await finish(3);
    assert.equal(passed.reward.xp, 250);
    assert.deepEqual(passed.reward.milk, []);
    const perfect = await finish(4);
    assert.equal(perfect.reward.xp, 0);
    assert.deepEqual(perfect.reward.milk, [{ reason: "vocabQuiz", amount: 1 }]);
    assert.equal(perfect.wallet.bitAward, 1);
    assert.deepEqual((await finish(4)).reward.milk, []);
  });

  it("a part without a comic quiz cannot be paid for one", async () => {
    const u = await registerUser();
    const res = await api("POST", "/api/progress/comic-quiz", { token: u.token, body: { ...FREE, correct: 1, total: 1 } });
    assert.equal(res.status, 400);
  });
});

describe("GET /api/progress/experience", () => {
  it("splits XP by source", async () => {
    const u = await registerUser();
    ok(await hearAll(u));
    ok(await quiz(u));
    ok(await api("POST", "/api/progress/listening/words", { token: u.token, body: { count: 3 } }));
    const body = await experienceOf(u);
    assert.equal(body.xp, 303);
    assert.equal(body.level, 0);
    assert.deepEqual(body.sources, { listening: 50, words: 3, quizzes: 250, recording: 0 });
  });

  it("shows the new-levels note only until it is closed, and never to a new account", async () => {
    const u = await registerUser();
    assert.equal((await experienceOf(u)).showLevelsNote, false);
    await setUserColumns(u.id, { levelsNoteSeen: false });
    assert.equal((await experienceOf(u)).showLevelsNote, true);
    ok(await api("POST", "/api/progress/experience/note-seen", { token: u.token }));
    assert.equal((await experienceOf(u)).showLevelsNote, false);
  });

  it("says when a level is reached", async () => {
    const u = await registerUser();
    await setUserColumns(u.id, { xp: LEVELS[0] - 5 });
    const up = ok(await hear(u, once(0)));
    assert.equal(up.reward.levelUp, 1);
    assert.equal(up.reward.level, 1);
    const next = ok(await hear(u, once(1)));
    assert.equal(next.reward.levelUp, null);
    assert.equal(next.reward.level, 1);
  });
});

// news-roland-garros has two parts, both with a static quiz; part 2 is paid.
describe("the whole story", () => {
  const part = (partNumber) => ({ difficulty: "easy", storyId: "news-roland-garros", partNumber });
  const set = { reason: "set", amount: 5 };

  async function owner() {
    const u = await registerUser();
    ok(
      await api("POST", "/api/admin/grant-entitlement", {
        token: await adminToken(),
        body: { userId: u.id, sku: "story-easy-news-roland-garros" },
      }),
    );
    return u;
  }
  const listen = async (u, n) => {
    const { sentenceCount } = ok(await listeningOf(u, part(n))).listening;
    return ok(await hear(u, once(...Array.from({ length: sentenceCount }, (_, i) => i)), part(n)));
  };

  it("pays when the last listen completes it", async () => {
    const u = await owner();
    ok(await quiz(u, part(1)));
    ok(await quiz(u, part(2)));
    const first = await listen(u, 1);
    assert.equal(first.finished.setComplete, false);
    const last = await listen(u, 2);
    assert.equal(last.finished.setComplete, true);
    assert.deepEqual(last.reward.milk, [{ reason: "listen", amount: 1 }, set]);
    const again = await listen(u, 2);
    assert.equal(again.finished.setComplete, false);
    assert.ok(!again.reward.milk.some((m) => m.reason === "set"));
  });

  it("pays when the last quiz completes it", async () => {
    const u = await owner();
    await listen(u, 1);
    await listen(u, 2);
    const first = ok(await quiz(u, part(1)));
    assert.equal(first.setComplete, false);
    const last = ok(await quiz(u, part(2)));
    assert.equal(last.setComplete, true);
    assert.deepEqual(last.reward.milk, [{ reason: "audioQuiz", amount: 1 }, set]);
    assert.equal(ok(await quiz(u, part(2))).setComplete, false);
  });
});

describe("guest experience", () => {
  const migrate = async (u, experience) =>
    ok(await api("POST", "/api/progress/migrate-guest", { token: u.token, body: { experience } }));
  const guest = (xp = {}, part = FREE) => ({
    xp: { listening: 0, words: 0, quizzes: 0, recording: 0, ...xp },
    parts: [{ ...part, fullListens: 2, heard: [1], best: [2, 1, 1] }],
  });

  it("carries XP and listen milk into the account once", async () => {
    const u = await registerUser();
    await migrate(u, guest({ listening: 100, words: 5 }));
    let row = await userRow(u.id);
    assert.equal(row.xp, 105);
    assert.equal(row.bitAward, 2);
    const { listening } = ok(await listeningOf(u));
    assert.equal(listening.fullListens, 2);
    assert.deepEqual(listening.heard, [1]);
    assert.deepEqual(listening.best, [2, 1, 1]);

    await migrate(u, guest({ listening: 100, words: 5 }));
    row = await userRow(u.id);
    assert.equal(row.xp, 105);
    assert.equal(row.bitAward, 2);
  });

  it("caps the claimed XP at what the parts can pay", async () => {
    const u = await registerUser();
    await migrate(u, guest({ listening: 100_000, quizzes: 100_000 }));
    // twice the most of three long easy sentences: (2 x 180 + 500 + 180), and their SOS clips
    assert.equal((await userRow(u.id)).xp, 2 * (1040 + 30));
  });

  it("completes a story whose last part was heard as a guest", async () => {
    const part = (partNumber) => ({ ...FREE, partNumber });
    const u = await registerUser();
    ok(
      await api("POST", "/api/admin/grant-entitlement", {
        token: await adminToken(),
        body: { userId: u.id, sku: "story-easy-leo" },
      }),
    );
    for (let n = 1; n <= 10; n++) {
      ok(await quiz(u, part(n)));
      if (n === 1) continue;
      const { sentenceCount } = ok(await listeningOf(u, part(n))).listening;
      ok(await hear(u, once(...Array.from({ length: sentenceCount }, (_, i) => i)), part(n)));
    }
    const before = (await userRow(u.id)).bitAward;
    await migrate(u, {
      xp: { listening: 0, words: 0, quizzes: 0, recording: 0 },
      parts: [{ ...part(1), fullListens: 1, heard: [], best: [1, 1, 1] }],
    });
    // one glass for the listen, five for the whole story
    assert.equal((await userRow(u.id)).bitAward, before + 6);
  });

  it("carries the SOS clips heard, and pays their milk once", async () => {
    const u = await registerUser();
    const { xp, parts } = guest();
    const all = { xp, parts: [{ ...parts[0], fullListens: 0, sosHeard: [0, 1, 2, 7] }] };
    await migrate(u, all);
    assert.equal((await userRow(u.id)).bitAward, 1);
    const { listening } = ok(await listeningOf(u));
    assert.deepEqual(listening.sosHeard, [0, 1, 2]);
    assert.equal(listening.sosPaid, true);
    await migrate(u, all);
    assert.equal((await userRow(u.id)).bitAward, 1);
  });

  it("takes nothing for a part a guest cannot open", async () => {
    const u = await registerUser();
    await migrate(u, guest({ listening: 500 }, LOCKED));
    const row = await userRow(u.id);
    assert.equal(row.xp, 0);
    assert.equal(row.bitAward, 0);
  });
});

describe("room looks", () => {
  it("open with their level", async () => {
    const u = await registerUser();
    const put = () => api("PUT", "/api/progress/house/look", { token: u.token, body: { look: "berry" } });
    const closed = await put();
    assert.equal(closed.status, 403);
    assert.equal(closed.body.code, "LEVEL_LOCKED");
    await setUserColumns(u.id, { xp: LEVELS[2] });
    assert.equal(ok(await put()).house.roomLook, "berry");
  });
});

describe("admin economy", () => {
  after(resetEconomy);

  const put = (token, economy) => api("PUT", "/api/admin/economy", { token, body: { economy } });
  const changed = (change) => {
    const economy = structuredClone(DEFAULT_ECONOMY);
    change(economy);
    return economy;
  };

  it("needs an admin", async () => {
    assert.equal((await api("GET", "/api/admin/economy")).status, 401);
    assert.equal((await api("PUT", "/api/admin/economy", { body: { economy: DEFAULT_ECONOMY } })).status, 401);
    assert.equal((await api("GET", "/api/admin/economy/parts")).status, 401);
  });

  it("refuses unknown or repeated unlocks and bad numbers", async () => {
    const token = await adminToken();
    const bad = {
      "an unknown unlock": changed((e) => e.levels[0].unlocks.push("no-such-thing")),
      "a repeated unlock": changed((e) => e.levels[1].unlocks.push("scarf")),
      "a negative number": changed((e) => (e.wordXp = -1)),
      "min above max": changed((e) => (e.laterListenXp = { min: 5, max: 4 })),
      "no levels": changed((e) => (e.levels = [])),
    };
    for (const [name, economy] of Object.entries(bad)) {
      const res = await put(token, economy);
      assert.equal(res.status, 400, `${name}: ${JSON.stringify(res.body)}`);
    }
    assert.deepEqual(ok(await api("GET", "/api/admin/economy", { token })).economy, DEFAULT_ECONOMY);
  });

  it("saves new numbers, which pay from the next event", async () => {
    const token = await adminToken();
    const u = await registerUser();
    const words = async () =>
      ok(await api("POST", "/api/progress/listening/words", { token: u.token, body: { count: 2 } })).reward.xp;
    assert.equal(await words(), 2);

    const economy = changed((e) => (e.wordXp = 7));
    const saved = ok(await put(token, economy));
    assert.deepEqual(saved.economy, economy);
    assert.deepEqual(saved.defaults, DEFAULT_ECONOMY);
    assert.equal(saved.updatedBy, "tester");
    assert.ok(saved.updatedAt);
    assert.equal(ok(await api("GET", "/api/economy")).economy.wordXp, 7);
    assert.equal(await words(), 14);
  });

  it("numbers saved before SOS paid still count, with the default for it", async () => {
    const { sos: _sos, ...old } = DEFAULT_ECONOMY;
    await db().delete(schema.economySettings);
    await db().insert(schema.economySettings).values({ id: 1, economy: { ...old, wordXp: 9 } });
    invalidateEconomy();
    const { economy } = ok(await api("GET", "/api/economy"));
    assert.equal(economy.wordXp, 9);
    assert.deepEqual(economy.sos, DEFAULT_ECONOMY.sos);
    await resetEconomy();
  });

  it("lists published parts with their sentence lengths", async () => {
    const token = await adminToken();
    const storyId = `xp-${Date.now().toString(36)}`;
    const create = await api("POST", "/api/admin/stories", {
      token,
      body: { difficulty: "easy", storyId, storyName: "XP parts", totalParts: 1 },
    });
    assert.equal(create.status, 201, JSON.stringify(create.body));
    const base = `/api/admin/stories/${create.body.story._id}`;
    ok(
      await api("PATCH", `${base}/parts/1/markers`, {
        token,
        body: { timeMarkers: [{ time: 0 }, { time: 4 }, { time: 10 }], audioUrl: "https://example.test/a.mp3" },
      }),
    );
    ok(
      await api("PUT", `${base}/parts/1/quiz`, {
        token,
        body: { quiz: [{ question: "Q?", options: ["a", "b", "c", "d"], correctAnswer: 0 }] },
      }),
    );
    ok(await api("PATCH", `${base}/publish`, { token, body: { published: true } }));

    const { parts } = ok(await api("GET", "/api/admin/economy/parts", { token }));
    const mine = parts.find((p) => p.storyId === storyId);
    assert.ok(mine, "the published story is missing");
    assert.equal(mine.partNumber, 1);
    assert.equal(mine.markerCount, 3);
    assert.deepEqual(mine.sentenceSeconds, [4, 6]);
    assert.deepEqual(mine.quizzes, { audio: true, vocab: false, comic: false });

    // leave nothing behind on the public shelf
    ok(await api("PATCH", `${base}/publish`, { token, body: { published: false } }));
  });
});
