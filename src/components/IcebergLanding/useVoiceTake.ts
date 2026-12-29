import { useCallback, useEffect, useRef, useState } from 'react';
import { VoiceGate, levelDb } from '../../modules/repeatMode/voiceGate';
import { encodeWav, normalize, trimToSpeech } from '../../modules/repeatMode/takes';

/**
 * One sentence of the visitor's own, recorded on the landing by the player's rules
 * («Повтори за мной», useRepeatMode): it stops by itself once they have spoken and gone
 * quiet. The take is kept in memory only: nothing is sent, and it is gone with the page.
 */

/** Nobody needs longer for one sentence; a microphone left open is closed after it. */
const LONGEST_MS = 15000;
/** Listened to right after the microphone opens, to learn how loud the room is. */
const CALIBRATE_MS = 350;
/** While recording the wave grows by a bar this often. */
const BAR_MS = 90;
/** The bars of a finished take, as many as the narrator's. */
const BARS = 50;

export type VoiceState = 'idle' | 'asking' | 'recording' | 'done';
/** Why there is no take: no microphone or no permission; or nothing was heard. */
export type VoiceProblem = 'denied' | 'quiet' | null;

export interface VoiceTake { url: string; peaks: number[] }

/** Loudness of the take in `n` bars, 0–99, the loudest being 99. */
export function peaksOf(samples: Float32Array, n = BARS): number[] {
  const size = samples.length / n;
  const loud = Array.from({ length: n }, (_, k) => {
    let max = 0;
    for (let i = Math.floor(k * size); i < Math.floor((k + 1) * size); i++) max = Math.max(max, Math.abs(samples[i]));
    return max;
  });
  const top = Math.max(...loud) || 1;
  return loud.map((v) => Math.round((v / top) * 99));
}

const join = (chunks: Float32Array[]) => {
  const all = new Float32Array(chunks.reduce((sum, c) => sum + c.length, 0));
  let at = 0;
  for (const c of chunks) {
    all.set(c, at);
    at += c.length;
  }
  return all;
};

/** `seconds` is how long the narrator takes over the sentence. */
export function useVoiceTake(seconds: number) {
  const [state, setState] = useState<VoiceState>('idle');
  const [problem, setProblem] = useState<VoiceProblem>(null);
  const [take, setTake] = useState<VoiceTake | null>(null);
  /** The wave as it is being recorded. */
  const [live, setLive] = useState<number[]>([]);
  /** Closes the microphone; `keep` makes a take of what was said. Null while it is shut. */
  const close = useRef<((keep: boolean) => void) | null>(null);
  /** A newer request, or leaving the page, makes an older one's answer stale. */
  const request = useRef(0);

  const start = useCallback(async () => {
    close.current?.(false);
    const mine = ++request.current;
    setProblem(null);
    setLive([]);
    const fail = (why: VoiceProblem) => {
      setProblem(why);
      setState('idle');
    };
    if (!navigator.mediaDevices?.getUserMedia || typeof AudioContext === 'undefined') return fail('denied');
    setState('asking');
    // made inside the click: iOS keeps a context made after the permission question silent
    const ctx = new AudioContext();
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    } catch {
      void ctx.close().catch(() => {});
      if (mine === request.current) fail('denied');
      return;
    }
    if (mine !== request.current) {
      stream.getTracks().forEach((track) => track.stop());
      void ctx.close().catch(() => {});
      return;
    }
    void ctx.resume().catch(() => {});

    const gate = new VoiceGate();
    gate.start(seconds);
    const chunks: Float32Array[] = [];
    const room: number[] = [];
    let heardMs = 0;
    let barMs = 0;
    let bar = 0;
    let spoke = false;

    const source = ctx.createMediaStreamSource(stream);
    // deprecated, but the one way to read samples that needs no worklet file and runs in every
    // browser (useRepeatMode does the same); it only fires when wired to the output, hence the mute
    const capture = ctx.createScriptProcessor(2048, 1, 1);
    const mute = new GainNode(ctx, { gain: 0 });
    source.connect(capture).connect(mute).connect(ctx.destination);

    // a timer, not the samples' own clock: a microphone that sends nothing must be closed too
    const limit = window.setTimeout(() => close.current?.(true), LONGEST_MS);
    close.current = (keep) => {
      close.current = null;
      window.clearTimeout(limit);
      capture.onaudioprocess = null;
      stream.getTracks().forEach((track) => track.stop());
      const { sampleRate } = ctx;
      void ctx.close().catch(() => {});
      if (!keep) return;
      const speech = spoke ? trimToSpeech(join(chunks), sampleRate, gate.threshold) : null;
      if (!speech) return fail('quiet');
      const samples = normalize(speech);
      setTake({ url: URL.createObjectURL(encodeWav(samples, sampleRate)), peaks: peaksOf(samples) });
      setState('done');
    };

    capture.onaudioprocess = (event) => {
      const samples = new Float32Array(event.inputBuffer.getChannelData(0));
      const ms = (samples.length / ctx.sampleRate) * 1000;
      const db = levelDb(samples);
      chunks.push(samples);
      heardMs += ms;
      barMs += ms;
      bar = Math.max(bar, Math.min(1, Math.max(0, (db - gate.floorDb) / 55)));
      if (barMs >= BAR_MS) {
        const height = Math.round(bar * 99);
        setLive((bars) => [...bars, height].slice(-BARS));
        barMs = 0;
        bar = 0;
      }
      if (heardMs < CALIBRATE_MS) {
        room.push(db);
        gate.calibrate(room);
        return;
      }
      const heard = gate.push(db, ms);
      if (heard !== 'waiting') spoke = true;
      if (heard === 'done') close.current?.(true);
    };
    setState('recording');
  }, [seconds]);

  const finish = useCallback(() => close.current?.(true), []);

  useEffect(() => () => {
    request.current++;
    close.current?.(false);
  }, []);
  // each take's sound is let go when the next one replaces it, or with the page
  useEffect(() => (take ? () => URL.revokeObjectURL(take.url) : undefined), [take]);

  return { state, problem, take, live, start, finish };
}
