// db/repos/house.repo.ts
//
// user_house: the penguin's house, one row per learner (see schema.ts). Every
// change goes through house.controller.js inside a transaction that first
// locks the row with `forUpdate`, so two tabs buying at once queue up instead
// of both building on a stale layout.

import { eq, sql } from "drizzle-orm";
import { db } from "../client.js";
import { userHouse } from "../schema.js";
import type { Tx } from "../client.js";
import type { Placed } from "../../api/houseShop.js";
import type { HouseEntry, UserHouse } from "../schema.js";

/** The house, locked for the rest of the transaction; made with `fresh` the first time. */
export async function loadForUpdate(
  userId: string,
  fresh: { layout: HouseEntry[]; fedThrough: string },
  tx: Tx,
): Promise<UserHouse> {
  await tx
    .insert(userHouse)
    .values({ userId, layout: fresh.layout, fedThrough: fresh.fedThrough })
    .onConflictDoNothing({ target: userHouse.userId });
  const [row] = await tx.select().from(userHouse).where(eq(userHouse.userId, userId)).for("update");
  if (!row) throw new Error(`user_house row missing right after insert for ${userId}`);
  return row;
}

export async function save(
  userId: string,
  patch: { layout?: HouseEntry[]; fedThrough?: string; warmThrough?: string; treatDay?: string; roomLook?: string; ownedItemIds?: string[]; placed?: Placed },
  tx: Tx = db(),
): Promise<void> {
  await tx
    .update(userHouse)
    .set({ ...patch, updatedAt: sql`now()` })
    .where(eq(userHouse.userId, userId));
}
