// db/repos/certificates.repo.ts
//
// Listening-test certificates (docs/testing-engine.md §7). One per student
// and level; a better pass updates it and keeps its code. The rules are in
// helpers/certificates.ts.

import { and, desc, eq, isNotNull, isNull, sql } from "drizzle-orm";

import { db } from "../client.js";
import { newId } from "../ids.js";
import { certificate } from "../schema.js";
import type { Tx } from "../client.js";
import type { Certificate } from "../schema.js";

export async function findByCode(code: string, tx: Tx = db()): Promise<Certificate | null> {
  const [row] = await tx.select().from(certificate).where(eq(certificate.code, code)).limit(1);
  return row ?? null;
}

export async function forUser(userId: string, tx: Tx = db()): Promise<Certificate[]> {
  return tx.select().from(certificate).where(eq(certificate.userId, userId)).orderBy(certificate.level);
}

/** The name the student last chose to print, to offer on a new certificate. */
async function lastHolderName(userId: string, tx: Tx): Promise<string | null> {
  const [row] = await tx
    .select({ name: certificate.holderName })
    .from(certificate)
    .where(and(eq(certificate.userId, userId), isNotNull(certificate.holderName)))
    .orderBy(desc(certificate.updatedAt))
    .limit(1);
  return row?.name ?? null;
}

const isCodeClash = (error: unknown) =>
  typeof error === "object" &&
  error !== null &&
  (error as { code?: string; constraint_name?: string; constraint?: string }).code === "23505" &&
  /certificate_code_key/.test(JSON.stringify(error));

/**
 * Records a pass. The first pass at a level issues a certificate (printing
 * the name the student gave before, if any); a later, better pass moves the
 * same certificate to it, keeping the code. A pass no better than the one
 * shown changes nothing. Returns the certificate as it stands.
 *
 * Call it inside the transaction that closes the attempt, so a pass and its
 * certificate land together. `makeCode` is helpers/certificates.ts's
 * newCertificateCode (passed in: repos import no JS helpers).
 */
export async function recordPass(
  pass: { userId: string; level: string; attemptId: string; score: number; maxScore: number; percent: number },
  makeCode: () => string,
  tx: Tx,
): Promise<Certificate> {
  const now = new Date();
  const holderName = await lastHolderName(pass.userId, tx);
  // A clash of two random codes is about one in a trillion; try again rather than fail.
  for (let tries = 0; ; tries++) {
    try {
      const [row] = await tx
        .insert(certificate)
        .values({ id: newId(), code: makeCode(), holderName, issuedAt: now, updatedAt: now, ...pass })
        .onConflictDoUpdate({
          target: [certificate.userId, certificate.level],
          set: {
            attemptId: pass.attemptId,
            score: pass.score,
            maxScore: pass.maxScore,
            percent: pass.percent,
            updatedAt: now,
          },
          setWhere: sql`excluded.percent > ${certificate.percent}`,
        })
        .returning();
      // No row: the existing certificate is at least as good and stays as it was.
      return row ?? (await findForUserLevel(pass.userId, pass.level, tx))!;
    } catch (error) {
      if (tries < 3 && isCodeClash(error)) continue;
      throw error;
    }
  }
}

async function findForUserLevel(userId: string, level: string, tx: Tx): Promise<Certificate | null> {
  const [row] = await tx
    .select()
    .from(certificate)
    .where(and(eq(certificate.userId, userId), eq(certificate.level, level)))
    .limit(1);
  return row ?? null;
}

/**
 * Sets the printed name on every certificate the student holds, so all of
 * theirs read the same. Null when the code is not theirs.
 */
export async function setHolderName(
  code: string,
  userId: string,
  name: string,
  tx: Tx = db(),
): Promise<Certificate | null> {
  const mine = await tx
    .select({ id: certificate.id })
    .from(certificate)
    .where(and(eq(certificate.code, code), eq(certificate.userId, userId)))
    .limit(1);
  if (mine.length === 0) return null;
  await tx
    .update(certificate)
    .set({ holderName: name, updatedAt: new Date() })
    .where(eq(certificate.userId, userId));
  return findByCode(code, tx);
}

/** Withdraws a certificate (an admin's call). Null if there is no such certificate or it was already revoked. */
export async function revoke(
  code: string,
  adminName: string,
  reason: string,
  tx: Tx = db(),
): Promise<Certificate | null> {
  const [row] = await tx
    .update(certificate)
    .set({ revokedAt: new Date(), revokedBy: adminName, revokedReason: reason })
    .where(and(eq(certificate.code, code), isNull(certificate.revokedAt)))
    .returning();
  return row ?? null;
}
