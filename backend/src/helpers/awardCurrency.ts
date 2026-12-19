// helpers/awardCurrency.ts
import { wallet } from "../db/index.js";
import type { Tx } from "../db/index.js";
import type { Wallet } from "../db/repos/wallet.repo.js";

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
 * Pass `tx` when this is one step of several.
 */
export async function awardCurrency(
  userId: string,
  { bitAward = 0, cream = 0 }: Partial<Wallet> = {},
  tx?: Tx,
): Promise<Wallet | null> {
  if (!bitAward && !cream) return null;
  return wallet.award(userId, { bitAward, cream }, tx);
}
