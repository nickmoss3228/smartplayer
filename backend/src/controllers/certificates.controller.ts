// controllers/certificates.controller.ts
//
// Listening-test certificates (docs/testing-engine.md §7):
//   GET  /api/certificates/mine           the student's own
//   GET  /api/certificates/:code          public: anyone with the code can check it
//   PUT  /api/certificates/:code/name     the holder sets the name to print
//   POST /api/admin/certificates/:code/revoke   an admin withdraws one
// Issuing happens when a passed test closes (controllers/testing.controller.ts).

import type { Request, Response } from "express";

import { certificates } from "../db/index.js";
import { publicCertificate, readCertificateCode, readHolderName } from "../helpers/certificates.js";
import type { AuthedRequest } from "../types/express.js";

const MAX_REASON = 500;

export async function getMyCertificates(req: AuthedRequest, res: Response) {
  const rows = await certificates.forUser(String(req.user._id));
  res.json({ certificates: rows.map((row) => publicCertificate(row, { mine: true })) });
}

/** Public. Signed in (optionalAuth), the holder also learns it is theirs. */
export async function getCertificate(req: Request, res: Response) {
  const code = readCertificateCode(req.params.code);
  const row = code ? await certificates.findByCode(code) : null;
  if (!row) return res.status(404).json({ error: "No certificate with this code." });
  const mine = Boolean(req.user) && String(req.user!._id) === row.userId;
  res.json({ certificate: publicCertificate(row, { mine }) });
}

/** The holder's printed name; set on all their certificates at once, so they match. */
export async function setCertificateName(req: AuthedRequest, res: Response) {
  const code = readCertificateCode(req.params.code);
  if (!code) return res.status(404).json({ error: "No certificate with this code." });
  const name = readHolderName(req.body?.name);
  if (!name.ok) return res.status(400).json({ error: name.error });
  const row = await certificates.setHolderName(code, String(req.user._id), name.name);
  // Someone else's code answers like a missing one: no hint that it exists.
  if (!row) return res.status(404).json({ error: "No certificate with this code." });
  res.json({ certificate: publicCertificate(row, { mine: true }) });
}

export async function revokeCertificate(req: Request, res: Response) {
  const code = readCertificateCode(req.params.code);
  const reason = typeof req.body?.reason === "string" ? req.body.reason.trim() : "";
  if (!reason || reason.length > MAX_REASON) {
    return res.status(400).json({ error: `A reason of 1–${MAX_REASON} characters is required.` });
  }
  if (!code || !(await certificates.findByCode(code))) return res.status(404).json({ error: "No certificate with this code." });
  const row = await certificates.revoke(code, req.admin!.name, reason);
  if (!row) return res.status(409).json({ error: "This certificate is already revoked." });
  res.json({ certificate: publicCertificate(row) });
}
