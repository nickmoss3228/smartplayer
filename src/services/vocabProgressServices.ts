import axios from "axios";
import type { RewardBonus, Wallet } from "../types/Wallet";
import type { VocabPlace, VocabReviewResult, VocabReviewSession, VocabStage } from "@api/vocab";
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

// The wire shapes are the API contract's (backend/src/api/vocab.ts).
export type { VocabPlace, VocabReviewResult, VocabReviewSession, VocabStage } from "@api/vocab";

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

/** Every learned word with its review stage, newest first. Signed-in only. */
export const fetchVocabStages = async (token: string): Promise<VocabStage[]> => {
  const res = await axios.get(`${API_BASE}/api/progress/vocab-stages`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  return res.data.words ?? [];
};

// ── Where words come from ───────────────────────────────────────────────────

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
