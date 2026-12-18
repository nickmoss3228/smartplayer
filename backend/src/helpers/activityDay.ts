// helpers/activityDay.js
//
// Best-effort recording into user_activity_day (see db/schema.ts).
//
// This is measurement, not product state: a failed write must never turn a
// heartbeat, a listening sync or a quiz completion into a 500. So the write is
// awaited (tests and the next request see it) but any error is logged and
// swallowed here.

import { activity } from "../db/index.js";
import type { ActivityIncrement } from "../db/repos/activity.repo.js";
import { moscowDay } from "./moscowDay.js";

/**
 */
export async function recordActivity(
  userId: string,
  inc: ActivityIncrement,
  at: Date = new Date(),
): Promise<void> {
  if (!userId) return;
  try {
    await activity.bumpActivityDay(String(userId), moscowDay(at), inc);
  } catch (err) {
    console.error("[activity] could not record activity day:", (err as { message?: unknown } | null)?.message ?? err);
  }
}
