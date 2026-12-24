// backend/src/api/story.ts
//
// The public story endpoints, as they travel over the wire:
//   GET /api/stories/:difficulty                                   the shelf
//   GET /api/stories/:difficulty/:storyId                          one story to play
//   GET /api/stories/:difficulty/:storyId/parts/:partNumber/handout  the part's PDF content
//
// They answer a guest and a signed-in learner differently, but with the SAME
// shape: what differs is the values (a part the caller has not paid for comes
// back emptied, `locked: true`, never dropped, so part numbers stay honest).
// See the rules at the top of wallet.ts; they apply here too.

import { z } from "zod";

/** English and Russian text, always both keys (an empty string when unwritten). */
export const LocalizedText = z.object({
  en: z.string(),
  ru: z.string(),
});
export type LocalizedText = z.infer<typeof LocalizedText>;

/** A rectangle on an image, as fractions of its width and height (0 to 1). */
export const Box = z.object({
  x: z.number(),
  y: z.number(),
  w: z.number(),
  h: z.number(),
});
export type Box = z.infer<typeof Box>;

/**
 * A word's picture, shown instead of its Russian text. `box` crops it out of
 * `url`; null means the whole image. `aspect` is the crop's width / height in pixels.
 */
export const VocabImage = z.object({
  url: z.string(),
  box: Box.nullable(),
  aspect: z.number().nullable(),
});
export type VocabImage = z.infer<typeof VocabImage>;

/**
 * "Where did it happen?" on the comic page: the panels, and which stretch of
 * the part's audio (seconds) belongs to which one. `panel` indexes `panels`.
 */
export const PanelQuiz = z.object({
  panels: z.array(Box),
  clips: z.array(z.object({ start: z.number(), end: z.number(), panel: z.number().int() })),
});
export type PanelQuiz = z.infer<typeof PanelQuiz>;

/**
 * The "before you listen" card the level page opens for a part. Named `intro`,
 * not `preview`: a part's `preview` flag already means "a timed audio sample".
 */
export const PartIntro = z.object({
  title: LocalizedText,
  description: LocalizedText,
  grammar: z.object({ en: z.array(z.string()), ru: z.array(z.string()) }),
  tip: LocalizedText,
  /** A dedicated header image; null means the part's comic page. */
  imageUrl: z.string().nullable(),
  /** Measured from the part's audio when the card was saved. */
  durationSeconds: z.number().nullable(),
});
export type PartIntro = z.infer<typeof PartIntro>;

/** One of the story's characters. `firstPart` is where they first appear. */
export const CastMember = z.object({
  key: z.string(),
  name: LocalizedText,
  role: LocalizedText,
  bio: LocalizedText,
  imageUrl: z.string().nullable(),
  firstPart: z.number().int(),
});
export type CastMember = z.infer<typeof CastMember>;

/**
 * What is said in a part, without the words of it: one array per paragraph of
 *   n > 0  a word of n letters (drawn as n dots)
 *   0      a sentence ends
 *   "key"  one of the part's words (lowercased audioKey), where it is said
 * `missing` lists the part's words the transcript does not contain.
 */
export const TextShape = z.object({
  paragraphs: z.array(z.array(z.union([z.number(), z.string()]))),
  missing: z.array(z.string()),
});
export type TextShape = z.infer<typeof TextShape>;

export const TimeMarker = z.object({
  time: z.number(),
  label: z.string(),
  color: z.string(),
});
export type TimeMarker = z.infer<typeof TimeMarker>;

/** A word of the part, as the player gets it (the transcript anchor stays on the server). */
export const PublishedVocabEntry = z.object({
  /** Russian text shown to the student. */
  word: z.string(),
  definition: z.string(),
  audioKey: z.string(),
  audioUrl: z.string().nullable(),
  image: VocabImage.nullable(),
});
export type PublishedVocabEntry = z.infer<typeof PublishedVocabEntry>;

/** A quiz question. The answer key (`correctAnswer`) is never sent. */
export const PublishedQuizQuestion = z.object({
  question: z.string(),
  options: z.array(z.string()),
  referenceTime: z.number(),
  /** Null for a clip the Builder has not uploaded yet. */
  audio: z.object({ fast: z.string().nullable(), slow: z.string().nullable() }),
});
export type PublishedQuizQuestion = z.infer<typeof PublishedQuizQuestion>;

/**
 * One part of a story. Every field is always present. For a part the caller
 * has not paid for (`locked`) only the number, title, intro and comic page
 * carry content: audioUrl is null and the lists are empty. A `preview` part is
 * audible for the story's previewSeconds, with no quiz.
 */
export const PublishedStoryPart = z.object({
  partNumber: z.number().int(),
  /** Track name; empty on parts created before the field existed. */
  title: z.string(),
  locked: z.boolean(),
  /** Only on a timed-sample part, and then always true. */
  preview: z.boolean().optional(),
  audioUrl: z.string().nullable(),
  helpAudio: z.array(z.string()),
  timeMarkers: z.array(TimeMarker),
  comicUrl: z.string().nullable(),
  intro: PartIntro.nullable(),
  vocabulary: z.array(PublishedVocabEntry),
  phrasalVerbs: z.array(PublishedVocabEntry),
  quiz: z.array(PublishedQuizQuestion),
  /** The comic-page game; null when the part has none, or is locked or a preview. */
  panelQuiz: PanelQuiz.nullable(),
  /** Slowed copies of `audioUrl` by speed ("0.65", "0.8"); empty when there are none. */
  slowCopies: z.record(z.string(), z.string()),
  /** Null when the part has no transcript, or is locked. */
  textShape: TextShape.nullable(),
});
export type PublishedStoryPart = z.infer<typeof PublishedStoryPart>;

/** Which shelf a story sits on; null means "use the built-in entry's". */
export const StoryCategory = z.enum(["general", "news"]);
export type StoryCategory = z.infer<typeof StoryCategory>;

/** GET /api/stories/:difficulty/:storyId */
export const PublishedStory = z.object({
  storyId: z.string(),
  storyName: z.string(),
  description: z.string(),
  characterIcon: z.string(),
  category: StoryCategory.nullable(),
  /** 4:5 card art. */
  coverUrl: z.string().nullable(),
  /** What students see, per locale. */
  localized: z.object({ title: LocalizedText, description: LocalizedText }),
  /** The characters, in the admin's order; sent whole to everyone. */
  cast: z.array(CastMember),
  totalParts: z.number().int(),
  /** The caller owns the story outright. */
  owned: z.boolean(),
  /** The same as `!owned`. */
  locked: z.boolean(),
  /** Parts 1..freeParts play in full; the whole story when owned. */
  freeParts: z.number().int(),
  /** Part 1 plays for this long, then stops. Null: no timed sample, or owned. */
  previewSeconds: z.number().nullable(),
  /** Any one of these SKUs unlocks it. Empty when owned. */
  requiredSkus: z.array(z.string()),
  parts: z.array(PublishedStoryPart),
});
export type PublishedStory = z.infer<typeof PublishedStory>;

/** A part as the shelf shows it: its number, name and comic page. */
export const StoryListPart = z.object({
  partNumber: z.number().int(),
  title: LocalizedText,
  comicUrl: z.string().nullable(),
});
export type StoryListPart = z.infer<typeof StoryListPart>;

/** One card of the shelf: GET /api/stories/:difficulty. Part names and pictures, no content. */
export const PublishedStoryListItem = z.object({
  _id: z.string(),
  storyId: z.string(),
  storyName: z.string(),
  description: z.string(),
  characterIcon: z.string(),
  category: StoryCategory.nullable(),
  coverUrl: z.string().nullable(),
  localized: z.object({ title: LocalizedText, description: LocalizedText }),
  totalParts: z.number().int(),
  locked: z.boolean(),
  freeParts: z.number().int(),
  previewSeconds: z.number().nullable(),
  requiredSkus: z.array(z.string()),
  /** In part order. */
  parts: z.array(StoryListPart),
  /** The characters, in the admin's order; the same list the story itself sends. */
  cast: z.array(CastMember),
});
export type PublishedStoryListItem = z.infer<typeof PublishedStoryListItem>;

/** GET /api/stories/:difficulty. `hidden` also covers built-in stories. */
export const PublishedStoriesResponse = z.object({
  stories: z.array(PublishedStoryListItem),
  hidden: z.array(z.string()),
});
export type PublishedStoriesResponse = z.infer<typeof PublishedStoriesResponse>;

/** A stretch of the transcript. With `word`, it is words[word], said here. */
export const HandoutRun = z.object({
  text: z.string(),
  word: z.number().int().optional(),
});
export type HandoutRun = z.infer<typeof HandoutRun>;

export const HandoutWord = z.object({
  kind: z.enum(["vocabulary", "phrasal"]),
  /** The English, as it is said. */
  en: z.string(),
  /** The Russian the app shows. */
  ru: z.string(),
  definition: z.string(),
});
export type HandoutWord = z.infer<typeof HandoutWord>;

/** GET /api/stories/:difficulty/:storyId/parts/:partNumber/handout */
export const PartHandout = z.object({
  difficulty: z.enum(["easy", "medium", "hard"]),
  storyId: z.string(),
  storyName: z.string(),
  storyTitle: LocalizedText,
  totalParts: z.number().int(),
  partNumber: z.number().int(),
  title: z.string(),
  intro: PartIntro.nullable(),
  comicUrl: z.string().nullable(),
  /** Paragraphs of runs, stage directions removed. */
  text: z.array(z.array(HandoutRun)),
  /** One Russian paragraph per English one; null when none is written yet. */
  translation: z.array(z.string()).nullable(),
  words: z.array(HandoutWord),
});
export type PartHandout = z.infer<typeof PartHandout>;

/**
 * The 401 and 403 the handout answers with when it is withheld. `code` says
 * why: HANDOUT_SIGN_IN (a guest) or HANDOUT_QUIZ_FIRST (the part's quiz is not
 * passed). A locked part or a timed preview is a 403 with a message only.
 */
export const HandoutRefusal = z.object({
  code: z.enum(["HANDOUT_SIGN_IN", "HANDOUT_QUIZ_FIRST"]).optional(),
  message: z.string(),
});
export type HandoutRefusal = z.infer<typeof HandoutRefusal>;
