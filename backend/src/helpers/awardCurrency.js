// helpers/awardCurrency.js
import { wallet } from "../db/index.js";

/**
 * Increments a user's wallet balances and returns the updated wallet.
 * Server-authoritative — callers must compute amounts themselves and never
 * forward a client-supplied reward amount directly.
 *
 * One UPDATE for all balances (db/repos/wallet.repo.ts award), so a payout
 * touching two currencies cannot half-land. Learning pays milk (bitAward);
 * cream and ice-cream are churned, not awarded, but the shape allows them.
 *
 * @param {string} userId
 * @param {{ bitAward?: number, cream?: number, iceCream?: number }} amounts
 * @param {object} [tx] an open transaction, when this is one step of several
 * @returns {Promise<{bitAward: number, cream: number, iceCream: number} | null>}
 */
export async function awardCurrency(userId, { bitAward = 0, cream = 0, iceCream = 0 } = {}, tx) {
  if (!bitAward && !cream && !iceCream) return null;
  return wallet.award(userId, { bitAward, cream, iceCream }, tx);
}
