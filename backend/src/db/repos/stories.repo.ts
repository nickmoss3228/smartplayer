// db/repos/stories.repo.ts
//
// DB-backed stories from the admin Story Builder, and the two identity-keyed
// side tables (markers, visibility) that deliberately outlive them.
//
// ── The aggregate ──────────────────────────────────────────────────────────
//
// A Story in Mongo was one document three levels deep:
//
//   story -> parts[] -> { vocabulary[], phrasalVerbs[], quiz[], timeMarkers[] }
//
// and story.controller.js edited it by mutating the document and calling
// save(). Here it is five tables, so a save is a transaction. `replaceParts`
// below does the whole thing as delete-then-insert inside one transaction,
// which is the honest translation of "save() replaced the array wholesale" —
// and, unlike save(), cannot leave a story half-written if the process dies.
//
// The volume makes this affordable: ~16 stories, ≤20 parts each, ≤10 quiz
// questions per part. Nothing here needs to be clever.

import { and, asc, eq, inArray, sql } from "drizzle-orm";

import { db } from "../client.js";
import { newId } from "../ids.js";
import {
  partMarkers,
  partPhrases,
  story,
  storyPart,
  storyPartMarker,
  storyPartQuiz,
  storyPartVocab,
  storyVisibility,
} from "../schema.js";
import type { Tx } from "../client.js";
import type { Difficulty, Story } from "../schema.js";

// ── The shape the Story Builder and the player both speak ───────────────────
//
// Deliberately the SAME shape the Mongoose document had, so controllers and the
// frontend contract do not change with the storage. The mapping between this
// and the five tables lives here and nowhere else.

export interface TimeMarker {
  time: number;
  label?: string;
  color?: string;
}

/** A rectangle on an image, as fractions of its width and height (0–1). */
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * A word's picture. `box` crops it out of `url` (a comic page, or a sheet with
 * one picture per word); null means the whole image. `aspect` is the crop's
 * width / height in pixels — set with the box, null without one — so the
 * player can lay the crop out before the image has loaded.
 */
export interface VocabImage {
  url: string;
  box: Box | null;
  aspect: number | null;
}

export interface VocabEntry {
  word: string;
  definition?: string;
  audioKey: string;
  audioUrl?: string | null;
  image?: VocabImage | null;
  /** Where the word is said in the part's transcript, as written there. Null: found from audioKey. */
  anchor?: string | null;
}

/**
 * "Where did it happen?" on the comic page: the panels as boxes, and the
 * stretches of the part's audio (seconds) that each belongs to. `panel` is an
 * index into `panels`.
 */
export interface PanelQuiz {
  panels: Box[];
  clips: { start: number; end: number; panel: number }[];
}

export const PANEL_QUIZ_MAX_PANELS = 24;
export const PANEL_QUIZ_MAX_CLIPS = 60;

/** The speeds a part gets a pre-made slowed copy for, as the keys of SlowAudio.copies. */
export const SLOW_SPEEDS = ["0.65", "0.8"] as const;

/**
 * Pre-made slowed copies of a part's audio (see story_part.slow_audio).
 * `source` is the part's audioUrl, `?v=` version included, at the moment the
 * copies were made; copies whose source no longer matches are stale.
 */
export interface SlowAudio {
  source: string;
  copies: Partial<Record<(typeof SLOW_SPEEDS)[number], string>>;
}

export interface QuizQuestion {
  question: string;
  options: string[];
  correctAnswer: number;
  referenceTime?: number;
  audio?: { fast: string | null; slow: string | null };
}

export interface LocalizedPair {
  en: string;
  ru: string;
}

/**
 * The "before you listen" card the level page opens when a part is tapped
 * (StoryPreviewModal). Both locales travel together: the card is authored in
 * one Builder panel, side by side, and the dialog picks the reader's language.
 * Named `intro` rather than `preview` — see the story_part.intro column.
 */
export interface PartIntro {
  title: LocalizedPair;
  description: LocalizedPair;
  grammar: { en: string[]; ru: string[] };
  tip: LocalizedPair;
  /** A dedicated header image. Null means "use the part's comic page". */
  imageUrl: string | null;
  /** Measured from the part's audio in the Builder, so the card can say how long it is. */
  durationSeconds: number | null;
}

/**
 * One character of a story, as the level page shows it: a portrait, a name, a
 * one-line role and a few sentences about them, in both locales. `firstPart`
 * is where they first appear — the page keeps them a silhouette until the
 * student gets there. Stored as the story.cast_members jsonb array.
 */
export interface CastMember {
  /** Stable slug, unique within the story; names the portrait's storage key. */
  key: string;
  name: LocalizedPair;
  role: LocalizedPair;
  bio: LocalizedPair;
  imageUrl: string | null;
  firstPart: number;
}

/** The slug rule for CastMember.key — also checked by the controller. */
export const CAST_KEY_PATTERN = /^[a-z0-9][a-z0-9-]{0,39}$/;
export const CAST_MAX_MEMBERS = 12;

export interface StoryPartInput {
  partNumber: number;
  title?: string;
  audioUrl?: string | null;
  helpAudio?: string[];
  comicUrl?: string | null;
  timeMarkers?: TimeMarker[];
  vocabulary?: VocabEntry[];
  phrasalVerbs?: VocabEntry[];
  quiz?: QuizQuestion[];
  intro?: PartIntro | null;
  panelQuiz?: PanelQuiz | null;
  slowAudio?: SlowAudio | null;
  /** What is said, for the word window's shape. Never sent to the player as text. */
  transcript?: string | null;
  /** The transcript in Russian, paragraph for paragraph. Sent only inside a part's handout. */
  translation?: string | null;
}

/** Longest transcript a part may store. The longest real one is under 4 000 characters. */
export const TRANSCRIPT_MAX_LENGTH = 20_000;

export interface StoryAggregate extends Story {
  parts: Required<StoryPartInput>[];
}

// ── Reads ───────────────────────────────────────────────────────────────────

export async function findByIdentity(
  difficulty: Difficulty,
  storyId: string,
  tx: Tx = db(),
): Promise<Story | null> {
  const [row] = await tx
    .select()
    .from(story)
    .where(and(eq(story.difficulty, difficulty), eq(story.storyId, storyId)));
  return row ?? null;
}

/**
 * A PUBLISHED story by slug. The player-facing reads all go through this: a
 * draft must never shadow the built-in static version of a story, so an
 * unpublished row is invisible here (see helpers/storyLookup.js).
 */
export async function findPublishedByIdentity(
  difficulty: Difficulty,
  storyId: string,
  tx: Tx = db(),
): Promise<Story | null> {
  const [row] = await tx
    .select()
    .from(story)
    .where(and(eq(story.difficulty, difficulty), eq(story.storyId, storyId), eq(story.published, true)));
  return row ?? null;
}

/**
 * A published story with all of its parts, vocab, quiz and markers.
 *
 * Returns null for a `contentSource: 'builtin'` row. Such a row is a CATALOG
 * entry — it prices leo/maya/daniel and carries the title an admin edited —
 * but its audio, comics and quizzes still live in src/assets and quizData.js.
 * Handing back its (empty) parts would blank the story: comic pages gone,
 * quizzes gone. Null sends every caller to the static files, which is where
 * that content actually is. See helpers/storyLookup.js.
 */
export async function loadPublishedAggregate(
  difficulty: Difficulty,
  storyId: string,
  tx: Tx = db(),
): Promise<StoryAggregate | null> {
  const head = await findPublishedByIdentity(difficulty, storyId, tx);
  if (!head || head.contentSource !== "db") return null;
  return loadAggregate(head.id, tx);
}

/** One quiz question as storyLookup.js serves it (same shape as StoryAggregate's part.quiz). */
export interface PublishedQuizQuestion {
  question: string;
  options: string[];
  correctAnswer: number;
  referenceTime: number | null;
  audio: { fast: string | null; slow: string | null };
}

/**
 * Just one part's quiz of a published story — three small queries instead of
 * loadPublishedAggregate's six, for the answer-check path (once per question).
 *
 * Same null rule as loadPublishedAggregate: null when there is no published
 * `contentSource: 'db'` story, so the caller falls back to the static files.
 * For a DB story, a part that does not exist reads as an empty quiz.
 */
export async function loadPublishedPartQuiz(
  difficulty: Difficulty,
  storyId: string,
  partNumber: number,
  tx: Tx = db(),
): Promise<PublishedQuizQuestion[] | null> {
  const head = await findPublishedByIdentity(difficulty, storyId, tx);
  if (!head || head.contentSource !== "db") return null;

  // A non-integer part number (NaN from a bad URL) is no part, not a query error.
  if (!Number.isInteger(partNumber)) return [];

  const [part] = await tx
    .select({ id: storyPart.id })
    .from(storyPart)
    .where(and(eq(storyPart.storyPk, head.id), eq(storyPart.partNumber, partNumber)));
  if (!part) return [];

  const rows = await tx
    .select()
    .from(storyPartQuiz)
    .where(eq(storyPartQuiz.partPk, part.id))
    .orderBy(asc(storyPartQuiz.ordinal));
  return rows.map((q) => ({
    question: q.question,
    options: q.options,
    correctAnswer: q.correctAnswer,
    referenceTime: q.referenceTime,
    audio: { fast: q.audioFast, slow: q.audioSlow },
  }));
}

/** What the experience rules need of one published part: null as loadPublishedPartQuiz. */
export async function loadPublishedPartShape(
  difficulty: Difficulty,
  storyId: string,
  partNumber: number,
  tx: Tx = db(),
): Promise<{ markers: number[]; hasComicQuiz: boolean; sosClips: number[] } | null> {
  const head = await findPublishedByIdentity(difficulty, storyId, tx);
  if (!head || head.contentSource !== "db") return null;
  const [part] = await tx
    .select({ id: storyPart.id, panelQuiz: storyPart.panelQuiz, helpAudio: storyPart.helpAudio })
    .from(storyPart)
    .where(and(eq(storyPart.storyPk, head.id), eq(storyPart.partNumber, partNumber)));
  if (!part) return { markers: [], hasComicQuiz: false, sosClips: [] };
  const rows = await tx
    .select({ time: storyPartMarker.time })
    .from(storyPartMarker)
    .where(eq(storyPartMarker.partPk, part.id))
    .orderBy(asc(storyPartMarker.ordinal));
  return {
    markers: rows.map((r) => r.time),
    hasComicQuiz: (part.panelQuiz?.clips.length ?? 0) > 0,
    // Sentences that have a clip; "" is one never recorded.
    sosClips: part.helpAudio.flatMap((url, i) => (url ? [i] : [])),
  };
}

export async function findByPk(id: string, tx: Tx = db()): Promise<Story | null> {
  const [row] = await tx.select().from(story).where(eq(story.id, id));
  return row ?? null;
}

export async function list(
  options: { difficulty?: Difficulty; publishedOnly?: boolean } = {},
  tx: Tx = db(),
): Promise<Story[]> {
  const filters = [];
  if (options.difficulty) filters.push(eq(story.difficulty, options.difficulty));
  if (options.publishedOnly) filters.push(eq(story.published, true));

  return tx
    .select()
    .from(story)
    .where(filters.length ? and(...filters) : undefined)
    .orderBy(asc(story.storyId));
}

/** A part as the shelf shows it. */
export interface PartCard {
  partNumber: number;
  title: LocalizedPair;
  comicUrl: string | null;
}

/**
 * Every part of a difficulty's published stories, by story row id, in part
 * order. One query for the whole shelf, naming its columns: whole part rows are
 * heavy (transcripts, translations).
 */
export async function listPartCards(difficulty: Difficulty, tx: Tx = db()): Promise<Map<string, PartCard[]>> {
  const rows = await tx
    .select({
      storyPk: story.id,
      partNumber: storyPart.partNumber,
      title: storyPart.title,
      intro: storyPart.intro,
      comicUrl: storyPart.comicUrl,
    })
    .from(storyPart)
    .innerJoin(story, eq(story.id, storyPart.storyPk))
    .where(and(eq(story.difficulty, difficulty), eq(story.published, true)))
    .orderBy(asc(storyPart.partNumber));

  const byStory = new Map<string, PartCard[]>();
  for (const row of rows) {
    const cards = byStory.get(row.storyPk) ?? [];
    // The card's title in each language, else the track name.
    const name = (locale: "en" | "ru") => row.intro?.title?.[locale]?.trim() || row.title.trim();
    cards.push({ partNumber: row.partNumber, title: { en: name("en"), ru: name("ru") }, comicUrl: row.comicUrl });
    byStory.set(row.storyPk, cards);
  }
  return byStory;
}

/**
 * Load a story with everything hanging off it.
 *
 * Four queries rather than one giant join: joining parts to three independent
 * child collections multiplies rows (10 vocab x 10 quiz x 8 markers = 800 rows
 * for one part) and then needs de-duplicating in JavaScript. Four small
 * indexed reads assembled in memory is both faster and comprehensible.
 */
export async function loadAggregate(id: string, tx: Tx = db()): Promise<StoryAggregate | null> {
  const head = await findByPk(id, tx);
  if (!head) return null;

  const parts = await tx
    .select()
    .from(storyPart)
    .where(eq(storyPart.storyPk, id))
    .orderBy(asc(storyPart.partNumber));

  const partIds = parts.map((p) => p.id);
  if (partIds.length === 0) return { ...head, parts: [] };

  const vocabQuery = () =>
    tx
      .select()
      .from(storyPartVocab)
      .where(inArray(storyPartVocab.partPk, partIds))
      .orderBy(asc(storyPartVocab.ordinal));
  const quizQuery = () =>
    tx
      .select()
      .from(storyPartQuiz)
      .where(inArray(storyPartQuiz.partPk, partIds))
      .orderBy(asc(storyPartQuiz.ordinal));
  const markerQuery = () =>
    tx
      .select()
      .from(storyPartMarker)
      .where(inArray(storyPartMarker.partPk, partIds))
      .orderBy(asc(storyPartMarker.ordinal));

  // Concurrent on the pool, sequential inside a transaction. A transaction is
  // ONE connection, and overlapping queries on a single pg client are
  // deprecated (removed in pg@9) — this path runs inside mutateStory's lock.
  const [vocabRows, quizRows, markerRows] =
    tx === db()
      ? await Promise.all([vocabQuery(), quizQuery(), markerQuery()])
      : [await vocabQuery(), await quizQuery(), await markerQuery()];

  const byPart = <T extends { partPk: string }>(rows: T[], partPk: string) =>
    rows.filter((r) => r.partPk === partPk);

  return {
    ...head,
    parts: parts.map((part) => ({
      partNumber: part.partNumber,
      title: part.title,
      audioUrl: part.audioUrl,
      helpAudio: part.helpAudio,
      comicUrl: part.comicUrl,
      intro: part.intro ?? null,
      panelQuiz: part.panelQuiz ?? null,
      slowAudio: part.slowAudio ?? null,
      transcript: part.transcript ?? null,
      translation: part.translation ?? null,
      timeMarkers: byPart(markerRows, part.id).map((m) => ({
        time: m.time,
        label: m.label,
        color: m.color,
      })),
      vocabulary: byPart(vocabRows, part.id)
        .filter((v) => v.kind === "vocabulary")
        .map(toVocabEntry),
      phrasalVerbs: byPart(vocabRows, part.id)
        .filter((v) => v.kind === "phrasal")
        .map(toVocabEntry),
      quiz: byPart(quizRows, part.id).map((q) => ({
        question: q.question,
        options: q.options,
        correctAnswer: q.correctAnswer,
        referenceTime: q.referenceTime,
        audio: { fast: q.audioFast, slow: q.audioSlow },
      })),
    })),
  };
}

function toVocabEntry(row: {
  word: string;
  definition: string;
  audioKey: string;
  audioUrl: string | null;
  image: VocabImage | null;
  anchor: string | null;
}): VocabEntry {
  return {
    word: row.word,
    definition: row.definition,
    audioKey: row.audioKey,
    audioUrl: row.audioUrl,
    image: row.image ?? null,
    anchor: row.anchor ?? null,
  };
}

/**
 * Every vocabulary key the DB knows about — the anti-fraud catalogue.
 *
 * Was `Story.distinct("parts.vocabulary.audioKey")`, a distinct over a doubly
 * nested array. Now an index-only scan of one column. Keep the 5-minute cache
 * and stampede collapse in helpers/vocabKeyCatalog.js: this is cheap, but it
 * runs on a request path and cheap is not free.
 */
export async function distinctVocabKeys(
  kind: "vocabulary" | "phrasal",
  tx: Tx = db(),
): Promise<string[]> {
  const rows = await tx
    .selectDistinct({ audioKey: storyPartVocab.audioKey })
    .from(storyPartVocab)
    .where(eq(storyPartVocab.kind, kind));
  return rows.map((r) => r.audioKey);
}

/** One place a word appears: the копилка's row for it. */
export interface VocabPlace {
  key: string;
  word: string;
  kind: "vocabulary" | "phrasal";
  audioUrl: string | null;
  difficulty: string;
  storyId: string;
  storyName: string;
  storyTitle: { en: string; ru: string };
  partNumber: number;
  partTitle: string;
  /** The part's name in both locales, from its "before you listen" card, when it has one. */
  partTitleLocalized: { en: string; ru: string } | null;
}

/**
 * Every place in a PUBLISHED story where one of these keys is a word, in story
 * and part order. Keys are lowercased audioKeys, the same as user_learned_word.
 * The caller decides which of these places the student may see.
 */
export async function vocabPlaces(keys: readonly string[], tx: Tx = db()): Promise<VocabPlace[]> {
  const unique = [...new Set(keys.map((k) => k.toLowerCase()).filter(Boolean))];
  if (unique.length === 0) return [];
  const rows = await tx
    .select({
      key: sql<string>`lower(${storyPartVocab.audioKey})`,
      word: storyPartVocab.word,
      kind: storyPartVocab.kind,
      audioUrl: storyPartVocab.audioUrl,
      difficulty: story.difficulty,
      storyId: story.storyId,
      storyName: story.storyName,
      titleEn: story.titleEn,
      titleRu: story.titleRu,
      partNumber: storyPart.partNumber,
      partTitle: storyPart.title,
      intro: storyPart.intro,
    })
    .from(storyPartVocab)
    .innerJoin(storyPart, eq(storyPart.id, storyPartVocab.partPk))
    .innerJoin(story, eq(story.id, storyPart.storyPk))
    .where(and(eq(story.published, true), inArray(sql`lower(${storyPartVocab.audioKey})`, unique)))
    .orderBy(asc(story.difficulty), asc(story.storyId), asc(storyPart.partNumber), asc(storyPartVocab.ordinal));

  return rows.map((r) => ({
    key: r.key,
    word: r.word,
    kind: r.kind as VocabPlace["kind"],
    audioUrl: r.audioUrl,
    difficulty: r.difficulty,
    storyId: r.storyId,
    storyName: r.storyName,
    storyTitle: { en: r.titleEn, ru: r.titleRu },
    partNumber: r.partNumber,
    partTitle: r.partTitle,
    partTitleLocalized: r.intro?.title ?? null,
  }));
}

// ── Writes ──────────────────────────────────────────────────────────────────

export async function upsertHead(
  // castMembers is optional: the catalog seeders write a story's head without
  // knowing its cast, and leaving it out of the conflict update keeps it.
  input: Omit<Story, "id" | "createdAt" | "updatedAt" | "castMembers"> & {
    id?: string;
    castMembers?: Story["castMembers"];
  },
  tx: Tx = db(),
): Promise<Story> {
  const { id: providedId, ...values } = input;

  const [row] = await tx
    .insert(story)
    .values({ id: providedId ?? newId(), ...values })
    .onConflictDoUpdate({
      target: [story.difficulty, story.storyId],
      set: { ...values, updatedAt: new Date() },
    })
    .returning();

  if (!row) throw new Error("[stories] upsertHead wrote no row");
  return row;
}

/**
 * Replace every part of a story, and everything hanging off those parts.
 *
 * MUST run in a transaction — pass one in. The delete and the re-insert are
 * not independently meaningful, and a crash between them leaves a published
 * story with no content at all.
 *
 * The child rows go with the parts by ON DELETE CASCADE, so this deletes one
 * level and the database handles the rest.
 */
export async function replaceParts(
  storyPk: string,
  parts: readonly StoryPartInput[],
  tx: Tx,
): Promise<void> {
  await tx.delete(storyPart).where(eq(storyPart.storyPk, storyPk));
  if (parts.length === 0) return;

  const partRows = parts.map((part) => ({
    id: newId(),
    storyPk,
    partNumber: part.partNumber,
    title: part.title ?? "",
    audioUrl: part.audioUrl ?? null,
    helpAudio: part.helpAudio ?? [],
    comicUrl: part.comicUrl ?? null,
    intro: part.intro ?? null,
    panelQuiz: part.panelQuiz ?? null,
    slowAudio: part.slowAudio ?? null,
    transcript: part.transcript ?? null,
    translation: part.translation ?? null,
  }));

  await tx.insert(storyPart).values(partRows);

  const vocabRows = parts.flatMap((part, i) => {
    const partPk = partRows[i]!.id;
    const of = (entries: readonly VocabEntry[] | undefined, kind: "vocabulary" | "phrasal") =>
      (entries ?? []).map((entry, ordinal) => ({
        id: newId(),
        partPk,
        kind,
        ordinal,
        word: entry.word,
        definition: entry.definition ?? "",
        audioKey: entry.audioKey,
        audioUrl: entry.audioUrl ?? null,
        image: entry.image ?? null,
        anchor: entry.anchor ?? null,
      }));
    return [...of(part.vocabulary, "vocabulary"), ...of(part.phrasalVerbs, "phrasal")];
  });

  const quizRows = parts.flatMap((part, i) =>
    (part.quiz ?? []).map((q, ordinal) => ({
      id: newId(),
      partPk: partRows[i]!.id,
      ordinal,
      question: q.question,
      options: q.options,
      correctAnswer: q.correctAnswer,
      referenceTime: q.referenceTime ?? 0,
      audioFast: q.audio?.fast ?? null,
      audioSlow: q.audio?.slow ?? null,
    })),
  );

  const markerRows = parts.flatMap((part, i) =>
    (part.timeMarkers ?? []).map((m, ordinal) => ({
      id: newId(),
      partPk: partRows[i]!.id,
      ordinal,
      time: m.time,
      label: m.label ?? "",
      color: m.color ?? "red",
    })),
  );

  if (vocabRows.length) await tx.insert(storyPartVocab).values(vocabRows);
  if (quizRows.length) await tx.insert(storyPartQuiz).values(quizRows);
  if (markerRows.length) await tx.insert(storyPartMarker).values(markerRows);
}

export async function setPublished(
  id: string,
  published: boolean,
  tx: Tx = db(),
): Promise<number> {
  const result = await tx
    .update(story)
    .set({ published, updatedAt: new Date() })
    .where(eq(story.id, id));
  return result.rowCount ?? 0;
}

export async function remove(id: string, tx: Tx = db()): Promise<number> {
  // Parts and their children cascade. part_markers and story_visibility do
  // NOT — they have no foreign key here precisely so that deleting a story
  // cannot destroy hand-placed markers. See the schema.
  const result = await tx.delete(story).where(eq(story.id, id));
  return result.rowCount ?? 0;
}

// ── part_markers: the durable copy ──────────────────────────────────────────

/**
 * Remember a part's markers.
 *
 * An empty list is stored as readily as a full one: clearing markers is a real
 * edit, and refusing to record it would resurrect deleted markers on the next
 * import. Protection against ACCIDENTAL loss belongs at the restore end, which
 * only ever fills a gap — see helpers/markerRestore.js.
 */
export async function rememberMarkers(
  difficulty: Difficulty,
  storyId: string,
  partNumber: number,
  timeMarkers: readonly TimeMarker[] = [],
  tx: Tx = db(),
): Promise<void> {
  await tx
    .insert(partMarkers)
    .values({ difficulty, storyId, partNumber, timeMarkers: [...timeMarkers] })
    .onConflictDoUpdate({
      target: [partMarkers.difficulty, partMarkers.storyId, partMarkers.partNumber],
      set: { timeMarkers: [...timeMarkers], updatedAt: new Date() },
    });
}

/** Previously saved markers for a story, as partNumber -> markers. */
export async function recallMarkers(
  difficulty: Difficulty,
  storyId: string,
  tx: Tx = db(),
): Promise<Record<number, TimeMarker[]>> {
  const rows = await tx
    .select()
    .from(partMarkers)
    .where(and(eq(partMarkers.difficulty, difficulty), eq(partMarkers.storyId, storyId)));

  return Object.fromEntries(rows.map((r) => [r.partNumber, r.timeMarkers]));
}

// ── part_phrases ────────────────────────────────────────────────────────────

export interface PartPhrase {
  n: number;
  start: number;
  text: string;
}

/** The aligned text of each phrase of a part (scripts/alignPhrases.py), or []. */
export async function partPhraseList(
  difficulty: Difficulty,
  storyId: string,
  partNumber: number,
  tx: Tx = db(),
): Promise<PartPhrase[]> {
  const [row] = await tx
    .select({ phrases: partPhrases.phrases })
    .from(partPhrases)
    .where(
      and(
        eq(partPhrases.difficulty, difficulty),
        eq(partPhrases.storyId, storyId),
        eq(partPhrases.partNumber, partNumber),
      ),
    );
  return row?.phrases ?? [];
}

export async function savePartPhrases(
  difficulty: Difficulty,
  storyId: string,
  partNumber: number,
  phrases: readonly PartPhrase[],
  tx: Tx = db(),
): Promise<void> {
  await tx
    .insert(partPhrases)
    .values({ difficulty, storyId, partNumber, phrases: [...phrases] })
    .onConflictDoUpdate({
      target: [partPhrases.difficulty, partPhrases.storyId, partPhrases.partNumber],
      set: { phrases: [...phrases], updatedAt: new Date() },
    });
}

/** The vocabulary words of one part: the English key and the Russian. */
export async function partVocabWords(
  difficulty: Difficulty,
  storyId: string,
  partNumber: number,
  tx: Tx = db(),
): Promise<{ key: string; word: string }[]> {
  return tx
    .select({ key: storyPartVocab.audioKey, word: storyPartVocab.word })
    .from(storyPartVocab)
    .innerJoin(storyPart, eq(storyPart.id, storyPartVocab.partPk))
    .innerJoin(story, eq(story.id, storyPart.storyPk))
    .where(
      and(
        eq(story.difficulty, difficulty),
        eq(story.storyId, storyId),
        eq(storyPart.partNumber, partNumber),
      ),
    )
    .orderBy(storyPartVocab.kind, storyPartVocab.ordinal);
}

// ── story_visibility ────────────────────────────────────────────────────────

export async function setHidden(
  difficulty: Difficulty,
  storyId: string,
  hidden: boolean,
  tx: Tx = db(),
): Promise<void> {
  await tx
    .insert(storyVisibility)
    .values({ difficulty, storyId, hidden })
    .onConflictDoUpdate({
      target: [storyVisibility.difficulty, storyVisibility.storyId],
      set: { hidden, updatedAt: new Date() },
    });
}

/**
 * Slugs hidden for a difficulty.
 *
 * An absent row means visible, so a new story appears without needing a row,
 * and losing this table makes everything visible rather than making the app
 * look empty.
 */
export async function hiddenStoryIds(
  difficulty: Difficulty,
  tx: Tx = db(),
): Promise<string[]> {
  const rows = await tx
    .select({ storyId: storyVisibility.storyId })
    .from(storyVisibility)
    .where(and(eq(storyVisibility.difficulty, difficulty), eq(storyVisibility.hidden, true)));
  return rows.map((r) => r.storyId);
}

// ── The Story Builder's JSON ────────────────────────────────────────────────
//
// The admin Story Builder and the public story endpoints were written against
// the Mongoose document: `_id`, and `localized` as a nested object. These map
// the tables to exactly that shape and back, so the frontend contract does not
// move with the storage.

const STORY_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

type FullPart = Required<StoryPartInput>;

export interface StoryJson {
  _id: string;
  difficulty: string;
  storyId: string;
  storyName: string;
  description: string;
  localized: { title: { en: string; ru: string }; description: { en: string; ru: string } };
  characterIcon: string;
  totalParts: number;
  category: string | null;
  coverUrl: string | null;
  published: boolean;
  cast: CastMember[];
  // Catalog. See the `story` table in schema.ts for what each one decides.
  contentSource: "db" | "builtin";
  character: string;
  paid: boolean;
  ready: boolean;
  priceMinor: number | null;
  freeParts: number | null;
  previewSeconds: number | null;
  createdAt: Date;
  updatedAt: Date;
  parts?: FullPart[];
}

export interface StoryWriteInput {
  difficulty: Difficulty;
  storyId: string;
  storyName: string;
  description?: string;
  localized?: { title?: { en?: string; ru?: string }; description?: { en?: string; ru?: string } };
  characterIcon?: string;
  totalParts: number;
  category?: string | null;
  coverUrl?: string | null;
  published?: boolean;
  cast?: unknown;
  // Catalog — all optional, all defaulted in headColumns().
  contentSource?: "db" | "builtin";
  character?: string;
  paid?: boolean;
  ready?: boolean;
  priceMinor?: number | null;
  freeParts?: number | null;
  previewSeconds?: number | null;
  parts: StoryPartInput[];
}

export function toStoryJson(head: Story, parts?: FullPart[]): StoryJson {
  return {
    _id: head.id,
    difficulty: head.difficulty,
    storyId: head.storyId,
    storyName: head.storyName,
    description: head.description,
    localized: {
      title: { en: head.titleEn, ru: head.titleRu },
      description: { en: head.descriptionEn, ru: head.descriptionRu },
    },
    characterIcon: head.characterIcon,
    totalParts: head.totalParts,
    category: head.category,
    coverUrl: head.coverUrl,
    published: head.published,
    cast: head.castMembers ?? [],
    contentSource: head.contentSource as "db" | "builtin",
    character: head.character,
    paid: head.paid,
    ready: head.ready,
    priceMinor: head.priceMinor,
    freeParts: head.freeParts,
    previewSeconds: head.previewSeconds,
    createdAt: head.createdAt,
    updatedAt: head.updatedAt,
    ...(parts ? { parts } : {}),
  };
}

/**
 * Update ONLY the catalog columns of a story, by slug.
 *
 * Deliberately narrow. The seed scripts need to fix a story's pricing without
 * going near its content, its text, or its content_source — a story whose parts
 * were imported into the builder must keep them, and an upsert of the whole row
 * would rewrite fields the admin panel owns.
 */
export async function setCatalogFields(
  difficulty: Difficulty,
  storyId: string,
  fields: Partial<{
    character: string;
    paid: boolean;
    ready: boolean;
    priceMinor: number | null;
    freeParts: number | null;
    previewSeconds: number | null;
    published: boolean;
  }>,
  tx: Tx = db(),
): Promise<Story | null> {
  if (Object.keys(fields).length === 0) return null;
  const [row] = await tx
    .update(story)
    .set({ ...fields, updatedAt: new Date() })
    .where(and(eq(story.difficulty, difficulty), eq(story.storyId, storyId)))
    .returning();
  return row ?? null;
}

/**
 * Every story the catalog should price, in the shape config/priceCatalog.js's
 * buildCatalog() expects.
 *
 * `published` is the switch: an unpublished story is a draft, and a draft is
 * not in the catalog at all — not sold, not listed, and (because accessFor
 * refuses what the catalog does not know) not playable. That is what makes the
 * Story Builder's publish toggle the single act that puts a story in front of
 * learners.
 */
export async function catalogRows(tx: Tx = db()): Promise<
  {
    key: string;
    character: string;
    parts: number;
    category: string;
    ready: boolean;
    paid: boolean;
    priceMinor: number | null;
    freeParts: number | null;
    previewSeconds: number | null;
    /** Total listening time, summed from each part's card; null if any part is unmeasured. */
    durationSeconds: number | null;
  }[]
> {
  // One row per story: the sum of its parts' measured lengths, or NULL when
  // any part has none — a total that silently skips a part would understate it.
  const durations = tx
    .select({
      storyPk: storyPart.storyPk,
      total: sql<string | null>`case when bool_or((${storyPart.intro} ->> 'durationSeconds') is null) then null else sum((${storyPart.intro} ->> 'durationSeconds')::numeric) end`.as(
        "total",
      ),
    })
    .from(storyPart)
    .groupBy(storyPart.storyPk)
    .as("durations");

  const rows = await tx
    .select({
      difficulty: story.difficulty,
      storyId: story.storyId,
      character: story.character,
      totalParts: story.totalParts,
      category: story.category,
      ready: story.ready,
      paid: story.paid,
      priceMinor: story.priceMinor,
      freeParts: story.freeParts,
      previewSeconds: story.previewSeconds,
      durationTotal: durations.total,
    })
    .from(story)
    .leftJoin(durations, eq(durations.storyPk, story.id))
    .where(eq(story.published, true))
    .orderBy(asc(story.difficulty), asc(story.storyId));

  return rows.map((r) => ({
    key: `${r.difficulty}/${r.storyId}`,
    character: r.character,
    parts: r.totalParts,
    category: r.category ?? "general",
    ready: r.ready,
    paid: r.paid,
    priceMinor: r.priceMinor,
    freeParts: r.freeParts,
    previewSeconds: r.previewSeconds,
    durationSeconds: r.durationTotal === null ? null : Math.round(Number(r.durationTotal)),
  }));
}

function headColumns(input: StoryWriteInput | StoryJson) {
  return {
    difficulty: input.difficulty as Difficulty,
    storyId: input.storyId,
    storyName: input.storyName,
    description: input.description ?? "",
    titleEn: input.localized?.title?.en ?? "",
    titleRu: input.localized?.title?.ru ?? "",
    descriptionEn: input.localized?.description?.en ?? "",
    descriptionRu: input.localized?.description?.ru ?? "",
    characterIcon: input.characterIcon ?? "📖",
    totalParts: input.totalParts,
    category: input.category ?? null,
    coverUrl: input.coverUrl ?? null,
    published: Boolean(input.published),
    castMembers: normalizeCast(input.cast, input.totalParts),
    // Catalog. `??` throughout, never `||`: 0 is a legitimate freeParts (a
    // story that gives nothing away) and would otherwise collapse to "derive
    // it", quietly handing out the length-based 3 free parts instead.
    contentSource: input.contentSource ?? "db",
    character: input.character ?? "",
    paid: input.paid ?? true,
    ready: input.ready ?? true,
    priceMinor: input.priceMinor ?? null,
    freeParts: input.freeParts ?? null,
    previewSeconds: input.previewSeconds ?? null,
  };
}

/**
 * A part intro in its one stored shape, or null when nothing was written.
 *
 * Coerces rather than validates — the controller has already refused anything
 * malformed with a message. This is what makes an import, a Builder save and a
 * row written by hand all store the same thing: both locales present, strings
 * trimmed, empty grammar lines dropped. A card with no text and no image is
 * null, so "cleared every field" and "never written" are the same state and
 * the level page falls back the same way for both.
 */
export function normalizePartIntro(input: unknown): PartIntro | null {
  if (!input || typeof input !== "object") return null;
  const raw = input as Record<string, unknown>;

  const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");
  const pair = (value: unknown): LocalizedPair => {
    const obj = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
    return { en: text(obj.en), ru: text(obj.ru) };
  };
  const lines = (value: unknown) =>
    Array.isArray(value) ? value.map(text).filter((line) => line.length > 0) : [];
  const grammarRaw = (raw.grammar && typeof raw.grammar === "object" ? raw.grammar : {}) as Record<
    string,
    unknown
  >;

  const duration = raw.durationSeconds;
  const intro: PartIntro = {
    title: pair(raw.title),
    description: pair(raw.description),
    grammar: { en: lines(grammarRaw.en), ru: lines(grammarRaw.ru) },
    tip: pair(raw.tip),
    imageUrl: text(raw.imageUrl) || null,
    durationSeconds:
      typeof duration === "number" && Number.isFinite(duration) && duration > 0
        ? Math.round(duration)
        : null,
  };

  const hasText =
    [intro.title, intro.description, intro.tip].some((p) => p.en || p.ru) ||
    intro.grammar.en.length > 0 ||
    intro.grammar.ru.length > 0;
  return hasText || intro.imageUrl ? intro : null;
}

/**
 * A cast list in its one stored shape.
 *
 * Coerces rather than validates, like normalizePartIntro — the controller has
 * already refused anything malformed with a message, and this makes an
 * import, a seed and a Builder save store the same thing. Strings trimmed,
 * keys lowercased, nameless or duplicate-key members dropped, firstPart
 * clamped into the story (a story that later loses parts keeps its cast
 * valid), at most CAST_MAX_MEMBERS.
 */
export function normalizeCast(input: unknown, totalParts: number): CastMember[] {
  if (!Array.isArray(input)) return [];

  const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");
  const pair = (value: unknown): LocalizedPair => {
    const obj = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
    return { en: text(obj.en), ru: text(obj.ru) };
  };
  const lastPart = Math.max(1, totalParts);

  const seen = new Set<string>();
  const cast: CastMember[] = [];
  for (const entry of input) {
    if (!entry || typeof entry !== "object") continue;
    const raw = entry as Record<string, unknown>;
    const key = text(raw.key).toLowerCase();
    const name = pair(raw.name);
    if (!CAST_KEY_PATTERN.test(key) || seen.has(key) || (!name.en && !name.ru)) continue;

    const first =
      typeof raw.firstPart === "number" && Number.isFinite(raw.firstPart) ? Math.round(raw.firstPart) : 1;
    cast.push({
      key,
      name,
      role: pair(raw.role),
      bio: pair(raw.bio),
      imageUrl: text(raw.imageUrl) || null,
      firstPart: Math.min(Math.max(1, first), lastPart),
    });
    seen.add(key);
    if (cast.length === CAST_MAX_MEMBERS) break;
  }
  return cast;
}

const finite = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
const round4 = (value: number) => Math.round(value * 10_000) / 10_000;

/**
 * A box clamped onto the image, rounded to 4 places (a hundredth of a pixel on
 * a 1000 px page); null when it is not a box at all or has no area left.
 */
export function normalizeBox(input: unknown): Box | null {
  if (!input || typeof input !== "object") return null;
  const { x, y, w, h } = input as Record<string, unknown>;
  if (![x, y, w, h].every(finite)) return null;
  const left = Math.min(Math.max(x as number, 0), 1);
  const top = Math.min(Math.max(y as number, 0), 1);
  const right = Math.min(Math.max((x as number) + (w as number), 0), 1);
  const bottom = Math.min(Math.max((y as number) + (h as number), 0), 1);
  if (right - left <= 0 || bottom - top <= 0) return null;
  return { x: round4(left), y: round4(top), w: round4(right - left), h: round4(bottom - top) };
}

/**
 * A word's picture in its one stored shape, or null for none. Coerces, like
 * normalizePartIntro — the controller has already refused a malformed one.
 * A crop without an aspect cannot be laid out, so it loses its box rather
 * than being drawn stretched.
 */
export function normalizeVocabImage(input: unknown): VocabImage | null {
  if (!input || typeof input !== "object") return null;
  const raw = input as Record<string, unknown>;
  const url = typeof raw.url === "string" ? raw.url.trim() : "";
  if (!url) return null;
  const box = normalizeBox(raw.box);
  const aspect = finite(raw.aspect) && raw.aspect > 0 ? round4(raw.aspect) : null;
  return box && aspect ? { url, box, aspect } : { url, box: null, aspect: null };
}

/**
 * A panel quiz in its one stored shape, or null for none.
 *
 * Panels that are not boxes are dropped and the clips re-pointed at the ones
 * that remain; a clip pointing nowhere, or with no length, is dropped. Clips
 * are kept in story order. A quiz left with no clip is null — there is
 * nothing to play — so "cleared it" and "never made one" read the same.
 */
export function normalizePanelQuiz(input: unknown): PanelQuiz | null {
  if (!input || typeof input !== "object") return null;
  const raw = input as Record<string, unknown>;
  const rawPanels = Array.isArray(raw.panels) ? raw.panels.slice(0, PANEL_QUIZ_MAX_PANELS) : [];

  const panels: Box[] = [];
  const newIndex = new Map<number, number>();
  rawPanels.forEach((candidate, i) => {
    const box = normalizeBox(candidate);
    if (!box) return;
    newIndex.set(i, panels.length);
    panels.push(box);
  });

  const clips = (Array.isArray(raw.clips) ? raw.clips : [])
    .map((clip) => {
      if (!clip || typeof clip !== "object") return null;
      const { start, end, panel } = clip as Record<string, unknown>;
      if (!finite(start) || !finite(end) || !Number.isInteger(panel)) return null;
      const target = newIndex.get(panel as number);
      if (target === undefined || start < 0 || end <= start) return null;
      return { start: Math.round(start * 1000) / 1000, end: Math.round(end * 1000) / 1000, panel: target };
    })
    .filter((clip): clip is PanelQuiz["clips"][number] => clip !== null)
    .sort((a, b) => a.start - b.start)
    .slice(0, PANEL_QUIZ_MAX_CLIPS);

  return panels.length > 0 && clips.length > 0 ? { panels, clips } : null;
}

/**
 * Slowed copies in their one stored shape, or null for none. Keeps only the
 * speeds in SLOW_SPEEDS with an https URL; no copy left means null.
 */
export function normalizeSlowAudio(input: unknown): SlowAudio | null {
  if (!input || typeof input !== "object") return null;
  const { source, copies } = input as Record<string, unknown>;
  const isUrl = (v: unknown): v is string => typeof v === "string" && /^https:\/\/\S{1,2040}$/.test(v);
  if (!isUrl(source) || !copies || typeof copies !== "object") return null;
  const kept: SlowAudio["copies"] = {};
  for (const speed of SLOW_SPEEDS) {
    const url = (copies as Record<string, unknown>)[speed];
    if (isUrl(url)) kept[speed] = url;
  }
  return Object.keys(kept).length > 0 ? { source, copies: kept } : null;
}

/** The copies that still match the part's audio, by speed; empty when none do. */
export function freshSlowCopies(part: { audioUrl?: string | null; slowAudio?: SlowAudio | null }): SlowAudio["copies"] {
  const slow = part.slowAudio;
  return slow && part.audioUrl && slow.source === part.audioUrl ? { ...slow.copies } : {};
}

/** A trimmed transcript, or null for an empty or non-string one. Overlong text is cut, not refused. */
export function normalizeTranscript(input: unknown): string | null {
  if (typeof input !== "string") return null;
  const text = input.replace(/\r\n?/g, "\n").trim();
  return text ? text.slice(0, TRANSCRIPT_MAX_LENGTH) : null;
}

function normalizeAnchor(input: unknown): string | null {
  if (typeof input !== "string") return null;
  const text = input.replace(/\s+/g, " ").trim();
  return text ? text.slice(0, 120) : null;
}

/**
 * The trims and defaults Mongoose applied on save (`trim: true` on part title,
 * vocab word and audioKey). Applied on every write so a Builder save and an
 * import store the same thing.
 */
function normalizeParts(parts: readonly StoryPartInput[]): StoryPartInput[] {
  const vocab = (list: readonly VocabEntry[] | undefined) =>
    (list ?? []).map((entry) => ({
      word: String(entry.word ?? "").trim(),
      definition: entry.definition ?? "",
      audioKey: String(entry.audioKey ?? "").trim(),
      audioUrl: entry.audioUrl ?? null,
      image: normalizeVocabImage(entry.image),
      anchor: normalizeAnchor(entry.anchor),
    }));

  return parts.map((part) => ({
    partNumber: part.partNumber,
    title: typeof part.title === "string" ? part.title.trim() : "",
    audioUrl: part.audioUrl ?? null,
    helpAudio: part.helpAudio ?? [],
    comicUrl: part.comicUrl ?? null,
    intro: normalizePartIntro(part.intro),
    panelQuiz: normalizePanelQuiz(part.panelQuiz),
    slowAudio: normalizeSlowAudio(part.slowAudio),
    transcript: normalizeTranscript(part.transcript),
    // Same rules as the transcript it translates.
    translation: normalizeTranscript(part.translation),
    timeMarkers: part.timeMarkers ?? [],
    vocabulary: vocab(part.vocabulary),
    phrasalVerbs: vocab(part.phrasalVerbs),
    quiz: part.quiz ?? [],
  }));
}

/** One story with its parts, as JSON; null for a malformed or unknown id. */
export async function loadStoryJson(id: unknown, tx: Tx = db()): Promise<StoryJson | null> {
  if (typeof id !== "string" || !STORY_UUID.test(id)) return null;
  const aggregate = await loadAggregate(id, tx);
  return aggregate ? toStoryJson(aggregate, aggregate.parts) : null;
}

/** Story heads (no parts), newest first — the Builder list and the public roster. */
export async function listStoryJson(
  options: { difficulty?: string; publishedOnly?: boolean } = {},
  tx: Tx = db(),
): Promise<StoryJson[]> {
  const filters = [];
  if (options.difficulty) filters.push(eq(story.difficulty, options.difficulty));
  if (options.publishedOnly) filters.push(eq(story.published, true));

  const rows = await tx
    .select()
    .from(story)
    .where(filters.length ? and(...filters) : undefined)
    .orderBy(sql`${story.createdAt} DESC`);
  return rows.map((row) => toStoryJson(row));
}

/** Create a story and all of its parts in one transaction. */
export async function createStoryWithParts(input: StoryWriteInput): Promise<StoryJson> {
  return db().transaction(async (tx) => {
    const id = newId();
    await tx.insert(story).values({ id, ...headColumns(input) });
    await replaceParts(id, normalizeParts(input.parts), tx);
    const created = await loadStoryJson(id, tx);
    if (!created) throw new Error("[stories] created story could not be reloaded");
    return created;
  });
}

/** What a mutation returns to stop without writing: `{ halt: <anything> }`. */
export type StoryMutationResult = void | { halt: unknown };

/**
 * Load a story, let `mutation` change it in place, and write it back — all in
 * one transaction holding the story row.
 *
 * This is the Postgres stand-in for "find the document, edit it, save()". The
 * row lock is the part that matters: a Builder save replaces the story's parts
 * wholesale, so two admins saving different parts at the same moment would
 * otherwise overwrite each other's work. With the lock the second save waits,
 * then starts from the first one's result.
 *
 * A mutation that returns `{ halt }` writes nothing, and that value is handed
 * back — which is how a handler refuses (a missing part, a story that cannot be
 * published yet) from inside the transaction.
 *
 * @returns `{ story }` after a write, `{ halt }` after a refusal, or null when
 *   there is no such story.
 */
export async function mutateStory(
  id: unknown,
  mutation: (story: StoryJson & { parts: FullPart[] }) => StoryMutationResult | Promise<StoryMutationResult>,
): Promise<{ story: StoryJson } | { halt: unknown } | null> {
  if (typeof id !== "string" || !STORY_UUID.test(id)) return null;

  return db().transaction(async (tx) => {
    const [locked] = await tx.select({ id: story.id }).from(story).where(eq(story.id, id)).for("update");
    if (!locked) return null;

    const current = await loadStoryJson(id, tx);
    if (!current) return null;
    const editable = current as StoryJson & { parts: FullPart[] };

    const outcome = await mutation(editable);
    if (outcome && typeof outcome === "object" && "halt" in outcome) {
      return { halt: outcome.halt };
    }

    await tx
      .update(story)
      .set({ ...headColumns(editable), updatedAt: new Date() })
      .where(eq(story.id, id));
    await replaceParts(id, normalizeParts(editable.parts), tx);

    const saved = await loadStoryJson(id, tx);
    if (!saved) throw new Error("[stories] saved story could not be reloaded");
    return { story: saved };
  });
}
