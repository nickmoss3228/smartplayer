// controllers/testing.controller.ts
//
// Taking a listening test (/api/testing; docs/testing-engine.md §5). Signed-in
// students only. Everything that decides a result happens here: which items a
// test gets (never one the student was given before), how many plays are
// left, the deadline and the marking. The browser only shows.
//
// Expiry is lazy: there is no timer. Whenever an open attempt is touched after
// its deadline (plus a short grace for a slow network), it is marked with the
// answers saved by then and closed as timed out.

import type { Response } from "express";

import { certificates, db, isId, testAttempts } from "../db/index.js";
import type { TestAttempt } from "../db/schema.js";
import { TEST_LEVELS, testLevel } from "../config/testLevels.js";
import {
  DEADLINE_GRACE_MS,
  availableAt,
  buildPlan,
  deadlineFor,
  markAttempt,
  pickItems,
  readAnswers,
  readClip,
  recordingCount,
  studentView,
} from "../helpers/testAttempts.js";
import { signPrivateKey } from "../helpers/signedAudio.js";
import { newCertificateCode, publicCertificate } from "../helpers/certificates.js";
import type { AuthedRequest } from "../types/express.js";

/** A signed audio link lives this long: enough to start playing, useless to share. */
const PLAY_URL_TTL_SECONDS = 120;

const userIdOf = (req: AuthedRequest): string => String(req.user._id);
const pastDeadline = (attempt: TestAttempt, now: Date = new Date()): boolean => now.getTime() > attempt.deadlineAt.getTime() + DEADLINE_GRACE_MS;

/**
 * Marks and closes an attempt. A pass also issues the level's certificate, or
 * moves it to this attempt if this one is better, in the same transaction.
 */
async function close(attempt: TestAttempt, { timedOut }: { timedOut: boolean }): Promise<TestAttempt> {
  const marks = markAttempt(attempt.level, attempt.plan, attempt.answers);
  const closed = await db().transaction(async (tx) => {
    const row = await testAttempts.finish(
      attempt.id,
      { score: marks.score, maxScore: marks.maxScore, passed: marks.passed, timedOut },
      new Date(),
      tx,
    );
    if (row?.passed) {
      await certificates.recordPass(
        {
          userId: row.userId,
          level: row.level,
          attemptId: row.id,
          score: marks.score,
          maxScore: marks.maxScore,
          percent: marks.percent,
        },
        newCertificateCode,
        tx,
      );
    }
    return row;
  });
  // Null: closed meanwhile by another request; that one's result stands.
  // The row itself is still there: it goes only with its user.
  return closed ?? (await testAttempts.findForUser(attempt.id, attempt.userId))!;
}

/**
 * The attempt for the student, with the level's certificate once it is
 * submitted and passed (it may show a better attempt than this one).
 */
async function withCertificate(attempt: TestAttempt) {
  const view = studentView(attempt);
  if (attempt.status !== "submitted" || !attempt.passed) return { attempt: view, certificate: null };
  const mine = (await certificates.forUser(attempt.userId)).find((c) => c.level === attempt.level);
  return { attempt: view, certificate: mine ? publicCertificate(mine, { mine: true }) : null };
}

/** The attempt, closed first if its time has run out. */
const settle = async (attempt: TestAttempt): Promise<TestAttempt> =>
  attempt.status === "in_progress" && pastDeadline(attempt) ? close(attempt, { timedOut: true }) : attempt;

/** The student's attempt by :id, or a 400/404 already sent (then null). */
async function load(req: AuthedRequest, res: Response): Promise<TestAttempt | null> {
  const { id } = req.params;
  if (!isId(id)) {
    res.status(400).json({ error: "Malformed attempt id." });
    return null;
  }
  const attempt = await testAttempts.findForUser(id, userIdOf(req));
  if (!attempt) {
    res.status(404).json({ error: "No such test." });
    return null;
  }
  return settle(attempt);
}

const closedError = async (res: Response, attempt: TestAttempt) =>
  res.status(409).json({ code: "closed", error: "This test is finished.", ...(await withCertificate(attempt)) });

/** Every level: can it be taken now, and how has the student done at it. */
export async function getLevels(req: AuthedRequest, res: Response) {
  const userId = userIdOf(req);
  const openRow = await testAttempts.findOpen(userId);
  // Settled first: a test that times out on this read may issue a certificate.
  const open = openRow ? await settle(openRow) : null;
  const [history, unseen, held] = await Promise.all([
    testAttempts.submitted(userId),
    testAttempts.unseenCounts(userId),
    certificates.forUser(userId),
  ]);
  const stillOpen = open?.status === "in_progress" ? open : null;
  // A test that just timed out on this read belongs in the history too.
  const all = history;

  res.json({
    openAttempt: stillOpen ? { id: stillOpen.id, level: stillOpen.level, deadlineAt: stillOpen.deadlineAt } : null,
    levels: TEST_LEVELS.map((level) => {
      const mine = all.filter((a) => a.level === level.id);
      const percent = (a: (typeof all)[number]) => (a.maxScore ? Math.round((a.score! / a.maxScore) * 100) : 0);
      const last = mine[0] ?? null;
      return {
        id: level.id,
        enoughItems: (unseen[level.id] ?? 0) >= level.audios[0],
        availableAt: availableAt(last?.submittedAt ?? null),
        attempts: mine.length,
        passed: mine.some((a) => a.passed),
        bestPercent: mine.length ? Math.max(...mine.map(percent)) : null,
        last: last ? { id: last.id, percent: percent(last), passed: last.passed, submittedAt: last.submittedAt } : null,
        certificate: (() => {
          const cert = held.find((c) => c.level === level.id);
          return cert ? publicCertificate(cert, { mine: true }) : null;
        })(),
      };
    }),
  });
}

export async function startAttempt(req: AuthedRequest, res: Response) {
  const userId = userIdOf(req);
  const level = req.body?.level;
  if (!testLevel(level)) return res.status(400).json({ error: "Unknown level." });

  const openRow = await testAttempts.findOpen(userId);
  const open = openRow ? await settle(openRow) : null;
  if (open?.status === "in_progress") {
    return res.status(409).json({ code: "in_progress", error: "Another test is open.", attemptId: open.id, level: open.level });
  }

  const [last] = (await testAttempts.submitted(userId)).filter((a) => a.level === level);
  const waitUntil = availableAt(last?.submittedAt ?? null);
  if (waitUntil) return res.status(409).json({ code: "cooldown", error: "Too soon for this level.", availableAt: waitUntil });

  const candidates = await testAttempts.unseenApproved(userId, level);
  const count = recordingCount(level, candidates.length);
  if (count === null) {
    return res.status(409).json({ code: "not_enough_items", error: "New tests for this level are being prepared." });
  }

  const startedAt = new Date();
  const plan = buildPlan(level, pickItems(candidates, count));
  const attempt = await testAttempts.start(userId, level, plan, startedAt, deadlineFor(level, startedAt));
  if (!attempt) {
    const other = await testAttempts.findOpen(userId);
    return res.status(409).json({ code: "in_progress", error: "Another test is open.", attemptId: other?.id ?? null, level: other?.level ?? null });
  }
  res.status(201).json({ attempt: studentView(attempt) });
}

export async function getAttempt(req: AuthedRequest, res: Response) {
  const attempt = await load(req, res);
  if (attempt) res.json(await withCertificate(attempt));
}

/**
 * One play of a clip: counted, then answered with a short-lived signed link.
 * A dictation clip comes with the stretch of the recording to play.
 */
export async function playClip(req: AuthedRequest, res: Response) {
  const attempt = await load(req, res);
  if (!attempt) return;
  if (attempt.status !== "in_progress") return closedError(res, attempt);

  const clip = readClip(attempt.plan, req.body?.clip);
  if (!clip) return res.status(400).json({ error: "No such clip in this test." });

  // Signed before counting: a signing failure must not cost a play.
  const url = await signPrivateKey(clip.section.audioKey, PLAY_URL_TTL_SECONDS);
  const limit = testLevel(attempt.level)!.plays;
  const used = await testAttempts.countPlay(attempt.id, req.body.clip, limit);
  if (used === null) {
    const fresh = await testAttempts.findForUser(attempt.id, attempt.userId);
    if (fresh?.status !== "in_progress") return closedError(res, fresh!);
    return res.status(409).json({ code: "no_plays_left", error: "No plays left for this recording." });
  }
  res.json({
    url,
    start: clip.task ? clip.task.start : 0,
    end: clip.task ? clip.task.end : null,
    playsLeft: Math.max(0, limit - used),
  });
}

export async function saveAnswers(req: AuthedRequest, res: Response) {
  const attempt = await load(req, res);
  if (!attempt) return;
  if (attempt.status !== "in_progress") return closedError(res, attempt);
  const read = readAnswers(attempt.plan, req.body?.answers);
  if (!read.ok) return res.status(400).json({ error: read.error });
  const saved = await testAttempts.saveAnswers(attempt.id, read.answers);
  if (!saved) return closedError(res, (await testAttempts.findForUser(attempt.id, attempt.userId))!);
  res.json({ answers: saved.answers });
}

/** Marks and closes the test. Sending it twice returns the same result. */
export async function submitAttempt(req: AuthedRequest, res: Response) {
  let attempt = await load(req, res);
  if (!attempt) return;
  if (attempt.status === "in_progress" && req.body?.answers) {
    const read = readAnswers(attempt.plan, req.body.answers);
    if (!read.ok) return res.status(400).json({ error: read.error });
    attempt = (await testAttempts.saveAnswers(attempt.id, read.answers)) ?? attempt;
  }
  if (attempt.status === "in_progress") attempt = await close(attempt, { timedOut: false });
  res.json(await withCertificate(attempt));
}
