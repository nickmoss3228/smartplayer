// services/storyServices.ts
// Read side of DB-backed stories authored via the admin Story Builder.
// Static-file stories (leo, leo-additional, maya, daniel) never call this —
// these are purely additive fallbacks for stories that only exist in Mongo.
//
// These go through the shared `api` instance rather than bare axios BECAUSE of
// the paywall: the server decides how much of a story to hand back from the
// caller's entitlements, and a request with no Authorization header looks
// anonymous. Called with bare axios (as this file used to), a paying customer
// would be served the locked, audio-stripped version of a story they own.
import axios from "axios";
import { api } from "./apiClient";
import { AudioTrack } from "../types";


// The shapes of these responses are the API contract's
// (backend/src/api/story.ts), so the frontend, the backend and the mobile app
// agree on them by construction. Re-exported here so existing imports keep working.
export type {
  Box,
  CastMember,
  LocalizedText,
  PanelQuiz,
  PartIntro,
  PublishedQuizQuestion,
  PublishedStory,
  PublishedStoryListItem,
  PublishedStoryPart,
  PublishedVocabEntry,
  TextShape,
  VocabImage,
} from "@api/story";
import type { PublishedStory, PublishedStoryListItem } from "@api/story";

/**
 * Stories already fetched, so going shelf → story → player asks once and the
 * second page paints with no spinner. Short on purpose: the server decides what
 * is unlocked, and signs paid audio for hours, so minutes are always safe. Keyed
 * by who asked, because the answer differs. Failures and 404s are never kept.
 */
const STORY_TTL_MS = 5 * 60 * 1000;
const storyCache = new Map<string, { at: number; story: PublishedStory }>();
const storyRequests = new Map<string, Promise<PublishedStory | null>>();

const storyCacheKey = (difficulty: string, storyId: string) => {
  let token = "";
  try {
    token = localStorage.getItem("token") ?? "";
  } catch {
    // Storage blocked: everyone is a guest then.
  }
  return `${token}|${difficulty}/${storyId}`;
};

/** The story if it was fetched a moment ago, without asking the server. */
export const peekPublishedStory = (difficulty?: string, storyId?: string): PublishedStory | null => {
  if (!difficulty || !storyId) return null;
  const hit = storyCache.get(storyCacheKey(difficulty, storyId));
  return hit && Date.now() - hit.at < STORY_TTL_MS ? hit.story : null;
};

/** Forget every story: what the account may open has changed. */
export const clearStoryCache = () => {
  storyCache.clear();
  storyRequests.clear();
};

// Returns null if the story doesn't exist (isn't published, or was never a
// DB story at all) — callers treat that as "not found in the DB either".
export const fetchPublishedStory = async (
  difficulty: string,
  storyId: string
): Promise<PublishedStory | null> => {
  try {
    return await fetchPublishedStoryStrict(difficulty, storyId);
  } catch {
    return null;
  }
};

// Like fetchPublishedStory, but only a 404 means "no such story" (null). A
// network drop or a server error throws, so the player can offer a retry
// instead of treating a transient failure as a missing story.
export const fetchPublishedStoryStrict = async (
  difficulty: string,
  storyId: string
): Promise<PublishedStory | null> => {
  const known = peekPublishedStory(difficulty, storyId);
  if (known) return known;
  const key = storyCacheKey(difficulty, storyId);
  const inFlight = storyRequests.get(key);
  if (inFlight) return inFlight;

  const ask = async () => {
    try {
      const res = await api.get<PublishedStory>(`/api/stories/${difficulty}/${storyId}`);
      // Cleared while this was on its way: the answer may already be out of date.
      if (storyRequests.get(key) === request && res.data) storyCache.set(key, { at: Date.now(), story: res.data });
      return res.data;
    } catch (error) {
      if (axios.isAxiosError(error) && error.response?.status === 404) return null;
      throw error;
    } finally {
      if (storyRequests.get(key) === request) storyRequests.delete(key);
    }
  };
  const request: Promise<PublishedStory | null> = ask();
  storyRequests.set(key, request);
  return request;
};

/**
 * Published DB stories for a difficulty, plus the ids the admin panel has
 * hidden — which covers the BUILT-IN stories too, and is the only way to take
 * one of those out of the list, since they are declared in storyGroups.ts and
 * render whether or not the database knows them.
 *
 * On failure both come back empty, so a backend outage shows the full built-in
 * catalogue rather than an empty app. Failing open is the right way round here:
 * hiding is an editorial choice, not a security boundary.
 *
 * `ok` says which of the two happened. An empty failure is not an answer, and a
 * caller that already holds a real list must not replace it with one.
 */
export const fetchPublishedStoriesList = async (
  difficulty: string
): Promise<{ stories: PublishedStoryListItem[]; hidden: string[]; ok: boolean }> => {
  try {
    const res = await api.get(`/api/stories/${difficulty}`);
    return { stories: res.data.stories ?? [], hidden: res.data.hidden ?? [], ok: true };
  } catch {
    return { stories: [], hidden: [], ok: false };
  }
};

// Adapts a DB story's parts into the AudioTrack[] shape audioDataByDifficulty.ts
// / Player.tsx already expect, so the player doesn't need to know the
// difference between a static and a DB-backed story.
export const adaptPublishedStoryToTracks = (story: PublishedStory): AudioTrack[] =>
  // Deliberately NOT filtered by audioUrl. Dropping a part renumbered every
  // track after it, so requesting part 5 silently played a different one while
  // the vocabulary panel still showed part 5 — the audio and the words on
  // screen disagreed. A part with no audio is emitted with audio: "" and the
  // player reports it as unavailable, which is honest and keeps numbering.
  [...story.parts]
    .sort((a, b) => a.partNumber - b.partNumber)
    .map((part) => ({
      id: String(part.partNumber),
      // The part names its own track. Falling back to a generated label only
      // when it has none keeps "Story"/"Discussion" instead of "Name — 1".
      title: part.title?.trim() || `${story.storyName} — ${part.partNumber}`,
      audio: part.audioUrl ?? "",
      subtitles: [],
      timeMarkers: part.timeMarkers,
      helpAudio: part.helpAudio ?? [],
      comicUrl: part.comicUrl ?? null,
      panelQuiz: part.panelQuiz ?? null,
      slowCopies: part.slowCopies ?? {},
      textShape: part.textShape ?? null,
    }));
