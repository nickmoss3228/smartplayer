// controllers/testItems.controller.ts
//
// The admin panel's Test Bank: the items the listening tests are drawn from
// (docs/testing-engine.md). Admin-only; mounted at /api/admin/test-items.
//
// An item is edited only while it is a draft. An approved one may already be
// in students' tests, so it goes back to draft first (and out of new tests
// while it is there). One that was ever approved is retired, never deleted.

import crypto from "node:crypto";

import type { Request, Response } from "express";

import { isId, testItems } from "../db/index.js";
import type { TestItemPatch, TestItemStatus } from "../db/repos/testItems.repo.js";
import type { TestItem } from "../db/schema.js";
import { canMove, itemProblems, readItemPatch } from "../helpers/testItems.js";
import { signPrivateKey } from "../helpers/signedAudio.js";
import { uploadPrivateBuffer } from "../helpers/uploadToStorage.js";

/** Long enough to review an item, short enough that a copied link dies. */
const REVIEW_URL_TTL_SECONDS = 60 * 60;
const MAX_AUDIO_SECONDS = 15 * 60;
const AUDIO_TYPES: Record<string, string> = {
  "audio/mpeg": "mp3",
  "audio/mp3": "mp3",
  "audio/mp4": "m4a",
  "audio/x-m4a": "m4a",
  "audio/aac": "aac",
  "audio/ogg": "ogg",
  "audio/wav": "wav",
  "audio/x-wav": "wav",
  "audio/webm": "webm",
};

const summary = (row: TestItem) => ({
  id: row.id,
  level: row.level,
  status: row.status,
  source: row.source,
  title: row.title,
  genre: row.genre,
  topic: row.topic,
  hasAudio: Boolean(row.audioKey),
  durationSeconds: row.durationSeconds,
  taskCount: row.tasks.length,
  problemCount: itemProblems(row).length,
  approvedAt: row.approvedAt,
  approvedBy: row.approvedBy,
  createdAt: row.createdAt,
  updatedAt: row.updatedAt,
});

async function full(row: TestItem) {
  let audioUrl: string | null = null;
  if (row.audioKey) {
    try {
      audioUrl = await signPrivateKey(row.audioKey, REVIEW_URL_TTL_SECONDS);
    } catch (error) {
      console.error("[testItems] could not sign audio:", (error as Error).message);
    }
  }
  return {
    ...summary(row),
    script: row.script,
    tasks: row.tasks,
    audioUrl,
    problems: itemProblems(row),
    generator: row.generator,
    checks: row.checks,
  };
}

/** The item, or a 400/404 already sent (then null). */
async function load(req: Request, res: Response): Promise<TestItem | null> {
  const { id } = req.params;
  if (!isId(id)) {
    res.status(400).json({ error: "Malformed item id." });
    return null;
  }
  const row = await testItems.findById(id);
  if (!row) {
    res.status(404).json({ error: "No such item." });
    return null;
  }
  return row;
}

const notDraft = (res: Response, row: TestItem) =>
  res.status(409).json({ error: `The item is ${row.status}; return it to draft to change it.`, status: row.status });

export async function listTestItems(req: Request, res: Response) {
  const level = typeof req.query.level === "string" ? req.query.level : undefined;
  const status = typeof req.query.status === "string" ? req.query.status : undefined;
  const [rows, counts] = await Promise.all([testItems.list({ level, status }), testItems.counts()]);
  res.json({ items: rows.map(summary), counts });
}

export async function getTestItem(req: Request, res: Response) {
  const row = await load(req, res);
  if (row) res.json({ item: await full(row) });
}

/** How much the generator may record about itself and its checks, as JSON. */
const MAX_GENERATED_JSON = 20000;

const isPlainObject = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === "object" && !Array.isArray(value);

/**
 * The generator job's extras on a new item: `source: "generated"` with its
 * `generator` and `checks` records. Set only when the item is created; a save
 * never changes them. Null when the body is a hand-made item.
 */
function readGenerated(
  body: Record<string, unknown> | undefined,
):
  | { ok: true; fields: { source: "generated"; generator: Record<string, unknown>; checks: Record<string, unknown> } | null }
  | { ok: false; error: string } {
  if (body?.source === undefined || body.source === "manual") return { ok: true, fields: null };
  if (body.source !== "generated") return { ok: false, error: "source must be manual or generated." };
  for (const field of ["generator", "checks"]) {
    if (!isPlainObject(body[field])) return { ok: false, error: `${field} must be an object.` };
    if (JSON.stringify(body[field]).length > MAX_GENERATED_JSON) {
      return { ok: false, error: `${field} is longer than ${MAX_GENERATED_JSON} characters as JSON.` };
    }
  }
  // Both checked by the loop above.
  return { ok: true, fields: { source: "generated", generator: body.generator as Record<string, unknown>, checks: body.checks as Record<string, unknown> } };
}

export async function createTestItem(req: Request, res: Response) {
  const read = readItemPatch(req.body);
  if (!read.ok) return res.status(400).json({ error: read.error });
  if (!read.patch.level) return res.status(400).json({ error: "level is required." });
  const generated = readGenerated(req.body);
  if (!generated.ok) return res.status(400).json({ error: generated.error });
  // level was checked just above.
  const row = await testItems.create({ ...(read.patch as TestItemPatch & { level: string }), ...(generated.fields ?? {}) });
  res.status(201).json({ item: await full(row) });
}

export async function updateTestItem(req: Request, res: Response) {
  const row = await load(req, res);
  if (!row) return;
  if (row.status !== "draft") return notDraft(res, row);
  const read = readItemPatch(req.body);
  if (!read.ok) return res.status(400).json({ error: read.error });
  const saved = await testItems.updateDraft(row.id, read.patch);
  if (!saved) return res.status(409).json({ error: "The item changed status while saving; reload it." });
  res.json({ item: await full(saved) });
}

/**
 * The item's recording, as multipart `file`, with `durationSeconds` measured
 * by the browser that picked the file (the server has no audio decoder).
 */
export async function uploadTestItemAudio(req: Request, res: Response) {
  const row = await load(req, res);
  if (!row) return;
  if (row.status !== "draft") return notDraft(res, row);

  const file = req.file;
  if (!file) return res.status(400).json({ error: "Attach the recording as `file`." });
  const ext = AUDIO_TYPES[file.mimetype];
  if (!ext) return res.status(400).json({ error: `Not an audio file this bank takes (${file.mimetype}).` });
  const duration = Number(req.body?.durationSeconds);
  if (!Number.isFinite(duration) || duration <= 0 || duration > MAX_AUDIO_SECONDS) {
    return res.status(400).json({ error: `durationSeconds must be a number of seconds up to ${MAX_AUDIO_SECONDS}.` });
  }

  // A content hash in the key: a replaced recording gets a new key, so no
  // signed link or cache can serve the old one under the new item.
  const hash = crypto.createHash("sha256").update(file.buffer).digest("hex").slice(0, 12);
  const key = `testbank/${row.level}/${row.id}/${hash}.${ext}`;
  await uploadPrivateBuffer(key, file.buffer, file.mimetype);

  const saved = await testItems.setDraftAudio(row.id, key, Math.round(duration * 100) / 100);
  if (!saved) return res.status(409).json({ error: "The item changed status while uploading; reload it." });
  res.json({ item: await full(saved) });
}

export async function setTestItemStatus(req: Request, res: Response) {
  const row = await load(req, res);
  if (!row) return;
  const to = req.body?.status;
  if (!canMove(row.status, to)) {
    return res.status(409).json({ error: `An item cannot go from ${row.status} to ${to}.`, status: row.status });
  }
  if (to === "approved") {
    const problems = itemProblems(row);
    if (problems.length > 0) return res.status(422).json({ error: "The item is not ready.", problems });
  }
  const moved = await testItems.moveStatus(row.id, row.status as TestItemStatus, to, req.admin?.name ?? "admin");
  if (!moved) return res.status(409).json({ error: "The item changed status meanwhile; reload it." });
  res.json({ item: await full(moved) });
}

export async function deleteTestItem(req: Request, res: Response) {
  const row = await load(req, res);
  if (!row) return;
  if (row.status !== "draft" || row.approvedAt) {
    return res.status(409).json({ error: "Only a draft that was never approved can be deleted; retire this one." });
  }
  const deleted = await testItems.deleteNeverApproved(row.id);
  if (!deleted) return res.status(409).json({ error: "The item changed meanwhile; reload it." });
  res.status(204).end();
}
