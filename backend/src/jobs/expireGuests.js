// Deletes throwaway tester accounts once they are older than
// config.guestLogin.ttlHours. See controllers/guest.controller.js.
//
// Everything a tester made goes with the user row by ON DELETE CASCADE
// (progress, wallet, penguin, house, sessions, entitlements), except payments:
// payment.user_id is RESTRICT on purpose, so the ledger is never swept away by
// an account deletion. On staging those are fake-driver payments for accounts
// that never existed outside a test, so they are removed first, in the same
// transaction.

import { sql } from "drizzle-orm";
import { db } from "../db/index.js";
import { config } from "../config/env.js";
import { GUEST_USERNAME_PREFIX } from "../controllers/guest.controller.js";

const HOUR = 60 * 60 * 1000;
export const EXPIRE_GUESTS_INTERVAL_MS = HOUR;

/** Deletes expired testers now; resolves to how many accounts went. */
export async function expireGuests({ ttlHours = config.guestLogin.ttlHours } = {}) {
  const prefix = `${GUEST_USERNAME_PREFIX.replace(/([\\%_])/g, "\\$1")}%`;
  return db().transaction(async (tx) => {
    const expired = sql`SELECT id FROM users
      WHERE username LIKE ${prefix}
        AND created_at < now() - make_interval(hours => ${ttlHours})`;
    await tx.execute(sql`DELETE FROM payment WHERE user_id IN (${expired})`);
    const result = await tx.execute(sql`DELETE FROM users WHERE id IN (${expired})`);
    return result.rowCount ?? 0;
  });
}

/** Started by server.js when guest login is on; returns the timer, or null. */
export function startGuestExpiry() {
  if (!config.guestLogin.enabled) return null;
  const run = () =>
    expireGuests()
      .then((count) => {
        if (count) console.log(`[guests] deleted ${count} expired tester account(s)`);
      })
      .catch((error) => console.error("[guests] cleanup failed:", error.message));
  run();
  const timer = setInterval(run, EXPIRE_GUESTS_INTERVAL_MS);
  timer.unref?.();
  return timer;
}
