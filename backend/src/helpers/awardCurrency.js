// helpers/awardCurrency.js
import { wallet } from "../db/index.js";

/**
 * Increments a user's wallet balances and returns the updated wallet.
 * Server-authoritative — callers must compute amounts themselves and never
 * forward a client-supplied reward amount directly.
 *
 * One UPDATE for all balances (db/repos/wallet.repo.ts award), so a payout
 * touching two currencies cannot half-land. Learning pays milk (bitAward);
 * a few bigger achievements pay cream (config/currency.js CREAM_REWARDS).
 * Each credit is a fresh batch that goes stale after its shelf life.
 *
 * @param {string} userId
 * @param {{ bitAward?: number, cream?: number }} amounts
 * @param {object} [tx] an open transaction, when this is one step of several
 * @returns {Promise<{bitAward: number, cream: number} | null>}
 */
export async function awardCurrency(userId, { bitAward = 0, cream = 0 } = {}, tx) {
  if (!bitAward && !cream) return null;
  return wallet.award(userId, { bitAward, cream }, tx);
}
