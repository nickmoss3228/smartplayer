import { useCallback, useEffect, useRef, useState } from "react";

/** The story's own audio and its phrase markers (seconds), for replays. */
export interface StoryAudio {
  src: string;
  markers: number[];
}

export interface Segment {
  start: number;
  /** null: to the end of the track. */
  end: number | null;
}

/**
 * The phrase a question's answer is in: from its referenceTime (the start of
 * the phrase, copied from the marker in the Story Builder) to the next marker.
 * 0 means "not set" (every question had 0 before markers were attached), so
 * it gives no segment rather than replaying the story's first phrase.
 */
export function segmentFor(referenceTime: number | undefined, markers: number[]): Segment | null {
  if (!referenceTime || referenceTime <= 0 || !Number.isFinite(referenceTime)) return null;
  const sorted = [...markers].filter(Number.isFinite).sort((a, b) => a - b);
  const end = sorted.find((m) => m > referenceTime + 0.05) ?? null;
  return { start: referenceTime, end };
}

/** Slightly slowed, so a phrase that was missed once is easier the second time. */
const REPLAY_RATE = 0.85;

/**
 * Plays one segment of the story audio and stops at its end. One element for
 * the whole quiz; loaded only when first needed.
 */
export function usePhraseReplay(src: string | undefined) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const endRef = useRef<number | null>(null);
  const [playing, setPlaying] = useState(false);

  const stop = useCallback(() => {
    audioRef.current?.pause();
    setPlaying(false);
  }, []);

  useEffect(() => () => {
    audioRef.current?.pause();
    audioRef.current = null;
  }, [src]);

  const play = useCallback(
    (segment: Segment) => {
      if (!src) return;
      let el = audioRef.current;
      if (!el) {
        el = new Audio(src);
        el.preload = "auto";
        el.addEventListener("timeupdate", () => {
          const end = endRef.current;
          if (end !== null && el!.currentTime >= end) {
            el!.pause();
            setPlaying(false);
          }
        });
        el.addEventListener("ended", () => setPlaying(false));
        el.addEventListener("pause", () => setPlaying(false));
        audioRef.current = el;
      }
      endRef.current = segment.end;
      el.playbackRate = REPLAY_RATE;
      el.currentTime = segment.start;
      setPlaying(true);
      el.play().catch(() => setPlaying(false));
    },
    [src],
  );

  return { play, stop, playing };
}
