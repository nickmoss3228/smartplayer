// helpers/economyStore.ts
//
// The economy in force: what the admin panel saved, or the defaults. Cached
// like helpers/catalogStore.ts, because every finished sentence needs it and it
// changes when an admin presses Save. A failed read falls back to the numbers
// last seen (or the defaults) and is not cached.

import { EconomySchema } from "../api/economy.js";
import { DEFAULT_ECONOMY, type Economy } from "../api/economyMath.js";
import { experience } from "../db/index.js";

const TTL_MS = 60_000;
let cached: Economy = DEFAULT_ECONOMY;
let cachedAt = 0;

export async function getEconomy(): Promise<Economy> {
  if (Date.now() - cachedAt < TTL_MS) return cached;
  try {
    const row = await experience.loadEconomy();
    // A row saved before a field existed fails the check: better the defaults
    // than an undefined amount multiplied into a payout.
    const parsed = row ? EconomySchema.safeParse(row.economy) : null;
    if (parsed && !parsed.success) console.error("[economy] saved numbers do not fit the schema; using the defaults");
    cached = parsed?.success ? parsed.data : DEFAULT_ECONOMY;
    cachedAt = Date.now();
  } catch (err) {
    console.error("[economy] could not read the saved numbers:", (err as Error)?.message ?? err);
  }
  return cached;
}

/** Call after a save, so the next event is paid by the new numbers. */
export function invalidateEconomy(): void {
  cachedAt = 0;
}
