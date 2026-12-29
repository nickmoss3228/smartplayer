// context/ExperienceContext.tsx
//
// The learner's experience (XP) and level, mounted once above the Router. The
// server owns the numbers; whatever pays XP (a sentence, a word, a quiz, a
// recording) hands its answer to `applyReward`, and everything that shows XP or
// milk follows from here. A guest's XP is worked out in the browser instead
// (modules/experience/guestExperience.ts) through the same door.
//
// Two contexts, because the player only sends rewards: the actions never
// change, so using them does not redraw a component on every sentence.

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { ExperienceResponse, Reward } from "@api/economy";
import { useAuth } from "./AuthContext";
import { useWallet } from "./WalletContext";
import { guestWords, guestXp } from "../modules/experience/guestExperience";
import { DEFAULT_ECONOMY, levelInfo, type Economy, type LevelInfo, type XpSource } from "../modules/experience/math";
import {
  fetchEconomy,
  fetchExperience,
  markLevelsNoteSeen,
  recordWordsHeard,
} from "../services/experienceServices";

const ECONOMY_KEY = "malako.economy";
/** Words heard close together are sent as one request. */
const WORDS_WAIT_MS = 1200;
const WORDS_PER_REQUEST = 50;

export type GainKind = "sentence" | "word" | "quiz" | "recording" | "sos";

/** XP or milk that has just arrived, for the things that fly and pop. */
export interface Gain {
  id: number;
  kind: GainKind;
  xp: number;
  milk: number;
  /** The sentence that earned it, counted from 0. */
  sentence?: number;
}

/** Something worth a window of its own, shown one after another when the learner is not listening. */
export type Celebration =
  | { kind: "level"; level: number }
  | { kind: "set"; milk: number }
  | { kind: "recording"; milk: number };

interface ExperienceState {
  economy: Economy;
  /** null until the first answer arrives. */
  xp: number | null;
  info: LevelInfo;
  sources: Record<XpSource, number>;
  gain: Gain | null;
  celebration: Celebration | null;
  /** True while something on screen asks celebrations to wait. */
  held: boolean;
  showLevelsNote: boolean;
}

interface ExperienceActions {
  applyReward: (reward: Reward | null | undefined, from: { kind: GainKind; sentence?: number }) => void;
  /** A vocabulary word was heard to its end. */
  hearWord: () => void;
  closeCelebration: () => void;
  /** Keeps celebrations back while `on`; `who` tells holders apart. */
  holdCelebrations: (who: string, on: boolean) => void;
  closeLevelsNote: () => void;
}

const NO_SOURCES: Record<XpSource, number> = { listening: 0, words: 0, quizzes: 0, recording: 0 };
const noop = () => {};

const StateContext = createContext<ExperienceState>({
  economy: DEFAULT_ECONOMY,
  xp: null,
  info: levelInfo(DEFAULT_ECONOMY, 0),
  sources: NO_SOURCES,
  gain: null,
  celebration: null,
  held: false,
  showLevelsNote: false,
});
const ActionsContext = createContext<ExperienceActions>({
  applyReward: noop,
  hearWord: noop,
  closeCelebration: noop,
  holdCelebrations: noop,
  closeLevelsNote: noop,
});

const SOURCE_OF: Record<GainKind, XpSource> = {
  sentence: "listening",
  word: "words",
  quiz: "quizzes",
  recording: "recording",
  sos: "listening",
};

const savedEconomy = (): Economy => {
  try {
    const raw = localStorage.getItem(ECONOMY_KEY);
    // Merged over the defaults: an older copy may lack a number added since.
    return raw ? { ...DEFAULT_ECONOMY, ...(JSON.parse(raw) as Economy) } : DEFAULT_ECONOMY;
  } catch {
    return DEFAULT_ECONOMY;
  }
};

export const ExperienceProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, loading: authLoading } = useAuth();
  const { setWalletDirect } = useWallet();
  const userId = user?.id ?? null;

  const [economy, setEconomy] = useState<Economy>(savedEconomy);
  const [xp, setXp] = useState<number | null>(null);
  const [sources, setSources] = useState<Record<XpSource, number>>(NO_SOURCES);
  const [showLevelsNote, setShowLevelsNote] = useState(false);
  const [gain, setGain] = useState<Gain | null>(null);
  const [queue, setQueue] = useState<Celebration[]>([]);
  const [holders, setHolders] = useState<readonly string[]>([]);

  const economyRef = useRef(economy);
  economyRef.current = economy;
  const userIdRef = useRef(userId);
  userIdRef.current = userId;
  const gainId = useRef(0);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const fresh = await fetchEconomy();
        if (cancelled) return;
        // Over the defaults, as below: the server may not know a newer number yet.
        setEconomy({ ...DEFAULT_ECONOMY, ...fresh });
        localStorage.setItem(ECONOMY_KEY, JSON.stringify(fresh));
      } catch {
        // Offline: the last known numbers, or the defaults, stand.
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  // The learner's XP, again whenever the account changes, and after a guest's
  // progress has been moved into it.
  useEffect(() => {
    if (authLoading) return;
    setQueue([]);
    setGain(null);
    if (!userId) {
      const guest = guestXp();
      setXp(guest.xp);
      setSources(guest.sources);
      setShowLevelsNote(false);
      return;
    }
    setXp(null);
    let cancelled = false;
    const load = async () => {
      try {
        const mine: ExperienceResponse = await fetchExperience();
        if (cancelled) return;
        // A reward may have landed first; XP never goes down.
        setXp((now) => Math.max(now ?? 0, mine.xp));
        setSources(mine.sources);
        setShowLevelsNote(mine.showLevelsNote);
      } catch (error) {
        console.error("[ExperienceContext] Failed to load XP:", error);
      }
    };
    void load();
    const onMigrated = () => void load();
    window.addEventListener("guest-progress-migrated", onMigrated);
    return () => {
      cancelled = true;
      window.removeEventListener("guest-progress-migrated", onMigrated);
    };
  }, [userId, authLoading]);

  const applyReward = useCallback<ExperienceActions["applyReward"]>(
    (reward, from) => {
      if (!reward) return;
      const milk = reward.milk.reduce((sum, m) => sum + m.amount, 0);
      setXp((now) => Math.max(now ?? 0, reward.totalXp));
      if (reward.wallet) setWalletDirect(reward.wallet);
      if (reward.xp > 0) {
        const source = SOURCE_OF[from.kind];
        setSources((s) => ({ ...s, [source]: s[source] + reward.xp }));
      }
      if (reward.xp > 0 || milk > 0) {
        setGain({ id: ++gainId.current, kind: from.kind, xp: reward.xp, milk, sentence: from.sentence });
      }
      const news: Celebration[] = [];
      for (const m of reward.milk) {
        if (m.reason === "recording") news.push({ kind: "recording", milk: m.amount });
        if (m.reason === "set") news.push({ kind: "set", milk: m.amount });
      }
      const { levelUp } = reward;
      if (levelUp) news.push({ kind: "level", level: levelUp });
      if (news.length > 0) {
        setQueue((q) => [
          // What was done first, then the level it led to; two levels in a row
          // are one window, the higher.
          ...[...q, ...news].filter((c) => c.kind !== "level"),
          ...[...q, ...news].filter((c) => c.kind === "level").slice(-1),
        ]);
      }
    },
    [setWalletDirect],
  );

  // ── Words ────────────────────────────────────────────────────────────────
  const words = useRef({ waiting: 0, timer: 0 });
  const sendWords = useCallback(async () => {
    const w = words.current;
    window.clearTimeout(w.timer);
    const count = Math.min(w.waiting, WORDS_PER_REQUEST);
    if (count === 0) return;
    w.waiting -= count;
    try {
      const reward = await recordWordsHeard(count);
      // The +1s were shown as they were heard; this only settles the total.
      setXp((now) => Math.max(now ?? 0, reward.totalXp));
      if (reward.levelUp) applyReward({ ...reward, xp: 0 }, { kind: "word" });
    } catch {
      // Lost a few XP at most: the total corrects itself on the next load.
    }
  }, [applyReward]);

  const hearWord = useCallback(() => {
    const e = economyRef.current;
    if (!userIdRef.current) {
      applyReward(guestWords(e, 1), { kind: "word" });
      return;
    }
    if (e.wordXp <= 0) return;
    setXp((now) => (now === null ? now : now + e.wordXp));
    setSources((s) => ({ ...s, words: s.words + e.wordXp }));
    setGain({ id: ++gainId.current, kind: "word", xp: e.wordXp, milk: 0 });
    const w = words.current;
    w.waiting += 1;
    window.clearTimeout(w.timer);
    w.timer = window.setTimeout(() => void sendWords(), w.waiting >= WORDS_PER_REQUEST ? 0 : WORDS_WAIT_MS);
  }, [applyReward, sendWords]);

  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === "hidden") void sendWords();
    };
    document.addEventListener("visibilitychange", onHide);
    return () => document.removeEventListener("visibilitychange", onHide);
  }, [sendWords]);

  // ── Celebrations ─────────────────────────────────────────────────────────
  const closeCelebration = useCallback(() => setQueue((q) => q.slice(1)), []);
  const holdCelebrations = useCallback((who: string, on: boolean) => {
    setHolders((list) => (on === list.includes(who) ? list : on ? [...list, who] : list.filter((h) => h !== who)));
  }, []);

  const closeLevelsNote = useCallback(() => {
    setShowLevelsNote(false);
    markLevelsNoteSeen().catch(() => {});
  }, []);

  const actions = useMemo(
    () => ({ applyReward, hearWord, closeCelebration, holdCelebrations, closeLevelsNote }),
    [applyReward, hearWord, closeCelebration, holdCelebrations, closeLevelsNote],
  );
  const state = useMemo<ExperienceState>(
    () => ({
      economy,
      xp,
      info: levelInfo(economy, xp ?? 0),
      sources,
      gain,
      celebration: queue[0] ?? null,
      held: holders.length > 0,
      showLevelsNote,
    }),
    [economy, xp, sources, gain, queue, holders, showLevelsNote],
  );

  return (
    <ActionsContext.Provider value={actions}>
      <StateContext.Provider value={state}>{children}</StateContext.Provider>
    </ActionsContext.Provider>
  );
};

/** A pretend account for the landing's player: the same bar, and nothing is paid or saved. */
export const ExperienceDemo: React.FC<{ xp: number; gain: Gain | null; children: React.ReactNode }> = ({ xp, gain, children }) => {
  const outer = useContext(StateContext);
  const state = useMemo<ExperienceState>(
    () => ({ ...outer, xp, gain, info: levelInfo(outer.economy, xp), sources: NO_SOURCES, celebration: null, showLevelsNote: false }),
    [outer, xp, gain],
  );
  return <StateContext.Provider value={state}>{children}</StateContext.Provider>;
};

// eslint-disable-next-line react-refresh/only-export-components
export const useExperience = () => useContext(StateContext);
// eslint-disable-next-line react-refresh/only-export-components
export const useExperienceActions = () => useContext(ActionsContext);
