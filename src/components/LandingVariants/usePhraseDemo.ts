import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { AudioOwner } from '../Landing/landingAudio';
import type { LandingData } from '../Landing/leoPart1';
import { SPEED_SEQUENCES } from '../Player/hooks/constants';
import { PART_MARKERS, PART_SECONDS } from './peaks';

/**
 * The player on the landing: Leo's part 1, phrase by phrase, by the app
 * player's own rules (×2 is 0.8 then 1, ×3 is 0.65, 0.8, 1; then the next
 * phrase). One per page, so every demo on it plays through the same audio and
 * starting one stops the other.
 *
 * The playhead moves every frame, so it is not React state: `onTime` hands it
 * to whoever draws it.
 */

/** The breath between two repeats, and between two phrases. */
const GAP_MS = 420;

export interface PhraseDemo {
  ready: boolean;
  failed: boolean;
  /** Where each phrase starts, in seconds. */
  markers: number[];
  phrase: number;
  repeats: number;
  /** Which repeat of the phrase is on, from 0. */
  pass: number;
  rate: number;
  playing: boolean;
  /** Which demo started what is playing: the player itself or a named one. */
  source: string | null;
  bounds: (phrase: number) => [start: number, end: number];
  toggle: () => void;
  stop: () => void;
  goTo: (phrase: number) => void;
  setRepeats: (count: number) => void;
  setRate: (rate: number) => void;
  /** Plays one phrase at these speeds and stops; `done` only when it was heard to the end. `from` starts it later than its beginning, in seconds. */
  playOnce: (source: string, phrase: number, rates: number[], done?: () => void, from?: number) => void;
  /** Plays a short clip (a word, a quiz question). */
  playClip: (source: string, url: string) => void;
  onTime: (listener: (seconds: number) => void) => () => void;
  /** The phrase the player has just played out, with all its repeats; a new `id` each time. */
  done?: { id: number; index: number; repeats: number } | null;
}

export const PLAYER = 'player';

interface Now {
  phrase: number;
  pass: number;
  rate: number;
  playing: boolean;
  source: string | null;
}

/** `until` is where the last phrase ends, for a demo of only some of the part's phrases; by default the end of the part. */
export function usePhraseDemo({ leo, audio, failed }: LandingData, until?: number): PhraseDemo {
  const markers = leo?.markers.length ? leo.markers : PART_MARKERS;
  const [repeats, setRepeatsState] = useState(3);
  const [now, setNow] = useState<Now>({ phrase: 0, pass: 0, rate: SPEED_SEQUENCES[3][0], playing: false, source: null });

  const [done, setDone] = useState<PhraseDemo['done']>(null);

  /** The speeds the player goes through on each phrase: a repeat count's own ladder, or one picked speed. */
  const ladder = useRef<number[]>(SPEED_SEQUENCES[3]);
  const cancel = useRef<(() => void) | null>(null);
  const gap = useRef(0);
  const listeners = useRef(new Set<(seconds: number) => void>());

  const bounds = useCallback(
    (i: number): [number, number] => [markers[i], markers[i + 1] ?? until ?? audio?.duration() ?? PART_SECONDS],
    [markers, audio, until],
  );
  const tell = useCallback((seconds: number) => listeners.current.forEach((l) => l(seconds)), []);

  const halt = useCallback(() => {
    window.clearTimeout(gap.current);
    cancel.current?.();
    cancel.current = null;
  }, []);
  const stop = useCallback(() => {
    halt();
    setNow((n) => (n.playing ? { ...n, playing: false, source: null } : n));
  }, [halt]);
  const owner = useMemo<AudioOwner>(() => ({ stop }), [stop]);

  const run = useCallback(
    (source: string, phrase: number, pass: number, rates: () => number[], onward: boolean, done?: () => void, from?: number) => {
      if (!audio) return;
      halt();
      audio.claim(owner);
      const rate = rates()[pass] ?? 1;
      const [begin, end] = bounds(phrase);
      const start = from ?? begin;
      setNow({ phrase, pass, rate, playing: true, source });
      tell(start);
      cancel.current = audio.playRange(start, end - 0.05, rate, tell, (why) => {
        cancel.current = null;
        const again = pass + 1 < rates().length;
        const next = onward && phrase + 1 < markers.length;
        if (why !== 'blocked' && onward && !again) setDone((d) => ({ id: (d?.id ?? 0) + 1, index: phrase, repeats: rates().length }));
        if (why === 'blocked' || (!again && !next)) {
          setNow((n) => ({ ...n, playing: false, source: null }));
          if (why !== 'blocked') done?.();
          return;
        }
        gap.current = window.setTimeout(
          () => (again ? run(source, phrase, pass + 1, rates, onward, done, from) : run(source, phrase + 1, 0, rates, onward, done)),
          GAP_MS,
        );
      });
    },
    [audio, bounds, halt, markers.length, owner, tell],
  );

  useEffect(() => halt, [halt]);

  const playPlayer = useCallback((phrase: number) => run(PLAYER, phrase, 0, () => ladder.current, true), [run]);

  const goTo = useCallback(
    (phrase: number) => {
      const i = Math.max(0, Math.min(markers.length - 1, phrase));
      if (now.playing && now.source === PLAYER) return playPlayer(i);
      halt();
      setNow({ phrase: i, pass: 0, rate: ladder.current[0], playing: false, source: null });
      tell(markers[i]);
    },
    [halt, markers, now.playing, now.source, playPlayer, tell],
  );

  const applyLadder = (rates: number[]) => {
    ladder.current = rates;
    if (now.playing && now.source === PLAYER) playPlayer(now.phrase);
    else setNow((n) => ({ ...n, pass: 0, rate: rates[0] }));
  };

  return {
    ready: Boolean(audio),
    failed,
    markers,
    repeats,
    ...now,
    done,
    bounds,
    stop,
    goTo,
    toggle: () => (now.playing && now.source === PLAYER ? stop() : playPlayer(now.phrase)),
    setRepeats: (count) => {
      setRepeatsState(count);
      applyLadder(SPEED_SEQUENCES[count]);
    },
    setRate: (rate) => {
      setRepeatsState(1);
      applyLadder([rate]);
    },
    playOnce: (source, phrase, rates, done, from) => run(source, phrase, 0, () => rates, false, done, from),
    playClip: (source, url) => {
      if (!audio) return;
      halt();
      audio.claim(owner);
      setNow((n) => ({ ...n, playing: true, source }));
      cancel.current = audio.playClip(url, () => {
        cancel.current = null;
        setNow((n) => ({ ...n, playing: false, source: null }));
      });
    },
    onTime: useCallback((listener) => {
      listeners.current.add(listener);
      return () => {
        listeners.current.delete(listener);
      };
    }, []),
  };
}
