// modules/settings/preferences.ts
//
// Per-device preferences, kept in localStorage under one key. Nothing here is
// sent to the server: a phone and a laptop can differ. Every read and write is
// guarded, because storage throws in private windows and when it is full; the
// defaults then stand and the page still works.

import { useSyncExternalStore } from "react";

export const PREFS_KEY = "malako.prefs";
const GUIDE_PREFIX = "malako.guide.";

/** The speeds and repeat counts the player offers (Player/hooks/constants.ts). */
export const PLAYBACK_RATE_OPTIONS = [0.65, 0.8, 1] as const;
export const REPEAT_COUNT_OPTIONS = [1, 2, 3] as const;
export const DAILY_GOAL_OPTIONS = [1, 2, 3, 5] as const;

export interface Prefs {
  playbackRate: (typeof PLAYBACK_RATE_OPTIONS)[number];
  repeatCount: (typeof REPEAT_COUNT_OPTIONS)[number];
  dailyGoalParts: (typeof DAILY_GOAL_OPTIONS)[number];
  penguinSounds: boolean;
  reduceMotion: boolean;
}

export const DEFAULT_PREFS: Prefs = {
  playbackRate: 1,
  repeatCount: 2,
  dailyGoalParts: 1,
  penguinSounds: true,
  reduceMotion: false,
};

const pick = <T extends number>(value: unknown, options: readonly T[], fallback: T): T =>
  options.find((o) => o === value) ?? fallback;

const flag = (value: unknown, fallback: boolean): boolean =>
  typeof value === "boolean" ? value : fallback;

/** Anything stored that is not one of the known values falls back to the default. */
const clean = (raw: unknown): Prefs => {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  return {
    playbackRate: pick(r.playbackRate, PLAYBACK_RATE_OPTIONS, DEFAULT_PREFS.playbackRate),
    repeatCount: pick(r.repeatCount, REPEAT_COUNT_OPTIONS, DEFAULT_PREFS.repeatCount),
    dailyGoalParts: pick(r.dailyGoalParts, DAILY_GOAL_OPTIONS, DEFAULT_PREFS.dailyGoalParts),
    penguinSounds: flag(r.penguinSounds, DEFAULT_PREFS.penguinSounds),
    reduceMotion: flag(r.reduceMotion, DEFAULT_PREFS.reduceMotion),
  };
};

let cache: Prefs | null = null;
const listeners = new Set<() => void>();

const read = (): Prefs => {
  try {
    const text = localStorage.getItem(PREFS_KEY);
    return clean(text ? JSON.parse(text) : null);
  } catch {
    return { ...DEFAULT_PREFS };
  }
};

export const getPrefs = (): Prefs => {
  if (!cache) cache = read();
  return cache;
};

export const setPrefs = (partial: Partial<Prefs>): void => {
  cache = clean({ ...getPrefs(), ...partial });
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(cache));
  } catch {
    /* a private window just forgets on reload; this session still follows it */
  }
  listeners.forEach((fn) => fn());
};

const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
};

/** The current preferences; the component re-renders when any of them changes. */
export const usePrefs = (): Prefs => useSyncExternalStore(subscribe, getPrefs, getPrefs);

/** Forget that every penguin tour was seen, so each one runs again. */
export const resetGuides = (): void => {
  try {
    const keys: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && key.startsWith(GUIDE_PREFIX)) keys.push(key);
    }
    keys.forEach((key) => localStorage.removeItem(key));
  } catch {
    /* nothing stored, nothing to forget */
  }
};

/** Test hook: drop the in-memory copy so the next read goes to storage. */
export const _resetPrefsCache = (): void => {
  cache = null;
};
