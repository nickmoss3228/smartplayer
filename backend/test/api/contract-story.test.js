// test/api/contract-story.test.js — the public story endpoints, parsed against
// the API contract in src/api/story.ts. A guest, a signed-in learner, a locked
// part, a timed preview, and the handout with its refusals.

import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";

// The harness MUST be the first project import — see its header.
import { adminToken, api, registerUser, startServer, stopServer } from "./harness.js";
import { progress, stories } from "../../src/db/index.js";
import {
  HandoutRefusal,
  PartHandout,
  PublishedStoriesResponse,
  PublishedStory,
  PublishedStoryListItem,
} from "../../src/api/story.js";

after(stopServer);

/** Parse a body against a schema; on a mismatch, fail with zod's own report. */
function matches(schema, body) {
  const result = schema.safeParse(body);
  assert.ok(result.success, result.success ? "" : JSON.stringify(result.error.issues, null, 2));
  return result.data;
}

/** Parsing strips unknown keys, so also check the response carries no field the contract lacks. */
function nothingExtra(schema, body) {
  const extra = Object.keys(body).filter((key) => !(key in schema.shape));
  assert.deepEqual(extra, [], "fields the contract does not describe");
}

const markers = [
  { time: 0, label: "1", color: "#ff0000" },
  { time: 5, label: "2", color: "#00ff00" },
];
const letters = () =>
  Array.from({ length: 10 }, () => String.fromCharCode(97 + Math.floor(Math.random() * 26))).join("");
const storyId = () => `test-cs-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6)}`;
const keyA = letters();

async function buildStory(admin, access) {
  const id = storyId();
  const create = await api("POST", "/api/admin/stories", {
    token: admin,
    body: {
      difficulty: "easy",
      storyId: id,
      storyName: "Contract test",
      totalParts: 3,
      localized: { title: { en: "Title", ru: "Название" }, description: { en: "About", ru: "О чём" } },
    },
  });
  assert.equal(create.status, 201, JSON.stringify(create.body));
  const dbId = create.body.story._id;
  const put = async (method, path, body) => {
    const res = await api(method, `/api/admin/stories/${dbId}${path}`, { token: admin, body });
    assert.equal(res.status, 200, JSON.stringify(res.body));
  };
  for (const n of [1, 2, 3]) {
    await put("PATCH", `/parts/${n}/markers`, { timeMarkers: markers, audioUrl: `https://example.test/${n}.mp3` });
  }
  await put("PUT", "/parts/1/vocabulary", {
    vocabulary: [{ audioKey: keyA, word: "слово", definition: "a test word", audioUrl: `https://example.test/${keyA}.mp3` }],
  });
  await put("PUT", "/parts/1/transcript", { transcript: `We say ${keyA} today.\n\nNext paragraph.` });
  await put("PUT", "/parts/1/translation", { translation: "Мы говорим сегодня.\n\nСледующий абзац." });
  await put("PUT", "/parts/1/quiz", {
    quiz: [{ question: "Q?", options: ["a", "b", "c", "d"], correctAnswer: 1, referenceTime: 2 }],
  });
  await put("PUT", "/parts/1/intro", {
    intro: { title: { en: "T", ru: "Т" }, description: { en: "D", ru: "О" }, grammar: { en: ["g"], ru: ["г"] } },
  });
  await put("PATCH", "", access);
  await put("PATCH", "/publish", { published: true });
  return { id, dbId };
}

let admin;
let paid; // paid, parts 1 and 2 free, part 3 locked for a caller who has bought nothing
let free; // not paid: every part open
let sample; // paid, no free parts, part 1 a timed sample

before(async () => {
  await startServer();
  admin = await adminToken();
  paid = await buildStory(admin, { paid: true, freeParts: 2, previewSeconds: null });
  free = await buildStory(admin, { paid: false });
  sample = await buildStory(admin, { paid: true, freeParts: 0, previewSeconds: 30 });
});

const storyUrl = (s) => `/api/stories/easy/${s.id}`;
const handoutUrl = (s, n = 1) => `${storyUrl(s)}/parts/${n}/handout`;

describe("contract: GET /api/stories/:difficulty", () => {
  it("lists the shelf to a guest, with the lock decided by the server", async () => {
    const res = await api("GET", "/api/stories/easy");
    assert.equal(res.status, 200);
    const body = matches(PublishedStoriesResponse, res.body);
    nothingExtra(PublishedStoriesResponse, res.body);
    const paidCard = body.stories.find((s) => s.storyId === paid.id);
    const freeCard = body.stories.find((s) => s.storyId === free.id);
    assert.ok(paidCard && freeCard, "both stories are on the shelf");
    assert.equal(paidCard.locked, true);
    assert.equal(paidCard.freeParts, 2);
    assert.equal(freeCard.locked, false);
    assert.equal(freeCard.freeParts, 3);
    assert.equal(freeCard.previewSeconds, null);
    assert.deepEqual(freeCard.requiredSkus, []);
    assert.equal(paidCard.localized.title.ru, "Название");
    for (const card of body.stories) nothingExtra(PublishedStoryListItem, card);
  });

  it("carries each story's characters, for the faces on its card", async () => {
    const leo = {
      key: "leo",
      firstPart: 2,
      name: { en: "Leo", ru: "Лео" },
      role: { en: "Student", ru: "Студент" },
      bio: { en: "Bio", ru: "О нём" },
      imageUrl: null,
    };
    const saved = await api("PUT", `/api/admin/stories/${sample.dbId}/cast`, { token: admin, body: { cast: [leo] } });
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    const res = await api("GET", "/api/stories/easy");
    const body = matches(PublishedStoriesResponse, res.body);
    const castOf = (id) => body.stories.find((s) => s.storyId === id).cast;
    assert.deepEqual(castOf(sample.id), [leo]);
    assert.deepEqual(castOf(free.id), []);
  });

  it("names each story's parts, locked ones too, and nothing else about them", async () => {
    // The admin API has no route for a part's track name, so set it directly.
    await stories.mutateStory(paid.dbId, (story) => {
      story.parts[1].title = "Track two";
    });
    const res = await api("GET", "/api/stories/easy");
    assert.equal(res.status, 200);
    const { parts } = res.body.stories.find((s) => s.storyId === paid.id);
    assert.deepEqual(parts.map((p) => p.partNumber), [1, 2, 3]);
    assert.deepEqual(parts[0].title, { en: "T", ru: "Т" });
    // No intro on part 2: its own title in both languages.
    assert.deepEqual(parts[1].title, { en: "Track two", ru: "Track two" });
    assert.deepEqual(Object.keys(parts[2]).sort(), ["comicUrl", "partNumber", "title"]);
  });

  it("lists the shelf to a signed-in learner in the same shape", async () => {
    const u = await registerUser({ prefix: "cs" });
    const res = await api("GET", "/api/stories/easy", { token: u.token });
    assert.equal(res.status, 200);
    matches(PublishedStoriesResponse, res.body);
  });
});

describe("contract: GET /api/stories/:difficulty/:storyId", () => {
  it("a guest gets the free parts open and the rest emptied but still numbered", async () => {
    const res = await api("GET", storyUrl(paid));
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const body = matches(PublishedStory, res.body);
    nothingExtra(PublishedStory, res.body);
    assert.equal(body.owned, false);
    assert.equal(body.locked, true);
    assert.equal(body.freeParts, 2);
    assert.deepEqual(body.parts.map((p) => p.partNumber), [1, 2, 3]);

    const [first, , third] = body.parts;
    assert.equal(first.locked, false);
    assert.ok(first.audioUrl, "an open part carries its audio");
    assert.equal(first.vocabulary[0].audioKey, keyA);
    assert.equal(first.quiz.length, 1);
    assert.equal("correctAnswer" in first.quiz[0], false, "the answer key never leaves the server");
    assert.ok(first.textShape, "an open part carries its text shape");
    assert.equal(first.intro?.title.en, "T");

    // The locked part: same keys, no content.
    assert.equal(third.locked, true);
    assert.equal(third.audioUrl, null);
    assert.deepEqual(third.timeMarkers, []);
    assert.deepEqual(third.vocabulary, []);
    assert.deepEqual(third.quiz, []);
    assert.deepEqual(third.slowCopies, {});
    assert.equal(third.textShape, null);
    assert.equal(third.panelQuiz, null);
    assert.deepEqual(Object.keys(res.body.parts[2]).sort(), Object.keys(res.body.parts[0]).sort());
  });

  it("a signed-in learner owns a story that is not paid", async () => {
    const u = await registerUser({ prefix: "cs" });
    const res = await api("GET", storyUrl(free), { token: u.token });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const body = matches(PublishedStory, res.body);
    assert.equal(body.owned, true);
    assert.equal(body.locked, false);
    assert.equal(body.freeParts, 3);
    assert.equal(body.previewSeconds, null);
    assert.deepEqual(body.requiredSkus, []);
    assert.ok(body.parts.every((p) => !p.locked && p.audioUrl));
  });

  it("a signed-in learner who has bought nothing gets the same locked part as a guest", async () => {
    const u = await registerUser({ prefix: "cs" });
    const res = await api("GET", storyUrl(paid), { token: u.token });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const body = matches(PublishedStory, res.body);
    assert.equal(body.owned, false);
    assert.equal(body.parts[2].locked, true);
    assert.equal(body.parts[2].audioUrl, null);
  });

  it("a timed sample part is audible, flagged preview, with no quiz", async () => {
    const res = await api("GET", storyUrl(sample));
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const body = matches(PublishedStory, res.body);
    assert.equal(body.previewSeconds, 30);
    const [first, second] = body.parts;
    assert.equal(first.preview, true);
    assert.equal(first.locked, false);
    assert.ok(first.audioUrl);
    assert.deepEqual(first.quiz, []);
    assert.equal(second.locked, true);
    assert.equal(second.preview, undefined);
  });

  it("a story that is not there is a 404 with the message it always had", async () => {
    const res = await api("GET", `/api/stories/easy/no-such-story-${letters()}`);
    assert.equal(res.status, 404);
    assert.equal(res.body.message, "Story not found.");
  });
});

describe("contract: GET /api/stories/:difficulty/:storyId/parts/:partNumber/handout", () => {
  it("answers a learner who passed the part's quiz in the contract's shape", async () => {
    const u = await registerUser({ prefix: "cs" });
    await progress.completeStoryPart({ userId: u.id, difficulty: "easy", storyId: paid.id, partNumber: 1, totalParts: 3 });
    const res = await api("GET", handoutUrl(paid), { token: u.token });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const body = matches(PartHandout, res.body);
    nothingExtra(PartHandout, res.body);
    assert.equal(body.difficulty, "easy");
    assert.equal(body.partNumber, 1);
    assert.equal(body.totalParts, 3);
    assert.equal(body.intro?.grammar.ru[0], "г");
    assert.equal(body.text.length, 2);
    assert.deepEqual(body.translation, ["Мы говорим сегодня.", "Следующий абзац."]);
    assert.deepEqual(body.words, [{ kind: "vocabulary", en: keyA, ru: "слово", definition: "a test word" }]);
  });

  it("a part with no transcript or translation: empty text, null translation", async () => {
    const u = await registerUser({ prefix: "cs" });
    await progress.completeStoryPart({ userId: u.id, difficulty: "easy", storyId: paid.id, partNumber: 2, totalParts: 3 });
    const res = await api("GET", handoutUrl(paid, 2), { token: u.token });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const body = matches(PartHandout, res.body);
    assert.deepEqual(body.text, []);
    assert.equal(body.translation, null);
    assert.equal(body.intro, null);
  });

  it("refuses a guest (401) and a learner who has not passed the quiz (403), with a code", async () => {
    const guest = await api("GET", handoutUrl(paid));
    assert.equal(guest.status, 401);
    assert.equal(matches(HandoutRefusal, guest.body).code, "HANDOUT_SIGN_IN");

    const fresh = await registerUser({ prefix: "cs" });
    const notYet = await api("GET", handoutUrl(paid), { token: fresh.token });
    assert.equal(notYet.status, 403);
    assert.equal(matches(HandoutRefusal, notYet.body).code, "HANDOUT_QUIZ_FIRST");
  });

  it("refuses a locked part and a timed sample with a message only", async () => {
    const lockedPart = await api("GET", handoutUrl(paid, 3));
    assert.equal(lockedPart.status, 403);
    assert.equal(matches(HandoutRefusal, lockedPart.body).code, undefined);

    const timed = await api("GET", handoutUrl(sample, 1));
    assert.equal(timed.status, 403);
    matches(HandoutRefusal, timed.body);
  });
});
