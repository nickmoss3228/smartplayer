// db/repos/penguin.repo.ts
//
// user_penguin: the penguin's wardrobe, one row per learner (see schema.ts).
// Purchases go through penguin.controller.js inside a transaction that locks
// the row first, so two taps on Buy cannot pay twice for one hat.

import { eq, inArray, sql } from "drizzle-orm";
import { db } from "../client.js";
import { userPenguin } from "../schema.js";
import type { Tx } from "../client.js";
import type { UserPenguin } from "../schema.js";

type Look = UserPenguin["look"];

/** The wardrobe, locked for the rest of the transaction; made with `fresh` the first time. */
export async function loadForUpdate(userId: string, fresh: Look, tx: Tx): Promise<UserPenguin> {
  await tx.insert(userPenguin).values({ userId, look: fresh }).onConflictDoNothing({ target: userPenguin.userId });
  const [row] = await tx.select().from(userPenguin).where(eq(userPenguin.userId, userId)).for("update");
  if (!row) throw new Error(`user_penguin row missing right after insert for ${userId}`);
  return row;
}

/** Read without locking or creating; null for a learner who never opened the wardrobe. */
export async function find(userId: string, tx: Tx = db()): Promise<UserPenguin | null> {
  const [row] = await tx.select().from(userPenguin).where(eq(userPenguin.userId, userId));
  return row ?? null;
}

/** Many at once (the players list), keyed by user id. */
export async function findMany(userIds: string[], tx: Tx = db()): Promise<Map<string, UserPenguin>> {
  if (!userIds.length) return new Map();
  const rows = await tx.select().from(userPenguin).where(inArray(userPenguin.userId, userIds));
  return new Map(rows.map((r) => [r.userId, r]));
}

export async function save(
  userId: string,
  patch: { look?: Look; ownedItemIds?: string[] },
  tx: Tx = db(),
): Promise<void> {
  await tx
    .update(userPenguin)
    .set({ ...patch, updatedAt: sql`now()` })
    .where(eq(userPenguin.userId, userId));
}
