// context/PenguinContext.tsx
//
// The signed-in learner's penguin: what he wears and what the learner owns.
// Mounted once above the Router (see App.tsx) so the navbar, dashboard, house
// and hub card all show the same look, and dressing him in the wardrobe
// updates them at once. Signed out, he wears the default look.
//
// Some pieces are a level's gift (Economy.levels[].unlocks), so what he owns is
// asked for again when the learner reaches a new level.
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { useAuth } from "./AuthContext";
import { useWallet } from "./WalletContext";
import { useExperience } from "./ExperienceContext";
import { buyWardrobeItem, fetchPenguin, savePenguinLook, type PenguinResponse } from "../services/penguinServices";
import { DEFAULT_PENGUIN_LOOK, STARTER_ITEM_IDS, type PenguinLook } from "../config/wardrobeCatalog";

export interface PenguinActionResult {
  ok: boolean;
  /** Buying: the currency the learner is short of (HTTP 402). */
  short?: string;
  message?: string;
}

interface PenguinContextValue {
  look: PenguinLook;
  ownedItemIds: string[];
  loading: boolean;
  /** Buy an item, and put it on unless `wear` is false. */
  buy: (itemId: string, wear?: boolean) => Promise<PenguinActionResult>;
  /** Save the look the learner dressed him in. */
  wear: (look: PenguinLook) => Promise<PenguinActionResult>;
  refresh: () => Promise<void>;
}

const PenguinContext = createContext<PenguinContextValue>({
  look: DEFAULT_PENGUIN_LOOK,
  ownedItemIds: [...STARTER_ITEM_IDS],
  loading: true,
  buy: async () => ({ ok: false }),
  wear: async () => ({ ok: false }),
  refresh: async () => {},
});

const failure = (err: unknown, fallback: string): PenguinActionResult => {
  const res = (err as { response?: { status?: number; data?: { message?: string; currency?: string } } })?.response;
  return {
    ok: false,
    short: res?.status === 402 ? res.data?.currency ?? "" : undefined,
    message: res?.data?.message ?? fallback,
  };
};

export const PenguinProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user } = useAuth();
  const { setWalletDirect } = useWallet();
  const [look, setLook] = useState<PenguinLook>(DEFAULT_PENGUIN_LOOK);
  const [ownedItemIds, setOwned] = useState<string[]>([...STARTER_ITEM_IDS]);
  const [loading, setLoading] = useState(true);
  // Drops responses that arrive after a newer request, or after the account changed.
  const requestSeq = useRef(0);

  const apply = useCallback(
    (data: PenguinResponse) => {
      setLook(data.penguin.look);
      setOwned(data.penguin.ownedItemIds);
      setWalletDirect(data.wallet);
    },
    [setWalletDirect],
  );

  const refresh = useCallback(async () => {
    const token = localStorage.getItem("token");
    const seq = ++requestSeq.current;
    if (!token || !user) {
      setLook(DEFAULT_PENGUIN_LOOK);
      setOwned([...STARTER_ITEM_IDS]);
      setLoading(false);
      return;
    }
    try {
      const data = await fetchPenguin(token);
      if (seq === requestSeq.current) apply(data);
    } catch (err) {
      console.error("[PenguinContext] Failed to load penguin:", err);
    } finally {
      if (seq === requestSeq.current) setLoading(false);
    }
  }, [user, apply]);

  useEffect(() => {
    setLoading(true);
    void refresh();
  }, [refresh]);

  const { xp, info } = useExperience();
  const level = xp === null ? null : info.level;
  const knownLevel = useRef<number | null>(null);
  useEffect(() => {
    const before = knownLevel.current;
    knownLevel.current = level;
    if (before !== null && level !== null && level > before) void refresh();
  }, [level, refresh]);

  const buy = useCallback(
    async (itemId: string, wearIt = true): Promise<PenguinActionResult> => {
      const token = localStorage.getItem("token");
      if (!token) return { ok: false, message: "Not logged in" };
      const seq = ++requestSeq.current;
      try {
        const data = await buyWardrobeItem(token, itemId, wearIt);
        if (seq === requestSeq.current) apply(data);
        return { ok: true };
      } catch (err) {
        return failure(err, "Purchase failed");
      }
    },
    [apply],
  );

  const wear = useCallback(
    async (next: PenguinLook): Promise<PenguinActionResult> => {
      const token = localStorage.getItem("token");
      if (!token) return { ok: false, message: "Not logged in" };
      const seq = ++requestSeq.current;
      try {
        const data = await savePenguinLook(token, next);
        if (seq === requestSeq.current) apply(data);
        return { ok: true };
      } catch (err) {
        return failure(err, "Could not save");
      }
    },
    [apply],
  );

  return (
    <PenguinContext.Provider value={{ look, ownedItemIds, loading, buy, wear, refresh }}>
      {children}
    </PenguinContext.Provider>
  );
};

export const usePenguin = () => useContext(PenguinContext);
