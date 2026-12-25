// test/api/contract-progress.test.js — learner progress responses, parsed
// against the API contract in src/api/progress.ts (see api-contract.test.js).

import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";

// The harness MUST be the first project import — see its header.
import { api, registerUser, startServer, stopServer } from "./harness.js";
import { getQuizAnswerKey } from "../../src/config/quizData.js";
import {
  AchievementsResponse,
  CheckAnswerResponse,
  CompleteLevelResponse,
  DifficultyProgressResponse,
  ListeningTimeResponse,
  MigrateGuestResponse,
  OverviewResponse,
  QuizResponse,
  StoryProgressResponse,
} from "../../src/api/progress.js";

before(startServer);
after(stopServer);

/** Parse a body against a schema; on a mismatch, fail with zod's own report. */
function matches(schema, body) {
  const result = schema.safeParse(body);
  assert.ok(result.success, result.success ? "" : JSON.stringify(result.error.issues, null, 2));
  return result.data;
}

const FREE = { difficulty: "easy", storyId: "leo", partNumber: 1 };
const quizPath = `/api/progress/quiz/${FREE.difficulty}/${FREE.storyId}/${FREE.partNumber}`;
const key = getQuizAnswerKey(FREE.difficulty, FREE.storyId, FREE.partNumber);

/** A user who has passed part 1 of easy/leo. */
async function userWithProgress() {
  const u = await registerUser();
  const res = await api("POST", "/api/progress/complete", {
    token: u.token,
    body: { ...FREE, answers: key },
  });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  return { u, completion: res };
}

describe("contract: quiz", () => {
  it("GET quiz and POST check-answer", async () => {
    const res = await api("GET", quizPath);
    assert.equal(res.status, 200);
    assert.ok(matches(QuizResponse, res.body).questions.length > 0);

    const check = await api("POST", `${quizPath}/check-answer`, {
      body: { questionIndex: 0, selectedOption: key[0] },
    });
    assert.equal(check.status, 200);
    const body = matches(CheckAnswerResponse, check.body);
    assert.equal(body.correct, true);
    assert.equal(body.correctOption, key[0]);
  });
});

describe("contract: progress, fresh account", () => {
  it("overview, level progress, story progress, achievements", async () => {
    const u = await registerUser();

    const overview = await api("GET", "/api/progress/overview", { token: u.token });
    assert.equal(overview.status, 200);
    const o = matches(OverviewResponse, overview.body);
    assert.equal(o.easy.completed, 0);
    // A published story is named in both languages, so the hub can follow the reader's.
    const shelf = await api("GET", "/api/stories/easy");
    for (const published of shelf.body.stories) {
      const mine = o.easy.stories.find((s) => s.storyId === published.storyId);
      assert.deepEqual(mine?.title, published.localized.title, published.storyId);
    }

    const level = await api("GET", "/api/progress/easy", { token: u.token });
    assert.equal(level.status, 200);
    matches(DifficultyProgressResponse, level.body);

    const story = await api("GET", "/api/progress/story/easy/leo", { token: u.token });
    assert.equal(story.status, 200);
    assert.deepEqual(matches(StoryProgressResponse, story.body).completedParts, []);

    const ach = await api("GET", "/api/progress/achievements", { token: u.token });
    assert.equal(ach.status, 200);
    matches(AchievementsResponse, ach.body);
  });

  it("listening-time and migrate-guest", async () => {
    const u = await registerUser();
    const listen = await api("PATCH", "/api/progress/listening-time", { token: u.token, body: { totalSeconds: 30 } });
    assert.equal(listen.status, 200, JSON.stringify(listen.body));
    matches(ListeningTimeResponse, listen.body);

    const same = await api("PATCH", "/api/progress/listening-time", { token: u.token, body: { totalSeconds: 0 } });
    assert.equal(same.status, 200);
    matches(ListeningTimeResponse, same.body);

    const migrate = await api("POST", "/api/progress/migrate-guest", { token: u.token, body: {} });
    assert.equal(migrate.status, 200);
    matches(MigrateGuestResponse, migrate.body);
  });
});

describe("contract: progress, account with a pass", () => {
  it("POST complete, passing and failing", async () => {
    const { completion } = await userWithProgress();
    const pass = matches(CompleteLevelResponse, completion.body);
    assert.equal(pass.completed, true);
    assert.ok(pass.wallet);

    const u = await registerUser();
    const fail = await api("POST", "/api/progress/complete", {
      token: u.token,
      body: { ...FREE, answers: key.map((a) => (a + 1) % 4) },
    });
    assert.equal(fail.status, 200);
    const body = matches(CompleteLevelResponse, fail.body);
    assert.equal(body.completed, false);
    assert.equal(body.wallet, null);
  });

  it("overview, level progress, story progress, achievements after the pass", async () => {
    const { u } = await userWithProgress();

    const overview = matches(OverviewResponse, (await api("GET", "/api/progress/overview", { token: u.token })).body);
    assert.equal(overview.easy.completed, 1);

    const level = matches(DifficultyProgressResponse, (await api("GET", "/api/progress/easy", { token: u.token })).body);
    assert.equal(level.levelResults["leo:1"]?.completed, true);
    assert.equal(typeof level.levelResults["leo:1"]?.completedAt, "string");

    const story = matches(StoryProgressResponse, (await api("GET", "/api/progress/story/easy/leo", { token: u.token })).body);
    assert.deepEqual(story.completedParts, [1]);

    const ach = matches(AchievementsResponse, (await api("GET", "/api/progress/achievements", { token: u.token })).body);
    assert.equal(ach.stats.questionsAnswered, key.length);
  });

  it("migrate-guest into an account with progress", async () => {
    const { u } = await userWithProgress();
    const res = await api("POST", "/api/progress/migrate-guest", {
      token: u.token,
      body: { stories: [{ difficulty: "easy", storyId: "leo", results: [{ partNumber: 2, correctAnswers: 5, totalQuestions: 5 }] }] },
    });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    matches(MigrateGuestResponse, res.body);
  });
});
