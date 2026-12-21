// db/repos/testItems.repo.ts
//
// The listening tests' item bank (table test_item). What may be written, and
// when an item may be approved, is decided in helpers/testItems.ts; this file
// only reads and writes rows.

import { and, asc, desc, eq, isNull, sql } from "drizzle-orm";

import { db } from "../client.js";
import { newId } from "../ids.js";
import { testItem } from "../schema.js";
import type { Tx } from "../client.js";
import type { TestItem, TestTask } from "../schema.js";

export type TestItemStatus = "draft" | "approved" | "retired";

export interface TestItemPatch {
  level?: string;
  genre?: string;
  title?: string;
  topic?: string;
  script?: string;
  tasks?: TestTask[];
}

export async function list(
  filter: { level?: string; status?: string } = {},
  tx: Tx = db(),
): Promise<TestItem[]> {
  const where = and(
    filter.level ? eq(testItem.level, filter.level) : undefined,
    filter.status ? eq(testItem.status, filter.status) : undefined,
  );
  return tx.select().from(testItem).where(where).orderBy(desc(testItem.updatedAt)).limit(500);
}

/** How many items each level has in each status. */
export async function counts(
  tx: Tx = db(),
): Promise<{ level: string; status: string; count: number }[]> {
  return tx
    .select({
      level: testItem.level,
      status: testItem.status,
      count: sql<number>`count(*)`.mapWith(Number),
    })
    .from(testItem)
    .groupBy(testItem.level, testItem.status)
    .orderBy(asc(testItem.level), asc(testItem.status));
}

export async function findById(id: string, tx: Tx = db()): Promise<TestItem | null> {
  const [row] = await tx.select().from(testItem).where(eq(testItem.id, id)).limit(1);
  return row ?? null;
}

export async function create(
  // The generator job also sends source, generator and checks (see
  // readGenerated in controllers/testItems.controller.ts).
  fields: TestItemPatch & { level: string } & Partial<Pick<TestItem, "source" | "generator" | "checks">>,
  tx: Tx = db(),
): Promise<TestItem> {
  const [row] = await tx
    .insert(testItem)
    .values({ id: newId(), ...fields })
    .returning();
  if (!row) throw new Error("[testItems] insert wrote no row");
  return row;
}

/**
 * Saves fields of a DRAFT. Null when there is no such item or it is not a
 * draft: an approved item may already be in students' tests, so it goes back
 * to draft before anything about it changes.
 */
export async function updateDraft(
  id: string,
  patch: TestItemPatch,
  tx: Tx = db(),
): Promise<TestItem | null> {
  return updateDraftRaw(id, patch, tx);
}

/** Points a draft at newly uploaded audio. Null unless it is a draft. */
export async function setDraftAudio(
  id: string,
  audioKey: string,
  durationSeconds: number,
  tx: Tx = db(),
): Promise<TestItem | null> {
  return updateDraftRaw(id, { audioKey, durationSeconds }, tx);
}

async function updateDraftRaw(
  id: string,
  set: Partial<typeof testItem.$inferInsert>,
  tx: Tx,
): Promise<TestItem | null> {
  const [row] = await tx
    .update(testItem)
    .set({ ...set, updatedAt: new Date() })
    .where(and(eq(testItem.id, id), eq(testItem.status, "draft")))
    .returning();
  return row ?? null;
}

/**
 * Moves an item from one status to another. The `from` condition makes two
 * admins acting at once safe: the second finds the status already changed and
 * gets null. Approval records who and when.
 */
export async function moveStatus(
  id: string,
  from: TestItemStatus,
  to: TestItemStatus,
  adminName: string,
  tx: Tx = db(),
): Promise<TestItem | null> {
  const now = new Date();
  const [row] = await tx
    .update(testItem)
    .set({
      status: to,
      updatedAt: now,
      ...(to === "approved" ? { approvedAt: now, approvedBy: adminName } : {}),
    })
    .where(and(eq(testItem.id, id), eq(testItem.status, from)))
    .returning();
  return row ?? null;
}

/**
 * Deletes a draft that was never approved. One that was approved, even once,
 * may be in a student's history, so it is only ever retired.
 */
export async function deleteNeverApproved(id: string, tx: Tx = db()): Promise<number> {
  const result = await tx
    .delete(testItem)
    .where(and(eq(testItem.id, id), eq(testItem.status, "draft"), isNull(testItem.approvedAt)));
  return result.rowCount ?? 0;
}
