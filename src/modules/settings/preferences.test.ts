// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  DEFAULT_PREFS,
  PREFS_KEY,
  _resetPrefsCache,
  getPrefs,
  resetGuides,
  setPrefs,
} from "./preferences";

beforeEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  _resetPrefsCache();
});

describe("preferences", () => {
  it("returns the defaults when nothing is stored", () => {
    expect(getPrefs()).toEqual(DEFAULT_PREFS);
  });

  it("saves a partial update and keeps the rest", () => {
    setPrefs({ dailyGoalParts: 3 });
    _resetPrefsCache();
    expect(getPrefs()).toEqual({ ...DEFAULT_PREFS, dailyGoalParts: 3 });
    expect(JSON.parse(localStorage.getItem(PREFS_KEY) ?? "{}").dailyGoalParts).toBe(3);
  });

  it("ignores values the player does not offer", () => {
    localStorage.setItem(PREFS_KEY, JSON.stringify({ playbackRate: 7, repeatCount: 9, penguinSounds: "no" }));
    expect(getPrefs()).toEqual(DEFAULT_PREFS);
  });

  it("survives broken JSON", () => {
    localStorage.setItem(PREFS_KEY, "{nope");
    expect(getPrefs()).toEqual(DEFAULT_PREFS);
  });

  it("falls back to the defaults and still applies changes when storage throws", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("full");
    });
    expect(getPrefs()).toEqual(DEFAULT_PREFS);
    setPrefs({ reduceMotion: true });
    expect(getPrefs().reduceMotion).toBe(true);
  });

  it("resetGuides removes only the guide keys", () => {
    localStorage.setItem("malako.guide.home", "1");
    localStorage.setItem("malako.guide.player", "1");
    localStorage.setItem("token", "x");
    resetGuides();
    expect(localStorage.getItem("malako.guide.home")).toBeNull();
    expect(localStorage.getItem("malako.guide.player")).toBeNull();
    expect(localStorage.getItem("token")).toBe("x");
  });
});
