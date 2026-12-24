// controllers/story.controller.ts
// Admin Story Builder (create/edit/publish DB-backed stories) plus the one
// public endpoint the player fetches a published story from. See
// helpers/storyLookup.js for how DB stories are merged with the legacy
// static-file stories at read time.
//
// Every edit goes through stories.mutateStory: load, change, write, in one
// transaction holding the story row. That is the Postgres equivalent of the
// find/mutate/save() these handlers were written around, with the lock added so
// two Builder tabs saving different parts cannot overwrite each other.
import crypto from "node:crypto";
import type { Request, Response } from "express";
import { stories as storiesRepo, progress as progressRepo } from "../db/index.js";
import type { StoryJson, StoryMutationResult } from "../db/repos/stories.repo.js";
import type { StoryDifficulty } from "../config/storyRegistry.js";
import { restoreMarkersIntoParts } from "../helpers/markerRestore.js";
import { uploadBuffer } from "../helpers/uploadToStorage.js";
import { storyRegistry } from "../config/storyRegistry.js";
import { getQuizPartsForImport, resolveQuizAudioPath } from "../config/quizData.js";
import {
  accessFor,
  isPartVisible,
  isPreviewPart,
  storyKey,
} from "../config/entitlements.js";
import { getCatalog, invalidateCatalog } from "../helpers/catalogStore.js";
import { config } from "../config/env.js";
import { signAudioUrl } from "../helpers/signedAudio.js";
import { makeSlowCopies, SlowCopyError } from "../services/slowCopies.js";
import { buildTextShape, cleanTranscript, describeMatches, markWords } from "../helpers/textShape.js";
import type {
  HandoutRefusal,
  PartHandout,
  PublishedStoriesResponse,
  PublishedStory,
  PublishedStoryListItem,
  PublishedQuizQuestion,
  PublishedStoryPart,
  PublishedVocabEntry,
} from "../api/story.js";

// The story as mutateStory hands it to a mutation: parts always present.
type StoryDoc = Parameters<Parameters<typeof storiesRepo.mutateStory>[1]>[0];
type PartDoc = StoryDoc["parts"][number];
// What every handler's `{ halt }` carries; mutateStory types it as unknown.
type Halt = { status: number; body: unknown };

const MAX_PARTS = 20;
const MAX_QUIZ_QUESTIONS = 10;

// Keeps only the two locales the app ships and coerces to strings, so a
// malformed payload cannot write arbitrary keys into the story.
function sanitizeLocalized(localized: any) {
  const pick = (obj: any) => ({
    en: typeof obj?.en === "string" ? obj.en.trim() : "",
    ru: typeof obj?.ru === "string" ? obj.ru.trim() : "",
  });
  return { title: pick(localized?.title), description: pick(localized?.description) };
}

function buildEmptyParts(totalParts: number) {
  return Array.from({ length: totalParts }, (_, i) => ({ partNumber: i + 1 }));
}

/** Answer a mutateStory result: 404 for no story, the halt's own response, or `onSaved`. */
function sendMutation(
  res: Response,
  result: { story: StoryJson } | { halt: unknown } | null,
  onSaved: (story: StoryJson) => unknown,
) {
  if (!result) return res.status(404).json({ error: "Story not found." });
  if ("halt" in result) return res.status((result.halt as Halt).status).json((result.halt as Halt).body);
  return onSaved(result.story);
}

/** mutateStory scoped to one part, refusing with 404 when the part is missing. */
function mutatePart(
  req: Request,
  apply: (part: PartDoc, story: StoryDoc) => StoryMutationResult | Promise<StoryMutationResult>,
) {
  const partNumber = Number(req.params.partNumber);
  return storiesRepo.mutateStory(req.params.id, (story) => {
    const part = story.parts.find((p) => p.partNumber === partNumber);
    if (!part) return { halt: { status: 404, body: { error: "Part not found." } } };
    return apply(part, story);
  });
}

const savedPart = (story: StoryJson, req: Request) =>
  story.parts!.find((p) => p.partNumber === Number(req.params.partNumber));

// ─── Admin: create/list/fetch/delete ───────────────────────────────────────

// POST /api/admin/stories
export async function createStory(req: Request, res: Response) {
  try {
    const { difficulty, storyId, storyName, description, characterIcon, localized, totalParts } = req.body;

    if (!["easy", "medium", "hard"].includes(difficulty)) {
      return res.status(400).json({ error: "Invalid difficulty." });
    }
    if (typeof storyId !== "string" || typeof storyName !== "string" || !storyId.trim() || !storyName.trim()) {
      return res.status(400).json({ error: "storyId and storyName are required." });
    }
    const parts = Number(totalParts);
    if (!Number.isInteger(parts) || parts < 1 || parts > MAX_PARTS) {
      return res.status(400).json({ error: `totalParts must be between 1 and ${MAX_PARTS}.` });
    }

    const existing = await storiesRepo.findByIdentity(difficulty, storyId.trim());
    if (existing) {
      return res.status(409).json({ error: "A story with that id already exists for this difficulty." });
    }

    const staticMeta = (storyRegistry[difficulty as StoryDifficulty] ?? []).find((s) => s.storyId === storyId.trim());
    if (staticMeta) {
      return res.status(409).json({
        error: "This id belongs to a built-in story — use Import instead of creating a new one.",
      });
    }

    // Same rescue as importStory: recreating a story under an id that once had
    // markers gets them back rather than starting from a blank waveform.
    const remembered = await storiesRepo.recallMarkers(difficulty, storyId.trim());
    const story = await storiesRepo.createStoryWithParts({
      difficulty,
      storyId: storyId.trim(),
      storyName: storyName.trim(),
      description: description?.trim() ?? "",
      characterIcon: characterIcon?.trim() || "📖",
      // What students read, per locale — asked for up front so a new story
      // never reaches the shelf showing its admin-facing storyName instead.
      localized: sanitizeLocalized(localized),
      totalParts: parts,
      parts: buildEmptyParts(parts).map((part) => ({
        ...part,
        timeMarkers: remembered[part.partNumber] ?? [],
      })),
    });
    invalidateCatalog();

    res.status(201).json({ story });
  } catch (error) {
    console.error("createStory error:", error);
    res.status(500).json({ error: "Failed to create story." });
  }
}

// GET /api/admin/stories/quiz-source/:difficulty/:storyId
// Admin-only — returns the raw static quizData.js slice for a built-in story,
// INCLUDING correctAnswer (unlike the public quiz endpoints). Used solely by
// the frontend's "Import built-in stories" flow to assemble a full import
// payload, since the frontend never otherwise sees the answer key.
export async function getStaticQuizSource(req: Request, res: Response) {
  const { difficulty, storyId } = req.params as { difficulty: string; storyId: string };
  // getQuizPartsForImport, not a raw quizData slice: audio paths are stored
  // bucket-relative and only become URLs for THIS environment when resolved.
  res.json({ parts: getQuizPartsForImport(difficulty, storyId) });
}

// POST /api/admin/stories/import
// Imports a built-in story's full content (assembled by the frontend from
// audioDataByDifficulty.ts/Vocabulary.ts/quizData.js — see storyBuilder plan)
// into a new story. Always created as a draft (published: false) so it can't
// affect players until the admin reviews it and explicitly publishes — unlike
// createStory, matching a static storyId is expected here, not rejected.
export async function importStory(req: Request, res: Response) {
  try {
    const { difficulty, storyId, storyName, description, characterIcon, category, coverUrl, localized, totalParts, parts } = req.body;

    if (!["easy", "medium", "hard"].includes(difficulty)) {
      return res.status(400).json({ error: "Invalid difficulty." });
    }
    if (typeof storyId !== "string" || typeof storyName !== "string" || !storyId.trim() || !storyName.trim()) {
      return res.status(400).json({ error: "storyId and storyName are required." });
    }
    const partsCount = Number(totalParts);
    if (!Number.isInteger(partsCount) || partsCount < 1 || partsCount > MAX_PARTS) {
      return res.status(400).json({ error: `totalParts must be between 1 and ${MAX_PARTS}.` });
    }
    if (!Array.isArray(parts) || parts.length !== partsCount) {
      return res.status(400).json({ error: "parts must be an array matching totalParts." });
    }

    const existing = await storiesRepo.findByIdentity(difficulty, storyId.trim());
    if (existing) {
      return res.status(409).json({ error: "This story has already been imported." });
    }

    for (const part of parts) {
      if (!Number.isInteger(part.partNumber)) {
        return res.status(400).json({ error: "Every part needs a partNumber." });
      }
      const markerError = validateMarkerList(part.timeMarkers ?? []);
      if (markerError) return res.status(400).json({ error: `Part ${part.partNumber} markers: ${markerError}.` });
      const vocabError = validateVocabList(part.vocabulary ?? []);
      if (vocabError) return res.status(400).json({ error: `Part ${part.partNumber} vocabulary: ${vocabError}.` });
      const phrasalError = validateVocabList(part.phrasalVerbs ?? []);
      if (phrasalError) return res.status(400).json({ error: `Part ${part.partNumber} phrasal verbs: ${phrasalError}.` });
      const quizError = validateQuizList(part.quiz ?? []);
      if (quizError) return res.status(400).json({ error: `Part ${part.partNumber} quiz: ${quizError}.` });
      const introError = validatePartIntro(part.intro ?? null);
      if (introError) return res.status(400).json({ error: `Part ${part.partNumber} preview card: ${introError}.` });
    }

    // Restore markers this story had before it was last deleted.
    //
    // Only ever FILLS A GAP: a part that arrives with markers keeps them, so
    // the static repo files (src/modules/audiodata/markers/*.json) still win
    // when they have an opinion, and nothing the caller sent is overwritten.
    // A part that arrives empty means "no opinion", which is exactly the case
    // where the remembered copy is the best answer available — and it is the
    // case that used to silently discard hours of work.
    const remembered = await storiesRepo.recallMarkers(difficulty, storyId.trim());
    const { parts: partsWithMarkers, restoredCount: restoredParts } = restoreMarkersIntoParts(
      parts,
      remembered,
    );

    const story = await storiesRepo.createStoryWithParts({
      difficulty,
      storyId: storyId.trim(),
      storyName: storyName.trim(),
      description: description?.trim() ?? "",
      characterIcon: characterIcon?.trim() || "📖",
      // Carried from the static entry so an imported story keeps its shelf and
      // its card art. Without these the DB copy replaces the built-in one and
      // both are silently lost the moment it is published.
      category: category === "news" || category === "general" ? category : null,
      coverUrl: typeof coverUrl === "string" && coverUrl.trim() ? coverUrl.trim() : null,
      localized: sanitizeLocalized(localized),
      totalParts: partsCount,
      published: false,
      parts: partsWithMarkers,
    });
    invalidateCatalog();

    res.status(201).json({ story, markersRestoredForParts: restoredParts });
  } catch (error) {
    console.error("importStory error:", error);
    res.status(500).json({ error: "Failed to import story." });
  }
}

// GET /api/admin/stories?difficulty=
export async function listStories(req: Request, res: Response) {
  try {
    const { difficulty } = req.query;
    const stories = await storiesRepo.listStoryJson({
      difficulty: typeof difficulty === "string" && difficulty ? difficulty : undefined,
    });
    res.json({ stories });
  } catch (error) {
    console.error("listStories error:", error);
    res.status(500).json({ error: "Failed to load stories." });
  }
}

// GET /api/admin/stories/:id
export async function getStory(req: Request, res: Response) {
  try {
    const story = await storiesRepo.loadStoryJson(req.params.id);
    if (!story) return res.status(404).json({ error: "Story not found." });
    res.json({ story });
  } catch (error) {
    console.error("getStory error:", error);
    res.status(500).json({ error: "Failed to load story." });
  }
}

// PATCH /api/admin/stories/:id  { storyName?, description?, characterIcon? }
// Deliberately doesn't allow changing difficulty/storyId/totalParts here —
// those are identity/structural fields tied to lookups (storyLookup.js),
// public URLs, and the static-registry collision check; changing them after
// creation would orphan progress/quiz data keyed by the old values.
export async function updateStoryMeta(req: Request, res: Response) {
  try {
    const {
      storyName,
      description,
      characterIcon,
      category,
      localized,
      // Catalog. These decide what a customer is charged, so each is validated
      // here rather than trusted — the story table is the paywall's only input.
      character,
      paid,
      ready,
      priceMinor,
      freeParts,
      previewSeconds,
    } = req.body;

    if (storyName !== undefined && !storyName.trim()) {
      return res.status(400).json({ error: "storyName can't be empty." });
    }
    if (category !== undefined && !["general", "news", null].includes(category)) {
      return res.status(400).json({ error: "category must be general, news, or null." });
    }
    for (const [name, value] of [
      ["paid", paid],
      ["ready", ready],
    ]) {
      if (value !== undefined && typeof value !== "boolean") {
        return res.status(400).json({ error: `${name} must be true or false.` });
      }
    }
    // null is meaningful on all three — "derive it" — so it is allowed through
    // and only non-null values are range-checked.
    for (const [name, value, min] of [
      ["priceMinor", priceMinor, 0],
      ["freeParts", freeParts, 0],
      ["previewSeconds", previewSeconds, 1],
    ]) {
      if (value === undefined || value === null) continue;
      if (!Number.isInteger(value) || value < min) {
        return res.status(400).json({ error: `${name} must be a whole number of at least ${min}.` });
      }
    }

    const result = await storiesRepo.mutateStory(req.params.id, (story) => {
      if (freeParts !== undefined && freeParts !== null && freeParts > story.totalParts) {
        return {
          halt: {
            status: 400,
            body: { error: `freeParts cannot exceed the story's ${story.totalParts} parts.` },
          },
        };
      }
      if (storyName !== undefined) story.storyName = storyName.trim();
      if (description !== undefined) story.description = description.trim();
      if (characterIcon !== undefined) story.characterIcon = characterIcon.trim() || "📖";
      if (category !== undefined) story.category = category;
      if (localized !== undefined) story.localized = sanitizeLocalized(localized);
      if (character !== undefined) story.character = String(character ?? "").trim();
      if (paid !== undefined) story.paid = paid;
      if (ready !== undefined) story.ready = ready;
      if (priceMinor !== undefined) story.priceMinor = priceMinor;
      if (freeParts !== undefined) story.freeParts = freeParts;
      if (previewSeconds !== undefined) story.previewSeconds = previewSeconds;
    });

    invalidateCatalog();
    sendMutation(res, result, (story) => res.json({ story }));
  } catch (error) {
    console.error("updateStoryMeta error:", error);
    res.status(500).json({ error: "Failed to update story." });
  }
}

// POST /api/admin/stories/:id/parts — appends one empty part (e.g. a "part
// 3" alongside an existing "part 1"/"part 2") and bumps totalParts to match.
export async function addPart(req: Request, res: Response) {
  try {
    const result = await storiesRepo.mutateStory(req.params.id, (story) => {
      if (story.parts.length >= MAX_PARTS) {
        return { halt: { status: 400, body: { error: `A story can have at most ${MAX_PARTS} parts.` } } };
      }
      const nextPartNumber = story.parts.reduce((max, p) => Math.max(max, p.partNumber), 0) + 1;
      story.parts.push({ partNumber: nextPartNumber } as PartDoc);
      story.totalParts = story.parts.length;
    });

    invalidateCatalog();
    sendMutation(res, result, (story) => res.status(201).json({ story }));
  } catch (error) {
    console.error("addPart error:", error);
    res.status(500).json({ error: "Failed to add part." });
  }
}

// DELETE /api/admin/stories/:id
export async function deleteStory(req: Request, res: Response) {
  try {
    // Snapshot the markers before the story goes. saveMarkers already mirrors
    // them as they're placed, so this is a backstop — it rescues markers saved
    // before the durable copy existed, and covers any path that wrote markers
    // without going through saveMarkers.
    const story = await storiesRepo.loadStoryJson(req.params.id);
    if (story) {
      for (const part of story.parts ?? []) {
        if (part.timeMarkers?.length) {
          await storiesRepo.rememberMarkers(story.difficulty as StoryDifficulty, story.storyId, part.partNumber, part.timeMarkers);
        }
      }
      await storiesRepo.remove(story._id);
      invalidateCatalog();
    }
    res.json({ success: true });
  } catch (error) {
    console.error("deleteStory error:", error);
    res.status(500).json({ error: "Failed to delete story." });
  }
}

// ─── Admin: per-part asset upload ──────────────────────────────────────────

// Comic pages are the only non-audio asset the builder uploads, so the key
// needs a real extension rather than the hardcoded .mp3 the others use. The
// object's Content-Type is set from the upload either way; the extension keeps
// the bucket browsable and the key deterministic per format.
const COMIC_EXTENSIONS: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/avif": "avif",
  "image/gif": "gif",
};

// Every kind outside IMAGE_KINDS is audio. Browsers are not consistent about which of
// these they attach to a .mp3, so the allowlist is wide on the way in — but
// whatever arrives, the object is stored as a single normalised type below.
const AUDIO_MIME_TYPES = new Set([
  "audio/mpeg",
  "audio/mp3",
  "audio/mpeg3",
  "audio/x-mpeg-3",
]);

// Mirrors ENGLISH_KEY_PATTERN in components/Admin/StoryBuilder/
// PartVocabWordsEditor.tsx. The client already refuses anything else; this is
// the half of that check an attacker cannot skip. Note what it excludes: no
// dots and no slashes, so the value cannot walk out of the story's folder.
const AUDIO_KEY_PATTERN = /^[a-zA-Z0-9 _-]+$/;

const UPLOAD_KINDS = new Set([
  "audio",
  "comic",
  "intro",
  "vocab",
  "phrasal",
  "vocabImage",
  "phrasalImage",
  "pictureSheet",
  "quizFast",
  "quizSlow",
  "help",
]);

/** The upload kinds that are pictures rather than audio. */
const IMAGE_KINDS = new Set(["comic", "intro", "vocabImage", "phrasalImage", "pictureSheet"]);
/** The upload kinds named after one word, so they need its audioKey. */
const WORD_KINDS = new Set(["vocab", "phrasal", "vocabImage", "phrasalImage"]);

function assetKeyFor(story: StoryJson, partNumber: number, kind: string, extra: any) {
  const base = `stories/${story.difficulty}/${story.storyId}/${partNumber}`;
  switch (kind) {
    case "audio":
      return `${base}/audio.mp3`;
    case "comic":
      return `${base}/comic.${extra.ext}`;
    case "intro":
      return `${base}/intro.${extra.ext}`;
    case "vocab":
      return `${base}/vocab/${extra.audioKey}.mp3`;
    case "phrasal":
      return `${base}/phrasal/${extra.audioKey}.mp3`;
    case "vocabImage":
      return `${base}/vocab-pictures/${extra.audioKey}.${extra.ext}`;
    case "phrasalImage":
      return `${base}/phrasal-pictures/${extra.audioKey}.${extra.ext}`;
    // Named by content, not by slot: words keep crops of a sheet by its URL,
    // so uploading a second sheet must not overwrite the first one's object.
    case "pictureSheet":
      return `${base}/picture-sheets/${extra.contentHash}.${extra.ext}`;
    case "quizFast":
      return `${base}/quiz/q${extra.index}-fast.mp3`;
    case "quizSlow":
      return `${base}/quiz/q${extra.index}-slow.mp3`;
    // The SOS clip for one sentence, numbered from 1 like the markers are.
    case "help":
      return `${base}/help/${extra.index + 1}.mp3`;
    default:
      return null;
  }
}

// POST /api/admin/stories/:id/parts/:partNumber/upload?kind=audio|comic|intro|vocab|phrasal|vocabImage|phrasalImage|pictureSheet|quizFast|quizSlow|help[&audioKey=][&index=]
export async function uploadPartAsset(req: Request, res: Response) {
  try {
    const story = await storiesRepo.loadStoryJson(req.params.id);
    if (!story) return res.status(404).json({ error: "Story not found." });

    const partNumber = Number(req.params.partNumber);
    const part = story.parts!.find((p) => p.partNumber === partNumber);
    if (!part) return res.status(404).json({ error: "Part not found." });

    if (!req.file) return res.status(400).json({ error: "No file uploaded." });

    const { kind, audioKey, index } = req.query as Record<string, any>;
    if (!UPLOAD_KINDS.has(kind)) {
      return res.status(400).json({ error: "Invalid kind." });
    }
    if (WORD_KINDS.has(kind) && !audioKey?.trim()) {
      return res.status(400).json({ error: "audioKey is required for a word's audio or picture." });
    }
    // audioKey is interpolated straight into the object key by assetKeyFor, so
    // it has to be constrained before it gets there — otherwise "../../" walks
    // out of this story's folder and overwrites another story's asset.
    if (WORD_KINDS.has(kind) && !AUDIO_KEY_PATTERN.test(audioKey.trim())) {
      return res.status(400).json({
        error:
          "audioKey may contain only letters, numbers, spaces, hyphens and underscores.",
      });
    }
    if (["quizFast", "quizSlow"].includes(kind) && (index === undefined || Number.isNaN(Number(index)))) {
      return res.status(400).json({ error: "index is required for quiz audio uploads." });
    }
    // An SOS clip belongs to one marker, so the markers have to be settled
    // first and the index has to name one of them.
    let helpIndex;
    if (kind === "help") {
      // Number("") is 0, so an empty index would quietly mean the first marker.
      helpIndex = typeof index === "string" && /^\d+$/.test(index) ? Number(index) : NaN;
      const markers = part.timeMarkers?.length ?? 0;
      if (markers === 0) {
        return res.status(400).json({ error: "Set this part's markers before adding SOS clips." });
      }
      if (!Number.isInteger(helpIndex) || helpIndex < 0 || helpIndex >= markers) {
        return res.status(400).json({ error: `index must be a marker number from 0 to ${markers - 1}.` });
      }
    }


    // Content-Type is the only thing deciding how a browser treats one of these
    // objects, and every one of them is written ACL public-read on the same
    // origin the player loads media from. Echoing req.file.mimetype meant an
    // upload keyed as .mp3 could be *stored* as text/html and then served as a
    // rendered page — stored XSS on the media domain. Only the comic branch
    // ever validated. So: the type is picked from an allowlist here, never
    // taken from the request.
    let ext;
    let contentType;
    if (IMAGE_KINDS.has(kind)) {
      ext = COMIC_EXTENSIONS[req.file.mimetype];
      if (!ext) {
        const what =
          kind === "comic" ? "A comic page" : kind === "intro" ? "A preview image" : "A picture";
        return res.status(400).json({
          error: `${what} must be a JPEG, PNG, WebP, AVIF or GIF image — got ${req.file.mimetype}.`,
        });
      }
      // Safe to reuse: it matched a COMIC_EXTENSIONS key, so it is one of five
      // known image types rather than arbitrary client input.
      contentType = req.file.mimetype;
    } else {
      if (!AUDIO_MIME_TYPES.has(req.file.mimetype)) {
        return res.status(400).json({
          error: `This upload must be an MP3 — got ${req.file.mimetype}.`,
        });
      }
      // Normalised, not echoed: assetKeyFor hardcodes a .mp3 key for every
      // non-image kind, so the stored type has to agree with the key.
      contentType = "audio/mpeg";
    }

    const contentHash = crypto.createHash("sha256").update(req.file.buffer).digest("hex").slice(0, 16);
    const key = assetKeyFor(story, partNumber, kind, {
      audioKey: audioKey?.trim(),
      index: kind === "help" ? helpIndex : index,
      ext,
      contentHash,
    });
    if (!key) return res.status(400).json({ error: "Invalid kind." });

    const url = await uploadBuffer(key, req.file.buffer, contentType);
    res.json({ url });
  } catch (error) {
    // error.message is deliberately not forwarded: these are AWS SDK errors and
    // they name the bucket, the endpoint and the internal object key.
    console.error("uploadPartAsset error:", error);
    res.status(500).json({ error: "Upload failed." });
  }
}

// POST /api/admin/stories/:id/cover   (multipart, field "file")
// The card art in the story list. Story-level rather than per-part, so it does
// not go through assetKeyFor — the key has no part number in it.
export async function uploadStoryCover(req: Request, res: Response) {
  try {
    const story = await storiesRepo.loadStoryJson(req.params.id);
    if (!story) return res.status(404).json({ error: "Story not found." });
    if (!req.file) return res.status(400).json({ error: "No file uploaded." });

    const ext = COMIC_EXTENSIONS[req.file.mimetype];
    if (!ext) {
      return res.status(400).json({
        error: `A cover must be a JPEG, PNG, WebP, AVIF or GIF image — got ${req.file.mimetype}.`,
      });
    }

    const key = `stories/${story.difficulty}/${story.storyId}/cover.${ext}`;
    const coverUrl = await uploadBuffer(key, req.file.buffer, req.file.mimetype);

    const result = await storiesRepo.mutateStory(story._id, (s) => {
      s.coverUrl = coverUrl;
    });
    sendMutation(res, result, (saved) => res.json({ story: saved }));
  } catch (error) {
    // Same reasoning as uploadPartAsset: SDK errors name internals.
    console.error("uploadStoryCover error:", error);
    res.status(500).json({ error: "Cover upload failed." });
  }
}

// DELETE /api/admin/stories/:id/cover
// Clears the field only; the object is left in the bucket. Nothing else can
// reach that key, and a re-upload overwrites it, so deleting buys nothing and
// risks removing art a rolled-back story still points at.
export async function clearStoryCover(req: Request, res: Response) {
  try {
    const result = await storiesRepo.mutateStory(req.params.id, (story) => {
      story.coverUrl = null;
    });
    sendMutation(res, result, (story) => res.json({ story }));
  } catch (error) {
    console.error("clearStoryCover error:", error);
    res.status(500).json({ error: "Failed to clear cover." });
  }
}

// ─── Admin: the cast ────────────────────────────────────────────────────────
//
// The story's characters, shown on its level page (portrait, name, role, a few
// lines) and revealed as the student reaches the part each first appears in.

// A name fits under a 56px avatar; a bio fits a phone screen without becoming
// the story's transcript.
const CAST_LIMITS = { members: storiesRepo.CAST_MAX_MEMBERS, name: 40, role: 80, bio: 600 };

/**
 * Refuses a malformed cast with a message naming the member and the field.
 * Trimming and the stored shape are normalizeCast's job.
 */
function validateCast(cast: any, totalParts: number) {
  if (!Array.isArray(cast)) return "cast must be a list";
  if (cast.length > CAST_LIMITS.members) return `at most ${CAST_LIMITS.members} characters`;

  const keys = new Set();
  for (const [i, member] of cast.entries()) {
    const at = `character ${i + 1}`;
    if (!member || typeof member !== "object" || Array.isArray(member)) return `${at} must be an object`;

    const key = typeof member.key === "string" ? member.key.trim().toLowerCase() : "";
    if (!storiesRepo.CAST_KEY_PATTERN.test(key)) {
      return `${at}: key must be lowercase letters, digits and dashes (up to 40)`;
    }
    if (keys.has(key)) return `${at}: key "${key}" is used twice`;
    keys.add(key);

    for (const [field, max] of [["name", CAST_LIMITS.name], ["role", CAST_LIMITS.role], ["bio", CAST_LIMITS.bio]] as [string, number][]) {
      const value = member[field];
      if (value === undefined && field !== "name") continue;
      if (!value || typeof value !== "object") return `${at}: ${field} must be { en, ru }`;
      for (const locale of ["en", "ru"]) {
        const text = value[locale];
        if (text === undefined) continue;
        if (typeof text !== "string") return `${at}: ${field}.${locale} must be text`;
        if (text.trim().length > max) return `${at}: ${field}.${locale} is longer than ${max} characters`;
      }
    }
    const name = member.name;
    if (!(name.en ?? "").trim() && !(name.ru ?? "").trim()) return `${at}: needs a name in at least one language`;

    if (!Number.isInteger(member.firstPart) || member.firstPart < 1 || member.firstPart > totalParts) {
      return `${at}: firstPart must be a part number from 1 to ${totalParts}`;
    }

    const { imageUrl } = member;
    if (imageUrl !== undefined && imageUrl !== null) {
      // Lands in an <img src>, like the intro image: an upload URL or a path
      // the app itself serves, nothing else.
      if (typeof imageUrl !== "string" || !/^(https:\/\/|\/)\S+$/.test(imageUrl.trim())) {
        return `${at}: imageUrl must be an https:// URL or a /path`;
      }
    }
  }
  return null;
}

// PUT /api/admin/stories/:id/cast  { cast: CastMember[] }
// Replaced whole — the Builder panel always sends the full list, in order.
// An empty list clears it.
export async function saveCast(req: Request, res: Response) {
  try {
    const cast = req.body?.cast;
    if (cast === undefined) return res.status(400).json({ error: "cast is required ([] clears it)." });

    const result = await storiesRepo.mutateStory(req.params.id, (story) => {
      // Inside the lock: firstPart is checked against the story as it is now.
      const error = validateCast(cast, story.totalParts);
      if (error) return { halt: { status: 400, body: { error: `Invalid cast: ${error}.` } } };
      story.cast = storiesRepo.normalizeCast(cast, story.totalParts);
    });
    sendMutation(res, result, (story) => res.json({ story }));
  } catch (error) {
    console.error("saveCast error:", error);
    res.status(500).json({ error: "Failed to save the cast." });
  }
}

// POST /api/admin/stories/:id/cast/:key/portrait   (multipart, field "file")
// Stores the image and returns its URL; it does NOT change the story. The
// Builder puts the URL on the character and saves the list with PUT …/cast,
// the same two steps the part intro image takes — so a portrait uploaded for a
// character that is then deleted before saving changes nothing a student sees.
export async function uploadCastPortrait(req: Request, res: Response) {
  try {
    // Refusals first, before the story or the bucket are touched.
    const key = String(req.params.key ?? "").toLowerCase();
    if (!storiesRepo.CAST_KEY_PATTERN.test(key)) {
      return res.status(400).json({ error: "The character key must be lowercase letters, digits and dashes." });
    }
    if (!req.file) return res.status(400).json({ error: "No file uploaded." });
    const ext = COMIC_EXTENSIONS[req.file.mimetype];
    if (!ext) {
      return res.status(400).json({
        error: `A portrait must be a JPEG, PNG, WebP, AVIF or GIF image — got ${req.file.mimetype}.`,
      });
    }

    const story = await storiesRepo.loadStoryJson(req.params.id);
    if (!story) return res.status(404).json({ error: "Story not found." });

    const objectKey = `stories/${story.difficulty}/${story.storyId}/cast/${key}.${ext}`;
    const url = await uploadBuffer(objectKey, req.file.buffer, req.file.mimetype);
    res.json({ url });
  } catch (error) {
    // Same reasoning as uploadPartAsset: SDK errors name internals.
    console.error("uploadCastPortrait error:", error);
    res.status(500).json({ error: "Portrait upload failed." });
  }
}

// ─── Admin: per-part content ────────────────────────────────────────────────

function validateMarkerList(list: any) {
  if (!Array.isArray(list)) return "must be an array";
  if (list.some((m) => typeof m?.time !== "number" || !Number.isFinite(m.time))) {
    return "every marker needs a numeric time";
  }
  return null;
}

// PATCH /api/admin/stories/:id/parts/:partNumber/markers  { timeMarkers, audioUrl? }
export async function saveMarkers(req: Request, res: Response) {
  try {
    const { timeMarkers, audioUrl } = req.body;
    if (validateMarkerList(timeMarkers)) {
      return res.status(400).json({ error: "timeMarkers must be an array of { time, label, color }." });
    }
    const sorted = [...timeMarkers].sort((a, b) => a.time - b.time);

    const result = await mutatePart(req, (part) => {
      part.timeMarkers = sorted;
      if (audioUrl && audioUrl !== part.audioUrl) {
        part.audioUrl = audioUrl;
        // Slowed copies of the old audio would never be served again (their
        // source no longer matches); drop them so the Builder says "none".
        part.slowAudio = null;
      }
    });

    await sendMutation(res, result, async (story) => {
      // Mirror into the durable copy, so deleting this story to re-import it
      // doesn't throw the markers away. Keyed by story identity, not by row id
      // — see the part_markers table.
      await storiesRepo.rememberMarkers(story.difficulty as StoryDifficulty, story.storyId, Number(req.params.partNumber), sorted);
      res.json({ part: savedPart(story, req) });
    });
  } catch (error) {
    console.error("saveMarkers error:", error);
    res.status(500).json({ error: "Failed to save markers." });
  }
}

// An upload URL, or a path the app itself serves (not a protocol-relative
// "//host"). It lands in an <img src> and nowhere else — the player crops with
// an <img>, never a CSS url() — so spaces and quotes are fine: the built-in
// comic pages are named "1. Meet Leo.jpg".
// eslint-disable-next-line no-control-regex -- refusing control characters is the point
const IMAGE_URL_PATTERN = /^(https:\/\/|\/(?!\/))[^\u0000-\u001f]{1,2048}$/;

/**
 * Refuses a box that is not one: four numbers, inside the image, with some
 * area. A little slack past 1 for float sums (0.1 + 0.9 is 1.0000000000000002);
 * the repo clamps it.
 */
function validateBox(box: any, field: string) {
  if (!box || typeof box !== "object") return `${field} must be { x, y, w, h }`;
  const { x, y, w, h } = box;
  if (![x, y, w, h].every((n) => typeof n === "number" && Number.isFinite(n))) {
    return `${field} needs numeric x, y, w and h`;
  }
  if (x < 0 || y < 0 || w <= 0 || h <= 0 || x + w > 1.001 || y + h > 1.001) {
    return `${field} must lie inside the image (fractions from 0 to 1)`;
  }
  return null;
}

function validateVocabImage(image: any, word: string) {
  if (image === undefined || image === null) return null;
  if (typeof image !== "object" || Array.isArray(image)) return `the picture for "${word}" must be an object`;
  if (typeof image.url !== "string" || !IMAGE_URL_PATTERN.test(image.url.trim())) {
    return `the picture for "${word}" needs an https:// URL or a /path`;
  }
  if (image.box === undefined || image.box === null) return null;
  const boxError = validateBox(image.box, `the crop for "${word}"`);
  if (boxError) return boxError;
  if (typeof image.aspect !== "number" || !Number.isFinite(image.aspect) || image.aspect <= 0) {
    return `the crop for "${word}" needs its aspect (width / height in pixels)`;
  }
  return null;
}

function validateVocabList(list: any) {
  if (!Array.isArray(list)) return "must be an array";
  const keys = list.map((w) => w.audioKey?.toLowerCase());
  if (keys.some((k) => !k)) return "every entry needs an audioKey";
  if (new Set(keys).size !== keys.length) return "audioKey must be unique within the part";
  if (list.some((w) => !w.word?.trim())) return "every entry needs a word (Russian text)";
  for (const w of list) {
    const imageError = validateVocabImage(w.image, w.audioKey);
    if (imageError) return imageError;
  }
  return null;
}

// PUT /api/admin/stories/:id/parts/:partNumber/vocabulary  { vocabulary }
export async function saveVocabulary(req: Request, res: Response) {
  try {
    const error = validateVocabList(req.body.vocabulary);
    if (error) return res.status(400).json({ error: `Invalid vocabulary: ${error}.` });

    const result = await mutatePart(req, (part) => {
      part.vocabulary = req.body.vocabulary;
    });
    sendMutation(res, result, (story) => res.json({ part: savedPart(story, req) }));
  } catch (error) {
    console.error("saveVocabulary error:", error);
    res.status(500).json({ error: "Failed to save vocabulary." });
  }
}

// PUT /api/admin/stories/:id/parts/:partNumber/phrasal-verbs  { phrasalVerbs }
export async function savePhrasalVerbs(req: Request, res: Response) {
  try {
    const error = validateVocabList(req.body.phrasalVerbs);
    if (error) return res.status(400).json({ error: `Invalid phrasal verbs: ${error}.` });

    const result = await mutatePart(req, (part) => {
      part.phrasalVerbs = req.body.phrasalVerbs;
    });
    sendMutation(res, result, (story) => res.json({ part: savedPart(story, req) }));
  } catch (error) {
    console.error("savePhrasalVerbs error:", error);
    res.status(500).json({ error: "Failed to save phrasal verbs." });
  }
}

// PUT /api/admin/stories/:id/parts/:partNumber/comic
// Persists the URL returned by an upload?kind=comic. Sending null clears the
// page, which is how the admin removes a comic they uploaded by mistake.
export async function saveComic(req: Request, res: Response) {
  try {
    const { comicUrl } = req.body;
    if (comicUrl !== null && typeof comicUrl !== "string") {
      return res.status(400).json({ error: "comicUrl must be a string, or null to clear it." });
    }

    const result = await mutatePart(req, (part) => {
      part.comicUrl = comicUrl || null;
    });
    sendMutation(res, result, (story) => res.json({ part: savedPart(story, req) }));
  } catch (error) {
    console.error("saveComic error:", error);
    res.status(500).json({ error: "Failed to save the comic page." });
  }
}

// An uploaded clip's URL, or "" for a sentence that has none yet.
// eslint-disable-next-line no-control-regex -- refusing control characters is the point
const AUDIO_URL_PATTERN = /^https:\/\/[^\u0000-\u001f\s]{1,2048}$/;

// PUT /api/admin/stories/:id/parts/:partNumber/help-audio   { helpAudio: string[] }
// The SOS clips, one per marker, in marker order, written whole. Slot i is
// played when the student presses SOS inside sentence i. The markers have to
// exist first: without them there is nothing for a clip to belong to.
export async function saveHelpAudio(req: Request, res: Response) {
  try {
    const { helpAudio } = req.body;
    if (!Array.isArray(helpAudio)) {
      return res.status(400).json({ error: "helpAudio must be a list of URLs." });
    }
    const bad = helpAudio.findIndex((url) => typeof url !== "string" || (url !== "" && !AUDIO_URL_PATTERN.test(url)));
    if (bad !== -1) {
      return res.status(400).json({ error: `Clip ${bad + 1} is not an https URL.` });
    }

    const result = await mutatePart(req, (part) => {
      const markers = part.timeMarkers?.length ?? 0;
      if (markers === 0 && helpAudio.some(Boolean)) {
        return { halt: { status: 400, body: { error: "Set this part's markers before adding SOS clips." } } };
      }
      if (helpAudio.length > markers) {
        return {
          halt: { status: 400, body: { error: `This part has ${markers} markers, so at most ${markers} SOS clips.` } },
        };
      }
      // Trailing empty slots carry nothing; dropping them keeps "no clips"
      // stored as [] whatever the editor sent.
      const clips = [...helpAudio];
      while (clips.length && !clips[clips.length - 1]) clips.pop();
      part.helpAudio = clips;
    });
    sendMutation(res, result, (story) => res.json({ part: savedPart(story, req) }));
  } catch (error) {
    console.error("saveHelpAudio error:", error);
    res.status(500).json({ error: "Failed to save the SOS clips." });
  }
}

// Generous for a card that has to fit a phone screen, tight enough that a
// paste of the whole transcript into the description is refused, not stored.
const INTRO_LIMITS = { title: 120, description: 1000, tip: 500, grammarLine: 200, grammarLines: 8 };

/**
 * Refuses a malformed part intro with a message naming the field; null is
 * "clear it". Shape and trimming are normalizePartIntro's job — this only
 * rejects what should not be stored at all.
 */
function validatePartIntro(intro: any) {
  if (intro === null) return null;
  if (typeof intro !== "object" || Array.isArray(intro)) return "must be an object, or null to clear it";

  const localeText = (value: any, field: string, max: number) => {
    if (value === undefined) return null;
    if (!value || typeof value !== "object") return `${field} must be { en, ru }`;
    for (const locale of ["en", "ru"]) {
      const text = value[locale];
      if (text === undefined) continue;
      if (typeof text !== "string") return `${field}.${locale} must be text`;
      if (text.trim().length > max) return `${field}.${locale} is longer than ${max} characters`;
    }
    return null;
  };

  const textError =
    localeText(intro.title, "title", INTRO_LIMITS.title) ??
    localeText(intro.description, "description", INTRO_LIMITS.description) ??
    localeText(intro.tip, "tip", INTRO_LIMITS.tip);
  if (textError) return textError;

  if (intro.grammar !== undefined) {
    if (!intro.grammar || typeof intro.grammar !== "object") return "grammar must be { en: [], ru: [] }";
    for (const locale of ["en", "ru"]) {
      const lines = intro.grammar[locale];
      if (lines === undefined) continue;
      if (!Array.isArray(lines) || lines.some((line) => typeof line !== "string")) {
        return `grammar.${locale} must be a list of text lines`;
      }
      if (lines.filter((line) => line.trim()).length > INTRO_LIMITS.grammarLines) {
        return `grammar.${locale} has more than ${INTRO_LIMITS.grammarLines} points`;
      }
      if (lines.some((line) => line.trim().length > INTRO_LIMITS.grammarLine)) {
        return `a grammar point is longer than ${INTRO_LIMITS.grammarLine} characters`;
      }
    }
  }

  const { imageUrl, durationSeconds } = intro;
  if (imageUrl !== undefined && imageUrl !== null) {
    // An upload?kind=intro URL, or a path the app itself serves. Nothing that
    // is not an image address — this string lands in an <img src>.
    if (typeof imageUrl !== "string" || !/^(https:\/\/|\/)\S+$/.test(imageUrl.trim())) {
      return "imageUrl must be an https:// URL or a /path";
    }
  }
  if (durationSeconds !== undefined && durationSeconds !== null) {
    if (typeof durationSeconds !== "number" || !Number.isFinite(durationSeconds) || durationSeconds <= 0) {
      return "durationSeconds must be a positive number";
    }
  }
  return null;
}

// PUT /api/admin/stories/:id/parts/:partNumber/intro  { intro }
// The card the level page opens when this part is tapped. Replaced whole —
// the Builder panel always sends every field — and null clears it.
export async function saveIntro(req: Request, res: Response) {
  try {
    const intro = req.body?.intro;
    if (intro === undefined) return res.status(400).json({ error: "intro is required (null clears it)." });
    const error = validatePartIntro(intro);
    if (error) return res.status(400).json({ error: `Invalid preview card: ${error}.` });

    const result = await mutatePart(req, (part) => {
      part.intro = storiesRepo.normalizePartIntro(intro);
    });
    sendMutation(res, result, (story) => res.json({ part: savedPart(story, req) }));
  } catch (error) {
    console.error("saveIntro error:", error);
    res.status(500).json({ error: "Failed to save the preview card." });
  }
}

/**
 * Refuses a malformed panel quiz with a message naming the problem; null is
 * "clear it". Ordering and rounding are normalizePanelQuiz's job.
 */
function validatePanelQuiz(quiz: any) {
  if (quiz === null) return null;
  if (typeof quiz !== "object" || Array.isArray(quiz)) return "must be { panels, clips }, or null to clear it";
  const { panels, clips } = quiz;
  if (!Array.isArray(panels) || panels.length === 0) return "needs at least one panel";
  if (panels.length > storiesRepo.PANEL_QUIZ_MAX_PANELS) {
    return `at most ${storiesRepo.PANEL_QUIZ_MAX_PANELS} panels`;
  }
  for (const [i, panel] of panels.entries()) {
    const error = validateBox(panel, `panel ${i + 1}`);
    if (error) return error;
  }
  if (!Array.isArray(clips) || clips.length === 0) return "needs at least one line matched to a panel";
  if (clips.length > storiesRepo.PANEL_QUIZ_MAX_CLIPS) {
    return `at most ${storiesRepo.PANEL_QUIZ_MAX_CLIPS} lines`;
  }
  for (const [i, clip] of clips.entries()) {
    const { start, end, panel } = clip ?? {};
    if (![start, end].every((n) => typeof n === "number" && Number.isFinite(n)) || start < 0 || end <= start) {
      return `line ${i + 1} needs a start and an end, in seconds, end after start`;
    }
    if (!Number.isInteger(panel) || panel < 0 || panel >= panels.length) {
      return `line ${i + 1} points at a panel that does not exist`;
    }
  }
  return null;
}

// PUT /api/admin/stories/:id/parts/:partNumber/panel-quiz  { panelQuiz }
// The "where did it happen?" game on the comic page. Replaced whole; null
// clears it. Needs a comic page to draw the panels on.
export async function savePanelQuiz(req: Request, res: Response) {
  try {
    const panelQuiz = req.body?.panelQuiz;
    if (panelQuiz === undefined) return res.status(400).json({ error: "panelQuiz is required (null clears it)." });
    const error = validatePanelQuiz(panelQuiz);
    if (error) return res.status(400).json({ error: `Invalid comic quiz: ${error}.` });

    const result = await mutatePart(req, (part) => {
      if (panelQuiz !== null && !part.comicUrl) {
        return { halt: { status: 400, body: { error: "Invalid comic quiz: this part has no comic page to play it on." } } };
      }
      part.panelQuiz = storiesRepo.normalizePanelQuiz(panelQuiz);
    });
    sendMutation(res, result, (story) => res.json({ part: savedPart(story, req) }));
  } catch (error) {
    console.error("savePanelQuiz error:", error);
    res.status(500).json({ error: "Failed to save the comic quiz." });
  }
}

const TRANSCRIPT_ERROR = `transcript must be a string of at most ${storiesRepo.TRANSCRIPT_MAX_LENGTH} characters, or null to clear it`;
const validTranscript = (t: any) =>
  t === null || (typeof t === "string" && t.length <= storiesRepo.TRANSCRIPT_MAX_LENGTH);

/** The Builder's report for one part: where each word landed, and which it could not find. */
const transcriptReport = (part: PartDoc) =>
  describeMatches(part.transcript, [...(part.vocabulary ?? []), ...(part.phrasalVerbs ?? [])]);

// PUT /api/admin/stories/:id/parts/:partNumber/transcript  { transcript }
// What is said in the part. The player only ever gets its shape (see
// helpers/textShape.js); the answer carries the match report so the Builder can
// show which words it placed, and where.
export async function saveTranscript(req: Request, res: Response) {
  try {
    const transcript = req.body?.transcript;
    if (transcript === undefined || !validTranscript(transcript)) {
      return res.status(400).json({ error: `Invalid transcript: ${TRANSCRIPT_ERROR}.` });
    }
    const result = await mutatePart(req, (part) => {
      part.transcript = storiesRepo.normalizeTranscript(transcript);
    });
    sendMutation(res, result, (story) => {
      const part = savedPart(story, req);
      res.json({ part, report: transcriptReport(part!) });
    });
  } catch (error) {
    console.error("saveTranscript error:", error);
    res.status(500).json({ error: "Failed to save the transcript." });
  }
}

// PUT /api/admin/stories/:id/parts/:partNumber/translation  { translation }
// The transcript in Russian, for the part's handout. Same limits as the
// transcript; null clears it.
export async function saveTranslation(req: Request, res: Response) {
  try {
    const translation = req.body?.translation;
    if (translation === undefined || !validTranscript(translation)) {
      return res.status(400).json({
        error: `Invalid translation: ${TRANSCRIPT_ERROR.replace("transcript", "translation")}.`,
      });
    }
    const result = await mutatePart(req, (part) => {
      part.translation = storiesRepo.normalizeTranscript(translation);
    });
    sendMutation(res, result, (story) => res.json({ part: savedPart(story, req) }));
  } catch (error) {
    console.error("saveTranslation error:", error);
    res.status(500).json({ error: "Failed to save the translation." });
  }
}

// POST /api/admin/stories/:id/parts/:partNumber/transcript/preview  { transcript, words? }
// The same report and the shape, for text that has not been saved yet, so the
// Builder can show it while the author types. `words` (audioKey + anchor) stands
// in for the part's saved words when the author is editing anchors too.
export async function previewTranscript(req: Request, res: Response) {
  try {
    const { transcript, words } = req.body ?? {};
    if (transcript === undefined || !validTranscript(transcript)) {
      return res.status(400).json({ error: `Invalid transcript: ${TRANSCRIPT_ERROR}.` });
    }
    if (words !== undefined && (!Array.isArray(words) || words.length > 200)) {
      return res.status(400).json({ error: "words must be an array of at most 200 entries." });
    }
    const story = await storiesRepo.loadStoryJson(req.params.id);
    if (!story) return res.status(404).json({ error: "Story not found." });
    const part = story.parts!.find((p) => p.partNumber === Number(req.params.partNumber));
    if (!part) return res.status(404).json({ error: "Part not found." });

    const entries = (words ?? [...part.vocabulary, ...part.phrasalVerbs])
      .filter((w: any) => typeof w?.audioKey === "string")
      .map((w: any) => ({ audioKey: w.audioKey, anchor: typeof w.anchor === "string" ? w.anchor : null }));
    res.json({
      report: describeMatches(transcript, entries),
      shape: buildTextShape(transcript, entries),
    });
  } catch (error) {
    console.error("previewTranscript error:", error);
    res.status(500).json({ error: "Failed to preview the transcript." });
  }
}

// POST /api/admin/stories/:id/parts/:partNumber/slow-audio
// Makes (or remakes) the 0.65x and 0.8x copies of the part's current audio
// through the audio-worker service. Takes several seconds per speed, which is
// why it is its own request rather than part of the upload.
export async function makePartSlowAudio(req: Request, res: Response) {
  try {
    const story = await storiesRepo.loadStoryJson(req.params.id);
    if (!story) return res.status(404).json({ error: "Story not found." });
    const part = story.parts!.find((p) => p.partNumber === Number(req.params.partNumber));
    if (!part) return res.status(404).json({ error: "Part not found." });

    let slowAudio;
    try {
      slowAudio = await makeSlowCopies(story, part);
    } catch (error) {
      if (error instanceof SlowCopyError) return res.status(error.status).json({ error: error.message });
      throw error;
    }

    const result = await mutatePart(req, (current) => {
      if (current.audioUrl !== slowAudio.source) {
        return {
          halt: {
            status: 409,
            body: { error: "The part's audio changed while the copies were being made. Make them again." },
          },
        };
      }
      current.slowAudio = slowAudio;
    });
    sendMutation(res, result, (saved) => res.json({ part: savedPart(saved, req) }));
  } catch (error) {
    console.error("makePartSlowAudio error:", error);
    res.status(500).json({ error: "Failed to make the slowed copies." });
  }
}

// DELETE /api/admin/stories/:id/parts/:partNumber/slow-audio
// Stops the player using the copies; it stretches the audio itself again. The
// objects stay in the bucket and are overwritten by the next "make".
export async function removePartSlowAudio(req: Request, res: Response) {
  try {
    const result = await mutatePart(req, (part) => {
      part.slowAudio = null;
    });
    sendMutation(res, result, (story) => res.json({ part: savedPart(story, req) }));
  } catch (error) {
    console.error("removePartSlowAudio error:", error);
    res.status(500).json({ error: "Failed to remove the slowed copies." });
  }
}

function validateQuizList(quiz: any) {
  if (!Array.isArray(quiz)) return "must be an array";
  if (quiz.length > MAX_QUIZ_QUESTIONS) return `at most ${MAX_QUIZ_QUESTIONS} questions`;
  for (const q of quiz) {
    if (!q.question?.trim()) return "every question needs text";
    if (!Array.isArray(q.options) || q.options.length !== 4) return "every question needs exactly 4 options";
    if (!Number.isInteger(q.correctAnswer) || q.correctAnswer < 0 || q.correctAnswer > 3) {
      return "correctAnswer must be an index 0-3";
    }
  }
  return null;
}

// PUT /api/admin/stories/:id/parts/:partNumber/quiz  { quiz }
export async function saveQuiz(req: Request, res: Response) {
  try {
    const error = validateQuizList(req.body.quiz);
    if (error) return res.status(400).json({ error: `Invalid quiz: ${error}.` });

    const result = await mutatePart(req, (part) => {
      part.quiz = req.body.quiz;
    });
    sendMutation(res, result, (story) => res.json({ part: savedPart(story, req) }));
  } catch (error) {
    console.error("saveQuiz error:", error);
    res.status(500).json({ error: "Failed to save quiz." });
  }
}

// PATCH /api/admin/stories/:id/publish  { published }
export async function setStoryPublished(req: Request, res: Response) {
  try {
    const { published } = req.body;
    if (typeof published !== "boolean") {
      return res.status(400).json({ error: "published must be a boolean." });
    }

    const result = await storiesRepo.mutateStory(req.params.id, (story) => {
      if (published) {
        // Two markers, not one. A single marker cannot describe a segment:
        // useSegmentEngine looks for the NEXT marker to find the segment end,
        // finds none, and stops playback at the first boundary, so the track
        // reports itself complete seconds in. Name the offending parts so the
        // error says what to fix rather than just refusing.
        const noAudio = story.parts.filter((p) => !p.audioUrl).map((p) => p.partNumber);
        const thinMarkers = story.parts
          .filter((p) => p.audioUrl && (p.timeMarkers?.length ?? 0) < 2)
          .map((p) => p.partNumber);
        if (noAudio.length || thinMarkers.length) {
          const problems = [];
          if (noAudio.length) problems.push("no audio on part " + noAudio.join(", "));
          if (thinMarkers.length) {
            problems.push(
              "fewer than 2 time markers on part " + thinMarkers.join(", ") +
                " (a single marker makes the track end at that marker)"
            );
          }
          return {
            halt: { status: 400, body: { error: "Cannot publish yet: " + problems.join("; ") + "." } },
          };
        }
      }

      story.published = published;
    });

    invalidateCatalog();
    sendMutation(res, result, (story) => res.json({ story }));
  } catch (error) {
    console.error("setStoryPublished error:", error);
    res.status(500).json({ error: "Failed to update story." });
  }
}

// ─── Public: fetch a published story for playback ──────────────────────────

/**
 * A part the caller has not paid for. Emptied, NOT dropped.
 *
 * Numbering is load-bearing: adaptPublishedStoryToTracks (services/storyServices.ts)
 * says so in its own comment — filtering a part out renumbers every part after
 * it, so requesting part 5 silently plays a different one while the vocabulary
 * panel still shows part 5. A locked part therefore keeps its number, its title,
 * its comic page and its "before you listen" card — the level grid draws the
 * padlocked card with the part's name in the reader's language, which lives on
 * that card — and loses everything you listen to or study.
 */
const lockPart = (part: PartDoc) => ({
  partNumber: part.partNumber,
  title: part.title ?? "",
  intro: part.intro ?? null,
  locked: true,
  audioUrl: null,
  helpAudio: [],
  timeMarkers: [],
  comicUrl: part.comicUrl ?? null,
  vocabulary: [],
  phrasalVerbs: [],
  quiz: [],
  panelQuiz: null,
  slowCopies: {},
  textShape: null,
});

// The public copy of a word. `anchor` is Builder bookkeeping, a fragment of the
// transcript, which never leaves the server (see helpers/textShape.js).
// The stored type has these optional; the DB columns are NOT NULL (image defaults to null).
const publicWord = ({ anchor, ...word }: PartDoc["vocabulary"][number]) => word as PublishedVocabEntry;

const openPart = (part: PartDoc) => ({
  partNumber: part.partNumber,
  title: part.title ?? "",
  locked: false,
  audioUrl: part.audioUrl,
  helpAudio: part.helpAudio ?? [],
  // Stored with label and color optional, but the DB columns are NOT NULL.
  timeMarkers: part.timeMarkers as PublishedStoryPart["timeMarkers"],
  comicUrl: part.comicUrl ?? null,
  // The level page's "before you listen" card. Not `preview` — the caller
  // below sets that to `true` on a timed-sample part, which would erase it.
  intro: part.intro ?? null,
  vocabulary: part.vocabulary.map(publicWord),
  phrasalVerbs: part.phrasalVerbs.map(publicWord),
  // The word window's page of dots: the transcript's shape with the words where
  // they are said, never its text. Null when the part has no transcript.
  textShape: buildTextShape(part.transcript, [...part.vocabulary, ...part.phrasalVerbs]),
  // Never send correctAnswer to the client — same rule as getPublicQuiz in quizData.js.
  // Stored bucket-relative; resolved for THIS environment on the way out.
  quiz: part.quiz.map(({ correctAnswer, ...rest }) => ({
    ...rest,
    audio: {
      fast: resolveQuizAudioPath(rest.audio?.fast as string),
      slow: resolveQuizAudioPath(rest.audio?.slow as string),
    },
    // referenceTime is optional in the stored type; the DB column is NOT NULL.
  })) as PublishedQuizQuestion[],
  // Sent WITH its answers, unlike the quiz above: it is practice that pays
  // nothing and records nothing, so there is no score worth forging. The day
  // it rewards anything, grading moves server-side the way the quiz's did.
  panelQuiz: part.panelQuiz ?? null,
  // Speed -> slowed copy, only while the copies still match audioUrl. Signed
  // below with the audio itself.
  slowCopies: storiesRepo.freshSlowCopies(part),
});

const signAll = async (byKey: Partial<Record<string, string>> | undefined) =>
  Object.fromEntries(
    await Promise.all(Object.entries(byKey ?? {}).map(async ([key, url]) => [key, await signAudioUrl(url)])),
  );

// GET /api/stories/:difficulty/:storyId
//
// Mounted behind optionalAuth, not authenticateToken: this URL serves guests
// and members alike, and WHO is asking decides how much comes back. This is
// the only endpoint that ever hands out a paid audioUrl, which is what makes
// the paywall enforceable at all — see config/entitlements.js.
export async function getPublishedStory(req: Request, res: Response) {
  try {
    const { difficulty, storyId } = req.params as { difficulty: StoryDifficulty; storyId: string };
    const aggregate = await storiesRepo.loadPublishedAggregate(difficulty, storyId);
    if (!aggregate) return res.status(404).json({ message: "Story not found." });
    const story = storiesRepo.toStoryJson(aggregate, aggregate.parts);

    const catalog = await getCatalog();
    const access = accessFor(req.user?.entitlements, difficulty, storyId, {
      authenticated: Boolean(req.user),
      catalog,
      // Read per request, never captured in a module const: config is mutable
      // and the API tests flip this between describes.
      paywallEnabled: config.payments.paywallEnabled,
      signupWallEnabled: config.payments.signupWallEnabled,
    });

    const parts = await Promise.all(
      story.parts!.map(async (part) => {
        if (!isPartVisible(access, part.partNumber)) return lockPart(part);
        // A preview is a listen, not a lesson: the quizzes stay closed.
        const open = isPreviewPart(access, part.partNumber)
          ? { ...openPart(part), preview: true, quiz: [], panelQuiz: null }
          : openPart(part);
        // Only audio this caller is allowed to hear is ever signed — a locked
        // part left above with no URL at all. See helpers/signedAudio.js.
        return {
          ...open,
          audioUrl: open.audioUrl ? await signAudioUrl(open.audioUrl) : open.audioUrl,
          helpAudio: await Promise.all((open.helpAudio ?? []).map((url) => signAudioUrl(url))),
          slowCopies: await signAll(open.slowCopies),
        };
      }),
    );

    res.json({
      storyId: story.storyId,
      storyName: story.storyName,
      description: story.description,
      characterIcon: story.characterIcon,
      // Only "general" and "news" are ever written (updateStoryMeta checks).
      category: (story.category ?? null) as PublishedStory["category"],
      coverUrl: story.coverUrl ?? null,
      localized: story.localized ?? null,
      // Sent whole to everyone, owner or not: who is in a story is not paid
      // content (a locked part's intro card already names them). Revealing
      // members part by part is the level page's job, from progress the
      // server cannot see for a guest.
      cast: story.cast ?? [],
      totalParts: story.totalParts,
      // The client locks its grid from these rather than recomputing the rule.
      owned: access.owned,
      locked: !access.owned,
      // Infinity does not survive JSON.stringify (it becomes null), so send a
      // number the client can compare against.
      freeParts: access.owned ? story.totalParts : access.freeParts,
      // Part 1 of a short story plays for this long, then the player stops it.
      previewSeconds: access.owned ? null : access.previewSeconds,
      requiredSkus: access.owned ? [] : catalog.skusGranting(storyKey(difficulty, storyId)),
      parts,
    } satisfies PublishedStory);
  } catch (error) {
    console.error("getPublishedStory error:", error);
    res.status(500).json({ message: "Server error" });
  }
}

const handoutWord = (kind: "vocabulary" | "phrasal") => ({ word, definition, audioKey }: PartDoc["vocabulary"][number]) => ({
  kind,
  en: audioKey,
  ru: word,
  definition: definition ?? "",
});

// GET /api/stories/:difficulty/:storyId/parts/:partNumber/handout
//
// Everything the part's PDF prints: the transcript as text with the part's
// words marked, its translation, the words, the grammar card and the comic
// page. This is the one place the transcript leaves the server as text, so it
// answers only a caller who may open the part outright — the same rule as the
// audio, minus the timed sample: a preview is a listen, not a lesson.
export async function getPartHandout(req: Request, res: Response) {
  try {
    const { difficulty, storyId } = req.params as { difficulty: StoryDifficulty; storyId: string };
    const partNumber = Number(req.params.partNumber);
    const aggregate = await storiesRepo.loadPublishedAggregate(difficulty, storyId);
    const part = aggregate?.parts.find((p) => p.partNumber === partNumber);
    if (!part) return res.status(404).json({ message: "Part not found." });

    const access = accessFor(req.user?.entitlements, difficulty, storyId, {
      authenticated: Boolean(req.user),
      catalog: await getCatalog(),
      paywallEnabled: config.payments.paywallEnabled,
      signupWallEnabled: config.payments.signupWallEnabled,
    });
    if (!isPartVisible(access, partNumber) || isPreviewPart(access, partNumber)) {
      return res.status(403).json({ message: "This part is locked." });
    }

    // Ear first: the text, translation and words are a reward for a part the
    // student has heard, i.e. whose quiz they passed. Only the server's record
    // of that counts, so a guest (whose progress lives in the browser) gets
    // no handout; the app asks them to sign in instead.
    if (!req.user) {
      return res
        .status(401)
        .json({ code: "HANDOUT_SIGN_IN", message: "Sign in to get the handout." } satisfies HandoutRefusal);
    }
    const progress = await progressRepo.storyProgressFor(req.user._id, difficulty, storyId);
    if (!progress?.completedParts?.includes(partNumber)) {
      return res
        .status(403)
        .json({ code: "HANDOUT_QUIZ_FIRST", message: "Pass this part's quiz first." } satisfies HandoutRefusal);
    }

    const words = [
      ...part.vocabulary.map(handoutWord("vocabulary")),
      ...part.phrasalVerbs.map(handoutWord("phrasal")),
    ];
    const translation = cleanTranscript(part.translation);

    res.json({
      difficulty,
      storyId,
      storyName: aggregate!.storyName,
      storyTitle: { en: aggregate!.titleEn, ru: aggregate!.titleRu },
      totalParts: aggregate!.totalParts,
      partNumber,
      title: part.title ?? "",
      intro: part.intro ?? null,
      comicUrl: part.comicUrl ?? null,
      // Paragraphs of runs; a run with `word` is words[word], said there.
      text: markWords(part.transcript, [...part.vocabulary, ...part.phrasalVerbs]),
      // One string per paragraph, lined up with `text` by the author. Null
      // when there is none yet.
      translation: translation ? translation.split("\n") : null,
      words,
    } satisfies PartHandout);
  } catch (error) {
    console.error("getPartHandout error:", error);
    res.status(500).json({ message: "Server error" });
  }
}

// GET /api/stories/:difficulty — lightweight roster of published DB stories
// for a difficulty, so the level-list UI knows they exist (merged with the
// static storyGroups.ts list on the frontend).
export async function listPublishedStories(req: Request, res: Response) {
  try {
    const { difficulty } = req.params as { difficulty: StoryDifficulty };
    const [rows, hidden, partCards] = await Promise.all([
      storiesRepo.listStoryJson({ difficulty, publishedOnly: true }),
      storiesRepo.hiddenStoryIds(difficulty),
      storiesRepo.listPartCards(difficulty),
    ]);

    // The list is the ONE place that knows about stories the caller does not
    // own, so it carries the lock rather than letting the client infer it.
    // Of the parts it sends only names and comic pages, which a locked part
    // shows anyway, so this is presentation only — the real gate is
    // getPublishedStory above.
    const authenticated = Boolean(req.user);
    const catalog = await getCatalog();
    // Shelf order is the order stories were added, oldest first. It used to
    // come from the frontend's static story list (leo before leo-additional,
    // Roland Garros before Grazing Board); with every story in the database,
    // creation order is what keeps those shelves as they were. The repo lists
    // newest first, which is what the Story Builder wants.
    const shelf = [...rows].sort(
      (a, b) => (new Date(a.createdAt) as unknown as number) - (new Date(b.createdAt) as unknown as number) || a.storyId.localeCompare(b.storyId),
    );
    const stories = shelf.map((story) => {
      const key = storyKey(difficulty, story.storyId);
      const access = accessFor(req.user?.entitlements, difficulty, story.storyId, {
        authenticated,
        catalog,
        paywallEnabled: config.payments.paywallEnabled,
        signupWallEnabled: config.payments.signupWallEnabled,
      });
      return {
        _id: story._id,
        storyId: story.storyId,
        storyName: story.storyName,
        description: story.description,
        characterIcon: story.characterIcon,
        category: story.category as PublishedStoryListItem["category"],
        coverUrl: story.coverUrl,
        localized: story.localized,
        totalParts: story.totalParts,
        // The access decision, not a second opinion about it. This used to be
        // `isPaidStory(key) && !access.owned`, which disagreed with accessFor
        // for exactly the stories the Story Builder creates: they were in no
        // catalog, so isPaidStory was false, so `locked` was false, so the
        // card rendered as OWNED on a logged-out shelf — while accessFor gave
        // it zero free parts and the audio endpoint refused to serve it. One
        // source for the lock, and it is the same one that gates the audio.
        locked: !access.owned,
        freeParts: access.owned ? story.totalParts : access.freeParts,
        previewSeconds: access.owned ? null : access.previewSeconds,
        requiredSkus: access.owned ? [] : catalog.skusGranting(key),
        parts: partCards.get(story._id) ?? [],
        cast: story.cast ?? [],
      };
    });
    // `hidden` covers the BUILT-IN stories too, which is the point: they are
    // declared in the frontend's static config and rendered regardless of what
    // the database holds, so this list is the only way the admin panel can
    // remove one. Sent on the same request the list already makes rather than
    // as a second round trip.
    res.json({ stories, hidden } satisfies PublishedStoriesResponse);
  } catch (error) {
    console.error("listPublishedStories error:", error);
    res.status(500).json({ message: "Server error" });
  }
}

// ─── Admin: story visibility ───────────────────────────────────────────────

// GET /api/admin/stories/visibility/:difficulty  -> { hidden: [storyId] }
export async function getStoryVisibility(req: Request, res: Response) {
  try {
    res.json({ hidden: await storiesRepo.hiddenStoryIds(req.params.difficulty as StoryDifficulty) });
  } catch (error) {
    console.error("getStoryVisibility error:", error);
    res.status(500).json({ error: "Failed to read story visibility." });
  }
}

// PUT /api/admin/stories/visibility/:difficulty/:storyId  { hidden }
// By slug, not by row id — a built-in story has no row to address.
export async function setStoryVisibility(req: Request, res: Response) {
  try {
    const { difficulty, storyId } = req.params as { difficulty: StoryDifficulty; storyId: string };
    if (!["easy", "medium", "hard"].includes(difficulty)) {
      return res.status(400).json({ error: "Invalid difficulty." });
    }
    if (typeof req.body?.hidden !== "boolean") {
      return res.status(400).json({ error: "hidden must be true or false." });
    }
    await storiesRepo.setHidden(difficulty, storyId, req.body.hidden);
    invalidateCatalog();
    res.json({ success: true, difficulty, storyId, hidden: req.body.hidden });
  } catch (error) {
    console.error("setStoryVisibility error:", error);
    res.status(500).json({ error: "Failed to update story visibility." });
  }
}
