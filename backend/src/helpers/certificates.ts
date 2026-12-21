// helpers/certificates.ts
//
// The pure half of the listening-test certificate (docs/testing-engine.md §7):
// its code, the name printed on it, and what the public check page may show.
// The writing is in db/repos/certificates.repo.ts, the issuing in
// controllers/testing.controller.ts (a pass closes into a certificate).

import { randomInt } from "node:crypto";

import type { Certificate } from "../db/schema.js";

/** No 0/O, 1/I/L: a code read off paper must not be misread. */
const ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
const GROUPS = 2;
const GROUP_LENGTH = 4;
export const CODE_PREFIX = "MLK";
export const MAX_HOLDER_NAME = 80;

/** A new code like "MLK-7Q4K-2M9X": about 8.5 × 10^11 possibilities, so not guessable. */
export function newCertificateCode(): string {
  const groups = Array.from({ length: GROUPS }, () =>
    Array.from({ length: GROUP_LENGTH }, () => ALPHABET[randomInt(ALPHABET.length)]).join(""),
  );
  return [CODE_PREFIX, ...groups].join("-");
}

/**
 * A code as typed or pasted, made canonical: upper case, spaces and
 * missing dashes forgiven. Null when it cannot be a certificate code.
 */
export function readCertificateCode(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const compact = raw.toUpperCase().replace(/[\s-]/g, "");
  const body = compact.startsWith(CODE_PREFIX) ? compact.slice(CODE_PREFIX.length) : compact;
  if (body.length !== GROUPS * GROUP_LENGTH) return null;
  if (![...body].every((ch) => ALPHABET.includes(ch))) return null;
  const groups: string[] = [];
  for (let i = 0; i < body.length; i += GROUP_LENGTH) groups.push(body.slice(i, i + GROUP_LENGTH));
  return [CODE_PREFIX, ...groups].join("-");
}

/**
 * The name to print, cleaned: single spaces, no control characters, at most
 * MAX_HOLDER_NAME characters, and at least one letter.
 */
export function readHolderName(raw: unknown): { ok: true; name: string } | { ok: false; error: string } {
  if (typeof raw !== "string") return { ok: false, error: "name must be text." };
  const name = raw
    .replace(/[\p{Cc}\p{Cf}]/gu, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!/\p{L}/u.test(name)) return { ok: false, error: "The name needs at least one letter." };
  if (name.length > MAX_HOLDER_NAME) return { ok: false, error: `The name is at most ${MAX_HOLDER_NAME} characters.` };
  return { ok: true, name };
}

/**
 * What anyone with the code may see. Deliberately no user id, username or
 * email: the certificate shows only what its holder chose to print.
 * `mine` is true when the person asking holds it (they may set the name).
 */
export function publicCertificate(row: Certificate, { mine = false }: { mine?: boolean } = {}) {
  return {
    code: row.code,
    level: row.level,
    holderName: row.holderName,
    score: row.score,
    maxScore: row.maxScore,
    percent: row.percent,
    issuedAt: row.issuedAt,
    updatedAt: row.updatedAt,
    valid: row.revokedAt === null,
    revokedAt: row.revokedAt,
    mine,
  };
}
