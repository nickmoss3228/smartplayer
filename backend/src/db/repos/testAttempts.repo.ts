// db/repos/testAttempts.repo.ts
//
// Students' sittings of the listening tests (test_attempt) and the record of
// every item a student has been given (test_item_seen). The rules live in
// helpers/testAttempts.ts; this file only reads and writes.

import { and, desc, eq, notExists, sql } from "drizzle-orm";

import { db } from "../client.js";
import { newId } from "../ids.js";
import { testAttempt, testItem, testItemSeen } from "../schema.js";
import type { Tx } from "../client.js";
import type { TestAttempt, TestItem, TestPlan } from "../schema.js";

export async function findOpen(userId: string, tx: Tx = db()): Promise<TestAttempt | null> {
  const [row] = await tx
    .select()
    .from(testAttempt)
    .where(and(eq(testAttempt.userId, userId), eq(testAttempt.status, "in_progress")))
    .limit(1);
  return row ?? null;
}

/** The attempt, only if it is this student's. */
export async function findForUser(id: string, userId: string, tx: Tx = db()): Promise<TestAttempt | null> {
  const [row] = await tx
    .select()
    .from(testAttempt)
    .where(and(eq(testAttempt.id, id), eq(testAttempt.userId, userId)))
    .limit(1);
  return row ?? null;
}

const unseenBy = (userId: string) =>
  notExists(
    db()
      .select({ one: sql`1` })
      .from(testItemSeen)
      .where(and(eq(testItemSeen.userId, userId), eq(testItemSeen.itemId, testItem.id))),
  );

/** Approved items of a level this student has never been given. */
export async function unseenApproved(userId: string, level: string, tx: Tx = db()): Promise<TestItem[]> {
  return tx
    .select()
    .from(testItem)
    .where(and(eq(testItem.level, level), eq(testItem.status, "approved"), unseenBy(userId)));
}

/** How many approved, unseen items the student has at each level. */
export async function unseenCounts(userId: string, tx: Tx = db()): Promise<Record<string, number>> {
  const rows = await tx
    .select({ level: testItem.level, count: sql<number>`count(*)`.mapWith(Number) })
    .from(testItem)
    .where(and(eq(testItem.status, "approved"), unseenBy(userId)))
    .groupBy(testItem.level);
  return Object.fromEntries(rows.map((r) => [r.level, r.count]));
}

const isUniqueViolation = (error: unknown) =>
  typeof error === "object" && error !== null && (error as { code?: string }).code === "23505";

/**
 * Starts an attempt and marks its items as given to this student, in one
 * transaction: an item counts as seen from the moment a test starts, so
 * opening a test and walking away does not get it back.
 *
 * Null when the student already has an attempt open (a double tap, or two
 * tabs): the partial unique index refuses the second one.
 */
export async function start(
  userId: string,
  level: string,
  plan: TestPlan,
  startedAt: Date,
  deadlineAt: Date,
): Promise<TestAttempt | null> {
  try {
    return await db().transaction(async (tx) => {
      const [row] = await tx
        .insert(testAttempt)
        .values({ id: newId(), userId, level, plan, startedAt, deadlineAt })
        .returning();
      if (!row) throw new Error("[testAttempts] insert wrote no row");
      await tx
        .insert(testItemSeen)
        .values(plan.sections.map((s) => ({ userId, itemId: s.itemId, attemptId: row.id, seenAt: startedAt })));
      return row;
    });
  } catch (error) {
    // The open-attempt index, or an item given meanwhile by another attempt.
    if (isUniqueViolation(error)) return null;
    throw error;
  }
}

/**
 * Counts one play of a clip, if the attempt is open and the clip has plays
 * left. One statement, so two quick taps cannot both take the last play.
 * Returns the new count, or null when refused.
 */
export async function countPlay(id: string, clip: string, limit: number, tx: Tx = db()): Promise<number | null> {
  const used = sql`coalesce((${testAttempt.plays} ->> ${clip})::int, 0)`;
  const [row] = await tx
    .update(testAttempt)
    .set({ plays: sql`jsonb_set(${testAttempt.plays}, array[${clip}]::text[], to_jsonb(${used} + 1))` })
    .where(and(eq(testAttempt.id, id), eq(testAttempt.status, "in_progress"), sql`${used} < ${limit}`))
    .returning({ plays: testAttempt.plays });
  return row ? (row.plays[clip] ?? null) : null;
}

/**
 * Merges answers into an open attempt (null removes one). One statement, so
 * two saves in flight cannot overwrite each other's answers.
 */
export async function saveAnswers(
  id: string,
  update: Record<string, number | string | null>,
  tx: Tx = db(),
): Promise<TestAttempt | null> {
  const set = Object.fromEntries(Object.entries(update).filter(([, v]) => v !== null));
  const removed = Object.keys(update).filter((k) => update[k] === null);
  const [row] = await tx
    .update(testAttempt)
    .set({
      // The removed keys go in as one JSON parameter: an array interpolated
      // directly expands to a list, and an empty one to invalid SQL.
      answers: sql`(${testAttempt.answers} || ${JSON.stringify(set)}::jsonb) - array(select jsonb_array_elements_text(${JSON.stringify(removed)}::jsonb))`,
    })
    .where(and(eq(testAttempt.id, id), eq(testAttempt.status, "in_progress")))
    .returning();
  return row ?? null;
}

/** Closes an open attempt with its marks. Null if it was already closed. */
export async function finish(
  id: string,
  marks: { score: number; maxScore: number; passed: boolean; timedOut: boolean },
  submittedAt: Date,
  tx: Tx = db(),
): Promise<TestAttempt | null> {
  const [row] = await tx
    .update(testAttempt)
    .set({ status: "submitted", submittedAt, ...marks })
    .where(and(eq(testAttempt.id, id), eq(testAttempt.status, "in_progress")))
    .returning();
  return row ?? null;
}

/** A student's submitted attempts, newest first: for the levels overview. */
export async function submitted(
  userId: string,
  tx: Tx = db(),
): Promise<Pick<TestAttempt, "id" | "level" | "score" | "maxScore" | "passed" | "submittedAt">[]> {
  return tx
    .select({
      id: testAttempt.id,
      level: testAttempt.level,
      score: testAttempt.score,
      maxScore: testAttempt.maxScore,
      passed: testAttempt.passed,
      submittedAt: testAttempt.submittedAt,
    })
    .from(testAttempt)
    .where(and(eq(testAttempt.userId, userId), eq(testAttempt.status, "submitted")))
    .orderBy(desc(testAttempt.submittedAt))
    .limit(200);
}
