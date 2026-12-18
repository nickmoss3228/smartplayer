// db/repos/activity.repo.ts
//
// user_activity_day: one row per learner per Moscow day (see schema.ts).
//
// Every write is a single INSERT ... ON CONFLICT DO UPDATE that ADDS to the
// day's counters, so two tabs or two devices reporting at once both count and
// neither overwrites the other.

import { and, asc, gte, inArray, lte, sql } from "drizzle-orm";
import { db } from "../client.js";
import { userActivityDay } from "../schema.js";
import type { Tx } from "../client.js";
import type { UserActivityDay } from "../schema.js";

export interface ActivityIncrement {
  heartbeats?: number;
  listeningSeconds?: number;
  quizSubmissions?: number;
  partsPassed?: number;
}

/** Non-negative integer, so a bad caller can never subtract or break the INSERT. */
const n = (v: number | undefined) =>
  typeof v === "number" && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0;

/**
 * Add to a learner's counters for one day, creating the row on first use.
 *
 * @param day "YYYY-MM-DD", the Moscow date (helpers/moscowDay.js).
 */
export async function bumpActivityDay(
  userId: string,
  day: string,
  inc: ActivityIncrement,
  tx: Tx = db(),
): Promise<void> {
  const add = {
    heartbeats: n(inc.heartbeats),
    listeningSeconds: n(inc.listeningSeconds),
    quizSubmissions: n(inc.quizSubmissions),
    partsPassed: n(inc.partsPassed),
  };
  await tx
    .insert(userActivityDay)
    .values({ userId, day, ...add })
    .onConflictDoUpdate({
      target: [userActivityDay.userId, userActivityDay.day],
      set: {
        heartbeats: sql`${userActivityDay.heartbeats} + ${add.heartbeats}`,
        listeningSeconds: sql`${userActivityDay.listeningSeconds} + ${add.listeningSeconds}`,
        quizSubmissions: sql`${userActivityDay.quizSubmissions} + ${add.quizSubmissions}`,
        partsPassed: sql`${userActivityDay.partsPassed} + ${add.partsPassed}`,
        lastSeenAt: sql`now()`,
      },
    });
}

/** Every day row for the given users inside [from, to], oldest first. */
export async function listActivityDays(
  userIds: string[],
  from: string,
  to: string,
  tx: Tx = db(),
): Promise<UserActivityDay[]> {
  if (userIds.length === 0) return [];
  return tx
    .select()
    .from(userActivityDay)
    .where(
      and(
        inArray(userActivityDay.userId, userIds),
        gte(userActivityDay.day, from),
        lte(userActivityDay.day, to),
      ),
    )
    .orderBy(asc(userActivityDay.userId), asc(userActivityDay.day));
}
