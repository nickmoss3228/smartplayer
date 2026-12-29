// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import '../../i18n';
import ru from '../../locales/ru/translation.json';
import type { PhraseDemo } from '../LandingVariants/usePhraseDemo';
import { VoicePractice } from './VoicePractice';
import { peaksOf } from './useVoiceTake';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const { voice } = ru.iceberg.two;

/** A microphone fed by hand: `say(ms, loud)` is what it hears. */
let node: { onaudioprocess: ((e: unknown) => void) | null };
const RATE = 16000;
const closed = vi.fn();
class FakeContext {
  sampleRate = RATE;
  destination = {};
  resume = async () => {};
  close = async () => {};
  createMediaStreamSource = () => ({ connect: (n: unknown) => n });
  createScriptProcessor = () => (node = { onaudioprocess: null, connect: (n: unknown) => n } as never);
}
const say = (ms: number, loud: number) => act(() => {
  for (let at = 0; at < ms; at += 100) {
    const samples = new Float32Array(RATE / 10).map((_, i) => loud * Math.sin(i / 4));
    node.onaudioprocess?.({ inputBuffer: { getChannelData: () => samples } });
  }
});

const played: string[] = [];
const demo = {
  ready: true, playing: false, source: null, stop: () => { played.push('stop'); },
  playOnce: (source: string, _p: number, _r: number[], done?: () => void) => { played.push(source); done?.(); },
  playClip: (source: string, url: string) => { played.push(`${source} ${url}`); },
} as unknown as PhraseDemo;

let root: Root;
let container: HTMLDivElement;
const hint = () => container.querySelector('.ck-head-text')!.textContent;
const button = (text: string) => [...container.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent === text || b.getAttribute('aria-label') === text);
const microphone = (getUserMedia: () => Promise<unknown>) => Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia } });

beforeEach(() => {
  played.length = 0;
  closed.mockClear();
  vi.stubGlobal('AudioContext', FakeContext);
  vi.stubGlobal('GainNode', class { connect(n: unknown) { return n; } });
  URL.createObjectURL = () => 'blob:take';
  URL.revokeObjectURL = () => {};
  microphone(async () => ({ getTracks: () => [{ stop: closed }] }));
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => root.render(<VoicePractice demo={demo} />));
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

it('records a sentence, stops by itself and plays it after the narrator', async () => {
  await act(async () => button(voice.record)!.click());
  expect(played).toEqual(['stop']); // the microphone must not hear the narrator
  expect(hint()).toBe(voice.speak);
  say(500, 0.0005);
  say(2000, 0.4);
  expect(button(voice.stop)).toBeDefined();
  say(1200, 0.0005);
  expect(hint()).toBe(voice.done);
  expect(closed).toHaveBeenCalled();
  act(() => button(voice.compare)!.click());
  expect(played).toEqual(['stop', 'ck-voice', 'ck-mine blob:take']);
});

it('says so when nothing was heard, and lets them try again', async () => {
  await act(async () => button(voice.record)!.click());
  say(1500, 0.0005);
  act(() => button(voice.stop)!.click());
  expect(hint()).toBe(voice.quiet);
  expect(button(voice.record)).toBeDefined();
});

it('says so when the microphone is refused', async () => {
  microphone(async () => { throw new Error('NotAllowedError'); });
  await act(async () => button(voice.record)!.click());
  expect(hint()).toBe(voice.denied);
  expect(button(voice.record)!.disabled).toBe(false);
});

it('closes the microphone when the page is left mid-recording', async () => {
  await act(async () => button(voice.record)!.click());
  act(() => root.render(null));
  expect(closed).toHaveBeenCalled();
});

it('draws a take by its own loudness', () => {
  expect(peaksOf(new Float32Array([0, 0, 0.2, -0.4]), 2)).toEqual([0, 99]);
});
