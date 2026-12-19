import axios from "axios";
import { RewardBonus, Wallet } from "../types/Wallet";
import { API_BASE } from "./apiClient";


export const fetchLearnedWords = async (token: string): Promise<string[]> => {
  const res = await axios.get(`${API_BASE}/api/progress/vocab-learned`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  return res.data.learnedWords;
};

export const submitLearnedWords = async (
  token: string,
  words: string[],
): Promise<{ learnedWords: string[]; wallet: Wallet | null; bonus: RewardBonus | null }> => {
  const res = await axios.post(
    `${API_BASE}/api/progress/vocab-complete`,
    { words },
    { headers: { Authorization: `Bearer ${token}` } },
  );
  return {
    learnedWords: res.data.learnedWords,
    wallet: res.data.wallet ?? null,
    bonus: res.data.bonus ?? null,
  };
};

// ── Bookmarks: words a student chose to come back to ───────────────────────

export const fetchVocabBookmarks = async (token: string): Promise<string[]> => {
  const res = await axios.get(`${API_BASE}/api/progress/vocab-bookmarks`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  return res.data.bookmarks;
};

/** Set one word's bookmark; answers with the full list, newest first. */
export const setVocabBookmark = async (
  token: string,
  key: string,
  bookmarked: boolean,
): Promise<string[]> => {
  const res = await axios.put(
    `${API_BASE}/api/progress/vocab-bookmarks`,
    { key, bookmarked },
    { headers: { Authorization: `Bearer ${token}` } },
  );
  return res.data.bookmarks;
};

// ── Spaced review of the копилка ────────────────────────────────────────────

export interface VocabReviewSession {
  /** Lowercased English keys, at most 15; stage 0..2 is the step they are on. */
  words: { word: string; stage: number }[];
  due: number;
  mastered: number;
  nextDueAt: string | null;
}

export interface VocabReviewResult {
  reviewed: number;
  mastered: number;
  /** Paid by this submit. */
  milk: number;
  /** Cream for every 10 words mastered. */
  cream: number;
  wallet: Wallet | null;
  due: number;
  nextDueAt: string | null;
}

export const fetchVocabReview = async (token: string): Promise<VocabReviewSession> => {
  const res = await axios.get(`${API_BASE}/api/progress/vocab-review`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  return res.data;
};

export const submitVocabReview = async (
  token: string,
  results: { word: string; correct: boolean }[],
): Promise<VocabReviewResult> => {
  const res = await axios.post(
    `${API_BASE}/api/progress/vocab-review`,
    { results },
    { headers: { Authorization: `Bearer ${token}` } },
  );
  return { ...res.data, wallet: res.data.wallet ?? null };
};

/** One learned word's place in the spaced review (GET /progress/vocab-stages). */
export interface VocabStage {
  /** Lowercased English key, the same as the копилка's. */
  word: string;
  /** 0 learned, 1..2 passed that many reviews, 3 mastered. */
  stage: number;
  learnedAt: string;
  nextReviewAt: string | null;
  due: boolean;
}

/** Every learned word with its review stage, newest first. Signed-in only. */
export const fetchVocabStages = async (token: string): Promise<VocabStage[]> => {
  const res = await axios.get(`${API_BASE}/api/progress/vocab-stages`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  return res.data.words ?? [];
};

// ── Where words come from ───────────────────────────────────────────────────

/** One place a word appears — a row of the копилка. Mirrors VocabPlace in the backend's stories repo. */
export interface VocabPlace {
  key: string;
  /** Russian, as the student sees it. */
  word: string;
  kind: "vocabulary" | "phrasal";
  audioUrl: string | null;
  difficulty: string;
  storyId: string;
  storyName: string;
  storyTitle: { en: string; ru: string };
  partNumber: number;
  partTitle: string;
  partTitleLocalized: { en: string; ru: string } | null;
}

/**
 * Every place these word keys appear in a story the caller may open. Public:
 * a guest's копилка lives in the browser and is looked up from there.
 */
export const lookupVocabPlaces = async (keys: string[], token?: string | null): Promise<VocabPlace[]> => {
  if (keys.length === 0) return [];
  const res = await axios.post(
    `${API_BASE}/api/progress/vocab-lookup`,
    { keys },
    token ? { headers: { Authorization: `Bearer ${token}` } } : undefined,
  );
  return res.data.places;
};
