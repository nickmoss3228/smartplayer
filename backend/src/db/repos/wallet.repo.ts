// db/repos/wallet.repo.ts
//
// In-app currency: milk (bitAward, the historical name of its column) and
// cream. Both go stale (config/currency.js SHELF_LIFE_DAYS), so every credit is
// a dated batch in wallet_lot, and the balance columns on users are the sum of
// a learner's batches. Ice cream is not kept at all: it is bought with cream
// and eaten at once (controllers/house.controller.js).
//
// ── The one idiom that must survive ────────────────────────────────────────
//
// The balance check and the decrement are a SINGLE conditional write, so two
// rapid purchases cannot both read a stale balance and both succeed:
//
//   UPDATE users SET bit_award = bit_award - n
//    WHERE id = $1 AND bit_award >= n
//    RETURNING ...
//
// Zero rows back means insufficient funds. The guard is part of the write, not
// a step before it — do not "simplify" this into a SELECT then an UPDATE. The
// CHECK (bit_award >= 0) in the schema backs it up.
//
// ── Batches ────────────────────────────────────────────────────────────────
//
// Every write here runs in one transaction (the caller's, or one of its own)
// and touches the users row BEFORE wallet_lot, always in that order, so two
// writers wait on the users row lock instead of deadlocking on each other:
//   - a credit adds to the column and inserts a batch that goes stale after
//     the currency's shelf life;
//   - a debit is the guarded UPDATE above, then eats the batches that go stale
//     soonest first (consumeOldest);
//   - sweep() drops the stale batches and takes them off the column. Every
//     read and every debit sweeps first, so a balance shown or spent never
//     includes stale milk. Nothing runs on a timer.

import { and, eq, gte, sql, type SQL } from "drizzle-orm";

import { SHELF_LIFE_DAYS } from "../../config/currency.js";
import { db } from "../client.js";
import { newId } from "../ids.js";
import { users, walletLot } from "../schema.js";
import type { Tx } from "../client.js";
import type { StaleSoon, Wallet } from "../../api/wallet.js";

// The balances, as every caller expects to receive them, and the next batch to
// go stale. Both are the API contract's types (api/wallet.ts): what this repo
// returns is what the wallet endpoints send.
export type { StaleSoon, Wallet };

export type Currency = keyof Wallet;

/**
 * Which column each currency lives in. A LOOKUP, not string interpolation: an
 * unknown currency name finds nothing and the caller is refused.
 */
const COLUMN = {
  bitAward: users.bitAward,
  cream: users.cream,
} as const;

const RETURNING = {
  bitAward: users.bitAward,
  cream: users.cream,
} as const;

function isCurrency(value: unknown): value is Currency {
  return typeof value === "string" && Object.hasOwn(COLUMN, value);
}

const isAmount = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n) && n > 0;

/** Run `fn` in the caller's transaction, or in a new one. */
function withTx<T>(tx: Tx | undefined, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return tx ? fn(tx) : db().transaction(fn);
}

/** Lock the learner's users row for the rest of the transaction. */
async function lockUser(userId: string, tx: Tx): Promise<boolean> {
  const rows = (await tx.execute(sql`select id from users where id = ${userId} for update`)).rows;
  return rows.length > 0;
}

/** Insert a batch of `amount` that goes stale after the currency's shelf life. */
async function addLot(userId: string, currency: Currency, amount: number, tx: Tx): Promise<void> {
  const days = SHELF_LIFE_DAYS[currency];
  await tx.insert(walletLot).values({
    id: newId(),
    userId,
    currency,
    amount,
    expiresAt: sql`now() + make_interval(days => ${days}::int)`,
  });
}

/**
 * Take `amount` out of the batches that go stale soonest. Called right after a
 * guarded debit of the column, inside the same transaction, so the users row is
 * already locked and no other writer is between the two.
 */
async function consumeOldest(userId: string, currency: Currency, amount: number, tx: Tx): Promise<void> {
  await tx.execute(sql`
    with ordered as (
      select id, amount, sum(amount) over (order by expires_at, id) as run
        from wallet_lot
       where user_id = ${userId} and currency = ${currency}
    ), take as (
      select id, amount, least(amount, ${amount}::int - (run - amount))::int as t
        from ordered
       where run - amount < ${amount}::int
    ), gone as (
      delete from wallet_lot w using take
       where w.id = take.id and take.t >= take.amount
    )
    update wallet_lot w set amount = w.amount - take.t
      from take
     where w.id = take.id and take.t < take.amount`);
}

/**
 * Drop the batches that have gone stale and take them off the balances.
 * Returns how much of each went stale now (zeros when nothing did).
 */
export async function sweep(userId: string, tx?: Tx): Promise<Wallet> {
  const none = { bitAward: 0, cream: 0 };
  const conn = tx ?? db();
  // the common case, nothing stale, costs one indexed read and takes no lock
  const due = (
    await conn.execute(sql`select 1 from wallet_lot where user_id = ${userId} and expires_at <= now() limit 1`)
  ).rows;
  if (due.length === 0) return none;

  return withTx(tx, async (t) => {
    if (!(await lockUser(userId, t))) return none;
    const gone = (
      await t.execute(sql`
        delete from wallet_lot where user_id = ${userId} and expires_at <= now()
        returning currency, amount`)
    ).rows as { currency: string; amount: number }[];
    const stale = { ...none };
    for (const r of gone) if (isCurrency(r.currency)) stale[r.currency] += Number(r.amount);
    if (stale.bitAward || stale.cream) {
      await t
        .update(users)
        .set({
          bitAward: sql`greatest(${users.bitAward} - ${stale.bitAward}::int, 0)`,
          cream: sql`greatest(${users.cream} - ${stale.cream}::int, 0)`,
        })
        .where(eq(users.id, userId));
    }
    return stale;
  });
}

/** Current balances (stale batches swept first), or null if the user is gone. */
export async function get(userId: string, tx?: Tx): Promise<Wallet | null> {
  await sweep(userId, tx);
  const [row] = await (tx ?? db()).select(RETURNING).from(users).where(eq(users.id, userId));
  return row ?? null;
}

// When the next milk and the next cream go stale: the soonest Moscow day, and
// how much goes then (StaleSoon, from api/wallet.ts).
export async function nextStale(
  userId: string,
  tx?: Tx,
): Promise<Record<Currency, StaleSoon | null>> {
  const rows = (
    await (tx ?? db()).execute(sql`
      select distinct on (currency) currency, day, total, first_at from (
        select currency,
               (expires_at at time zone 'Europe/Moscow')::date as day,
               sum(amount)::int as total,
               min(expires_at) as first_at
          from wallet_lot
         where user_id = ${userId} and expires_at > now()
         group by currency, day
      ) d
      order by currency, day`)
  ).rows as { currency: string; total: number; first_at: string | Date }[];
  const out: Record<Currency, StaleSoon | null> = { bitAward: null, cream: null };
  for (const r of rows) {
    if (!isCurrency(r.currency)) continue;
    out[r.currency] = { amount: Number(r.total), expiresAt: new Date(r.first_at).toISOString() };
  }
  return out;
}

/**
 * Atomically debit one balance, oldest batches first, refusing if there is
 * not enough.
 *
 * @returns the updated wallet, or `null` when the balance was too low — which
 *   callers must treat as "declined", not "error".
 */
export async function spendFrom(
  userId: string,
  currency: Currency,
  amount: number,
  tx?: Tx,
): Promise<Wallet | null> {
  if (!isCurrency(currency) || !isAmount(amount)) return null;
  return withTx(tx, async (t) => {
    await sweep(userId, t);
    const column = COLUMN[currency];
    const [row] = await t
      .update(users)
      .set({ [currency]: sql`${column} - ${amount}` })
      // THE GUARD, and it is part of the write.
      .where(and(eq(users.id, userId), gte(column, amount)))
      .returning(RETURNING);
    if (!row) return null;
    await consumeOldest(userId, currency, amount, t);
    return row;
  });
}

/** The milk-only shorthand its existing callers expect. */
export async function spend(userId: string, amount: number, tx?: Tx): Promise<Wallet | null> {
  return spendFrom(userId, "bitAward", amount, tx);
}

/** Put an amount back, as a fresh batch. */
export async function grantFrom(
  userId: string,
  currency: Currency,
  amount: number,
  tx?: Tx,
): Promise<Wallet | null> {
  if (!isCurrency(currency) || !isAmount(amount)) return null;
  return award(userId, { [currency]: amount }, tx);
}

/**
 * Credit several balances at once — the awardCurrency() path. Each credit is a
 * fresh batch with its currency's full shelf life.
 */
export async function award(userId: string, amounts: Partial<Wallet>, tx?: Tx): Promise<Wallet | null> {
  const credits = Object.entries(amounts).filter(
    (e): e is [Currency, number] => isCurrency(e[0]) && isAmount(e[1]),
  );
  // Nothing to add is not an error — recordPhraseRepeat calls this with 0 for
  // a 1x repeat — so return the current state rather than a misleading null.
  if (credits.length === 0) return get(userId, tx);

  return withTx(tx, async (t) => {
    await sweep(userId, t); // so the balance handed back never counts stale milk
    const set: Record<string, SQL> = {};
    for (const [currency, amount] of credits) set[currency] = sql`${COLUMN[currency]} + ${amount}`;
    const [row] = await t.update(users).set(set).where(eq(users.id, userId)).returning(RETURNING);
    if (!row) return null;
    for (const [currency, amount] of credits) await addLot(userId, currency, amount, t);
    return row;
  });
}

/**
 * Trade balances: take `cost` (oldest batches first), add `gain` as fresh
 * batches, refusing unless every balance in `cost` covers its part. Churning
 * milk into cream is this. Same contract as spendFrom: null means declined.
 */
export async function exchange(
  userId: string,
  cost: Partial<Wallet>,
  gain: Partial<Wallet>,
  tx?: Tx,
): Promise<Wallet | null> {
  const costs = Object.entries(cost);
  const gains = Object.entries(gain);
  if (costs.length === 0) return null;
  for (const [c, n] of [...costs, ...gains]) if (!isCurrency(c) || !isAmount(n)) return null;

  return withTx(tx, async (t) => {
    await sweep(userId, t);
    const delta = new Map<Currency, number>();
    const guards: SQL[] = [];
    for (const [c, n] of costs as [Currency, number][]) {
      delta.set(c, (delta.get(c) ?? 0) - n);
      guards.push(gte(COLUMN[c], n) as SQL);
    }
    for (const [c, n] of gains as [Currency, number][]) delta.set(c, (delta.get(c) ?? 0) + n);
    const set: Record<string, SQL> = {};
    for (const [c, d] of delta) set[c] = sql`${COLUMN[c]} + ${d}`;

    const [row] = await t
      .update(users)
      .set(set)
      .where(and(eq(users.id, userId), ...guards))
      .returning(RETURNING);
    if (!row) return null;
    for (const [c, n] of costs as [Currency, number][]) await consumeOldest(userId, c, n, t);
    for (const [c, n] of gains as [Currency, number][]) await addLot(userId, c, n, t);
    return row;
  });
}
