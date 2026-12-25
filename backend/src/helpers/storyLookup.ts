// helpers/storyLookup.js
// Bridges the legacy static-file stories (storyRegistry.js/quizData.js) with
// DB-backed stories authored through the admin Story Builder (the story tables).
//
// Precedence: whole-story, DB-first. If a *published* Story doc exists for a
// (difficulty, storyId), it is 100% authoritative for that story — metadata,
// every part's quiz, everything — no mixing with the static file. This is
// what makes editing/importing a story in the builder actually take effect.
// An unpublished (draft) doc is invisible here — it never shadows the static
// version, so an in-progress import can't disrupt players. If no published
// doc exists at all, the static files behave exactly as before.
import { storyRegistry } from "../config/storyRegistry.js";
import { getQuizAnswerKey, getPublicQuiz, resolveQuizAudioPath } from "../config/quizData.js";
import { scoreAgainstAnswerKey } from "./scoreQuiz.js";
import { stories } from "../db/index.js";
import type { Difficulty, Story } from "../db/index.js";
import type { StoryRegistryEntry } from "../config/storyRegistry.js";
import type { PublicQuizQuestion } from "../config/quizData.js";

function toStoryMeta(story: Story): StoryRegistryEntry {
  return {
    storyId: story.storyId,
    storyName: story.storyName,
    title: { en: story.titleEn, ru: story.titleRu },
    characterIcon: story.characterIcon,
    totalParts: story.totalParts,
  };
}

// Looks up one story's metadata — published DB doc first, else static registry.
export async function getStoryMeta(difficulty: Difficulty, storyId: string): Promise<StoryRegistryEntry | null> {
  const dbStory = await stories.findPublishedByIdentity(difficulty, storyId);
  if (dbStory) return toStoryMeta(dbStory);

  return (storyRegistry[difficulty] ?? []).find((s) => s.storyId === storyId) ?? null;
}

// Full roster for a difficulty — every published DB story, plus static
// stories that aren't shadowed by one (no duplicates once a story is
// imported+published) — used by getOverview to list stories a user can
// progress through.
export async function getAllStoryMeta(difficulty: Difficulty): Promise<StoryRegistryEntry[]> {
  const dbStories = await stories.list({ difficulty, publishedOnly: true });
  const dbStoryIds = new Set(dbStories.map((s) => s.storyId));
  const staticStories = (storyRegistry[difficulty] ?? []).filter((s) => !dbStoryIds.has(s.storyId));
  return [...staticStories, ...dbStories.map(toStoryMeta)];
}

// Public quiz (no correctAnswer) for a part — published DB doc first (its
// part.quiz, even if empty — the doc is authoritative once published), else
// static quizData.js.
export async function getPublicQuizAsync(
  difficulty: Difficulty,
  storyId: string,
  partNumber: number | string,
): Promise<Array<Omit<stories.PublishedQuizQuestion, "correctAnswer"> | PublicQuizQuestion> | null> {
  const quiz = await stories.loadPublishedPartQuiz(difficulty, storyId, Number(partNumber));
  if (quiz) {
    if (quiz.length === 0) return null;
    // Resolved here, not at import: a Story doc outlives the environment it
    // was created in, so quiz audio is stored bucket-relative and only
    // becomes a URL for THIS environment on the way out.
    return quiz.map(({ correctAnswer, ...rest }) => ({
      ...rest,
      audio: {
        fast: resolveQuizAudioPath(rest.audio?.fast as string),
        slow: resolveQuizAudioPath(rest.audio?.slow as string),
      },
    }));
  }

  return getPublicQuiz(difficulty, storyId, partNumber);
}

// Server-only answer key for a part — same precedence as getPublicQuizAsync.
export async function getQuizAnswerKeyAsync(
  difficulty: Difficulty,
  storyId: string,
  partNumber: number | string,
): Promise<number[] | null> {
  const quiz = await stories.loadPublishedPartQuiz(difficulty, storyId, Number(partNumber));
  if (quiz) {
    if (quiz.length === 0) return null;
    return quiz.map((q) => q.correctAnswer);
  }

  return getQuizAnswerKey(difficulty, storyId, partNumber);
}

// DB-aware counterpart to scoreQuiz.js's scoreQuizSubmission.
export async function scoreQuizSubmissionAsync(
  difficulty: Difficulty,
  storyId: string,
  partNumber: number | string,
  answers: unknown,
) {
  const answerKey = await getQuizAnswerKeyAsync(difficulty, storyId, partNumber);
  return scoreAgainstAnswerKey(answerKey, answers);
}
