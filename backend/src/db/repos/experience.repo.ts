// db/repos/experience.repo.ts
//
// Experience (XP): the running total on users, the same XP split by day and
// source, what each learner has heard of each part, the once-only payouts, and
// the economy's numbers. The rules that use these are in helpers/experience.ts.
//
// Lock order: every write path takes the users row FIRST (lockXp), so two
// events of one learner wait for each other instead of deadlocking.

import { and, eq, sql } from "drizzle-orm";

import type { Economy, XpSource } from "../../api/economyMath.js";
import { db } from "../client.js";
import type { Tx } from "../client.js";
import { economySettings, partListening, rewardPaid, users, xpDay } from "../schema.js";
import type { Difficulty, PartListeningRow } from "../schema.js";

export type { PartListeningRow };

export interface PartKey {
  difficulty: Difficulty;
  storyId: string;
  partNumber: number;
}

export type RewardKind =
  | "firstListen"
  | "secondListen"
  | "audioQuizXp"
  | "audioQuizMilk"
  | "vocabQuizXp"
  | "vocabQuizMilk"
  | "comicQuizXp"
  | "comicQuizMilk"
  | "recording"
  | "sos"
  /** The whole story: part number 0. */
  | "set"
  /** A guest's XP carried into the account: no part at all. */
  | "guest";

// ── XP ──────────────────────────────────────────────────────────────────────

/** The learner's XP, with their users row locked for the rest of the transaction. */
export async function lockXp(userId: string, tx: Tx): Promise<number | null> {
  const [row] = await tx.select({ xp: users.xp }).from(users).where(eq(users.id, userId)).for("update");
  return row?.xp ?? null;
}

export async function addXp(
  userId: string,
  day: string,
  bySource: Partial<Record<XpSource, number>>,
  tx: Tx,
): Promise<number> {
  const rows = (Object.entries(bySource) as [XpSource, number][]).filter(([, n]) => n > 0);
  const total = rows.reduce((sum, [, n]) => sum + n, 0);
  const [row] = await tx
    .update(users)
    .set({ xp: sql`${users.xp} + ${total}::int` })
    .where(eq(users.id, userId))
    .returning({ xp: users.xp });
  if (rows.length) {
    await tx
      .insert(xpDay)
      .values(rows.map(([source, xp]) => ({ userId, day, source, xp })))
      .onConflictDoUpdate({
        target: [xpDay.userId, xpDay.day, xpDay.source],
        set: { xp: sql`${xpDay.xp} + excluded.xp` },
      });
  }
  return row?.xp ?? 0;
}

export async function xpBySource(userId: string, tx: Tx = db()): Promise<Record<XpSource, number>> {
  const rows = await tx
    .select({ source: xpDay.source, xp: sql<number>`sum(${xpDay.xp})`.mapWith(Number) })
    .from(xpDay)
    .where(eq(xpDay.userId, userId))
    .groupBy(xpDay.source);
  const out: Record<XpSource, number> = { listening: 0, words: 0, quizzes: 0, recording: 0 };
  for (const r of rows) out[r.source as XpSource] = r.xp;
  return out;
}

// ── what was heard ──────────────────────────────────────────────────────────

const forPart = (userId: string, k: PartKey) =>
  and(
    eq(partListening.userId, userId),
    eq(partListening.difficulty, k.difficulty),
    eq(partListening.storyId, k.storyId),
    eq(partListening.partNumber, k.partNumber),
  );

export async function findListening(userId: string, k: PartKey, tx: Tx = db()): Promise<PartListeningRow | null> {
  const [row] = await tx.select().from(partListening).where(forPart(userId, k));
  return row ?? null;
}

export async function saveListening(
  userId: string,
  k: PartKey,
  state: Pick<PartListeningRow, "fullListens" | "heard" | "listenXp" | "best" | "recorded" | "fullRecordings">,
  tx: Tx,
): Promise<void> {
  await tx
    .insert(partListening)
    .values({ userId, ...k, ...state })
    .onConflictDoUpdate({
      target: [partListening.userId, partListening.difficulty, partListening.storyId, partListening.partNumber],
      set: { ...state, updatedAt: sql`now()` },
    });
}

/** Apart from saveListening, which knows nothing of the SOS clips and leaves them be. */
export async function saveSosHeard(userId: string, k: PartKey, sosHeard: number[], tx: Tx): Promise<void> {
  await tx
    .insert(partListening)
    .values({ userId, ...k, sosHeard })
    .onConflictDoUpdate({
      target: [partListening.userId, partListening.difficulty, partListening.storyId, partListening.partNumber],
      set: { sosHeard, updatedAt: sql`now()` },
    });
}

/** The parts of a story this learner has heard in full at least once. */
export async function partsHeard(
  userId: string,
  difficulty: Difficulty,
  storyId: string,
  tx: Tx = db(),
): Promise<Set<number>> {
  const rows = await tx
    .select({ partNumber: partListening.partNumber })
    .from(partListening)
    .where(
      and(
        eq(partListening.userId, userId),
        eq(partListening.difficulty, difficulty),
        eq(partListening.storyId, storyId),
        sql`${partListening.fullListens} > 0`,
      ),
    );
  return new Set(rows.map((r) => r.partNumber));
}

// ── once-only payouts ───────────────────────────────────────────────────────

/** Record a payout. True only the first time: that is when it may be paid. */
export async function claim(userId: string, kind: RewardKind, k: PartKey, tx: Tx): Promise<boolean> {
  const rows = await tx
    .insert(rewardPaid)
    .values({ userId, kind, ...k })
    .onConflictDoNothing()
    .returning({ kind: rewardPaid.kind });
  return rows.length > 0;
}

export async function paidFor(userId: string, k: PartKey, tx: Tx = db()): Promise<Set<RewardKind>> {
  const rows = await tx
    .select({ kind: rewardPaid.kind })
    .from(rewardPaid)
    .where(
      and(
        eq(rewardPaid.userId, userId),
        eq(rewardPaid.difficulty, k.difficulty),
        eq(rewardPaid.storyId, k.storyId),
        eq(rewardPaid.partNumber, k.partNumber),
      ),
    );
  return new Set(rows.map((r) => r.kind as RewardKind));
}

// ── the economy's numbers ───────────────────────────────────────────────────

export async function loadEconomy(
  tx: Tx = db(),
): Promise<{ economy: Economy; updatedAt: Date; updatedBy: string | null } | null> {
  const [row] = await tx.select().from(economySettings).where(eq(economySettings.id, 1));
  return row ?? null;
}

export async function saveEconomy(economy: Economy, updatedBy: string | null, tx: Tx = db()): Promise<Date> {
  const [row] = await tx
    .insert(economySettings)
    .values({ id: 1, economy, updatedBy })
    .onConflictDoUpdate({ target: economySettings.id, set: { economy, updatedBy, updatedAt: sql`now()` } })
    .returning({ updatedAt: economySettings.updatedAt });
  return row!.updatedAt;
}
