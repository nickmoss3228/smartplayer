// modules/experience/usePartListening.ts
//
// One part's listening: which sentences have been heard in the listen going on
// now, how many times each was ever repeated, and the sending of finished
// sentences to whoever pays for them (the server, or the browser for a guest).
// It lives in the player page, not in the waveform, so opening a quiz does not
// lose it.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ListeningBody, ListeningResult, PartListening } from "@api/economy";
import { useExperience, useExperienceActions } from "../../context/ExperienceContext";
import { fetchPartListening, recordListening, recordRecordingHeard, recordSosHeard } from "../../services/experienceServices";
import { guestListen, guestPartListening, guestReplay, guestSos } from "./guestExperience";
import type { EconomyDifficulty, Repeats } from "./math";

const RETRY_MS = 4000;
const MAX_TRIES = 5;

type Sentence = ListeningBody["sentences"][number];

/** A sentence that has just finished, for the burst on the progress bar. */
export interface FinishedSentence {
  id: number;
  index: number;
  repeats: Repeats;
}

export interface FinishedListen {
  /** 1 for the first full listen. */
  listen: number;
  xp: number;
  milk: number;
  setComplete: boolean;
}

/** What hearing one SOS clip has just paid. */
export interface SosPaid {
  id: number;
  index: number;
  xp: number;
  milk: number;
}

interface Options {
  /** False for a preview, or while the story is still loading: nothing is counted. */
  enabled: boolean;
  signedIn: boolean;
  difficulty: EconomyDifficulty;
  storyId: string;
  partNumber: number;
  /** Where each sentence starts, in seconds. */
  markers: readonly number[];
  /** The sentences that have an SOS clip. */
  sosClips: readonly number[];
  onListenFinished: (finished: FinishedListen) => void;
}

export interface PartListeningState {
  /** null until it is known. */
  listening: PartListening | null;
  /** The most repetitions each sentence was ever heard at, 0 to 3. */
  best: number[];
  last: FinishedSentence | null;
  sentenceDone: (s: { index: number; repeats: number; recorded?: boolean; duration: number }) => void;
  /** Would hearing this sentence make the listen complete? */
  completesListen: (index: number) => boolean;
  /** Sentences still missing from this listen; empty once it is complete. */
  missing: () => number[];
  /** Resolves once everything heard so far has been answered (or given up on). */
  settled: () => Promise<void>;
  /** «Диктор и я» was played to its end. */
  recordingHeard: () => Promise<void>;
  /** The SOS clip of this sentence was played to its end. */
  sosClipHeard: (index: number) => void;
  /** What the last one paid, for the SOS window. */
  lastSos: SosPaid | null;
  reload: () => void;
}

const isRefusal = (error: unknown): boolean => {
  const status = (error as { response?: { status?: number } })?.response?.status;
  return status !== undefined && status >= 400 && status < 500 && status !== 429;
};

export function usePartListening({
  enabled,
  signedIn,
  difficulty,
  storyId,
  partNumber,
  markers,
  sosClips,
  onListenFinished,
}: Options): PartListeningState {
  const { economy } = useExperience();
  const { applyReward } = useExperienceActions();
  const count = Math.max(1, markers.length);

  const [listening, setListening] = useState<PartListening | null>(null);
  const [best, setBest] = useState<number[]>([]);
  const [last, setLast] = useState<FinishedSentence | null>(null);
  const [lastSos, setLastSos] = useState<SosPaid | null>(null);
  const [reloads, setReloads] = useState(0);

  // Read when a sentence ends, which is outside React's rendering.
  const latest = useRef({ economy, markers, sosClips, onListenFinished });
  latest.current = { economy, markers, sosClips, onListenFinished };

  /** Everything about the part on screen; a new part gets a new one. */
  const part = useMemo(
    () => ({
      key: { difficulty, storyId, partNumber },
      signedIn,
      open: true,
      heard: new Set<number>(),
      /** The listen was completed by the last sentence, and no new one has begun. */
      complete: false,
      queue: [] as { sentence: Sentence; duration: number }[],
      sending: null as Promise<void> | null,
      ids: 0,
    }),
    [difficulty, storyId, partNumber, signedIn],
  );

  useEffect(() => {
    part.open = true;
    return () => {
      part.open = false;
    };
  }, [part]);

  useEffect(() => {
    setListening(null);
    setBest([]);
    setLast(null);
    setLastSos(null);
  }, [part]);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    const show = (l: PartListening) => {
      if (cancelled) return;
      setListening(l);
      setBest((now) => l.best.map((n, i) => Math.max(n, now[i] ?? 0)));
      if (!part.complete) l.heard.forEach((i) => part.heard.add(i));
    };
    if (!part.signedIn) {
      show(guestPartListening(part.key, count));
      return;
    }
    const load = async () => {
      try {
        show(await fetchPartListening(difficulty, storyId, partNumber));
      } catch {
        // Unknown, then: colours start empty and the server still counts right.
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [enabled, part, count, difficulty, storyId, partNumber, reloads]);

  const take = useCallback(
    (result: ListeningResult, sent: Sentence[]) => {
      applyReward(result.reward, {
        kind: sent.some((s) => s.recorded) ? "recording" : "sentence",
        sentence: sent[sent.length - 1]?.index,
      });
      if (!part.open) return;
      setListening(result.listening);
      if (result.finished) {
        latest.current.onListenFinished({
          listen: result.finished.listen,
          xp: result.finished.xp,
          milk: result.reward.milk.reduce((n, m) => (m.reason === "set" ? n : n + m.amount), 0),
          setComplete: result.finished.setComplete,
        });
      }
    },
    [applyReward, part],
  );

  /** Sends what is waiting, in order, one request at a time. */
  const send = useCallback((): Promise<void> => {
    if (part.sending) return part.sending;
    const run = async () => {
      let tries = 0;
      while (part.queue.length > 0) {
        const batch = part.queue.slice(0, 50);
        const sentences = batch.map((b) => b.sentence);
        const body: ListeningBody = { ...part.key, duration: batch[batch.length - 1].duration || null, sentences };
        try {
          const result = part.signedIn
            ? await recordListening(body)
            : guestListen(latest.current.economy, body, latest.current.markers);
          part.queue.splice(0, batch.length);
          tries = 0;
          take(result, sentences);
        } catch (error) {
          tries += 1;
          // Refused (or hopeless): sending the same thing again changes nothing.
          if (isRefusal(error) || tries >= MAX_TRIES) part.queue.splice(0, batch.length);
          else await new Promise((resolve) => window.setTimeout(resolve, RETRY_MS));
        }
      }
    };
    part.sending = run().finally(() => {
      part.sending = null;
    });
    return part.sending;
  }, [part, take]);

  const sentenceDone = useCallback<PartListeningState["sentenceDone"]>(
    ({ index, repeats, recorded, duration }) => {
      if (!enabled || index < 0 || index >= count) return;
      const times = Math.min(3, Math.max(1, repeats)) as Repeats;
      part.complete = false;
      part.heard.add(index);
      if (part.heard.size >= count) {
        part.heard.clear();
        part.complete = true;
      }
      setBest((now) => Array.from({ length: count }, (_, i) => Math.max(now[i] ?? 0, i === index ? times : 0)));
      setLast({ id: ++part.ids, index, repeats: times });
      part.queue.push({ sentence: { index, repeats: times, ...(recorded ? { recorded: true } : {}) }, duration });
      void send();
    },
    [enabled, count, part, send],
  );

  const completesListen = useCallback(
    (index: number) => {
      if (!enabled) return false;
      if (part.complete) return true;
      return part.heard.size + (part.heard.has(index) ? 0 : 1) >= count;
    },
    [enabled, part, count],
  );

  const missing = useCallback(
    () => (part.complete ? [] : Array.from({ length: count }, (_, i) => i).filter((i) => !part.heard.has(i))),
    [part, count],
  );

  const settled = useCallback(async () => {
    if (part.sending) await part.sending;
  }, [part]);

  const reload = useCallback(() => setReloads((n) => n + 1), []);

  const recordingHeard = useCallback(async () => {
    if (!enabled) return;
    await settled();
    try {
      const reward = part.signedIn
        ? await recordRecordingHeard(part.key)
        : guestReplay(latest.current.economy, part.key, count);
      applyReward(reward, { kind: "recording" });
      reload();
    } catch {
      // Not counted this time; playing it again asks again.
    }
  }, [enabled, part, count, settled, applyReward, reload]);

  const sosClipHeard = useCallback(
    (index: number) => {
      if (!enabled) return;
      const pay = async () => {
        try {
          const result = part.signedIn
            ? await recordSosHeard({ ...part.key, index })
            : guestSos(latest.current.economy, part.key, index, latest.current.sosClips);
          applyReward(result.reward, { kind: "sos" });
          if (!part.open) return;
          setListening((l) => l && { ...l, sosHeard: result.sosHeard, sosPaid: result.sosPaid });
          const milk = result.reward.milk.reduce((n, m) => n + m.amount, 0);
          setLastSos({ id: ++part.ids, index, xp: result.reward.xp, milk });
        } catch {
          // Not counted this time; playing it again asks again.
        }
      };
      void pay();
    },
    [enabled, part, applyReward],
  );

  return useMemo(
    () => ({ listening, best, last, sentenceDone, completesListen, missing, settled, recordingHeard, sosClipHeard, lastSos, reload }),
    [listening, best, last, sentenceDone, completesListen, missing, settled, recordingHeard, sosClipHeard, lastSos, reload],
  );
}
