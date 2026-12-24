import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { IoAirplaneOutline, IoBriefcaseOutline, IoCartOutline, IoPartlySunnyOutline, IoPlay, IoPlayBack, IoRefresh } from 'react-icons/io5';
import { PiHandTapBold } from 'react-icons/pi';
import { PLAYBACK_RATES } from '../Player/hooks/constants';
import dreamImg from '../../assets/landing/cast/p-new-car-1-03.webp';
import keysImg from '../../assets/landing/cast/p-new-car-5-02.webp';
import awayImg from '../../assets/landing/cast/p-new-car-4-03.webp';
import sadImg from '../../assets/landing/cast/p-new-car-3-04.webp';
import { SheepThinking, ShipSinking } from './Perception';
import { Actor } from './StepActor';
import { TRY_MARKERS, TRY_PEAKS } from './TryPlayer';

/**
 * The four pictures of Difference.tsx. Each is one drawing in two states, the
 * usual way and malako's, and turning from one to the other is what makes the
 * point: words become sound, buttons pressed by hand become a run of speeds,
 * stray cards become a page of comic, two words that sounded the same come apart.
 *
 * All of the movement is CSS (differenceScenes in twoProblems.css) hung on
 * `.is-ours` of the frame, so it stops with the band when it is off screen.
 * Example words are language data and stay in code.
 *
 * Pressed, a scene sounds (Difference.tsx) and its picture follows the sound: the
 * word being said, the speed being played, the panel being told. While the story's
 * recording plays, `.is-sounding` puts the CSS loops aside for the real playhead.
 */

export interface SceneProps {
  ours: boolean;
  /** Which of the spoken lines is being said, or -1. */
  step: number;
  /** The story's recording is playing in this scene: at what speed, and its playhead. */
  tape: { rate: number; onTime: (listener: (seconds: number) => void) => () => void } | null;
}

const v = (vars: Record<string, string | number>) => vars as CSSProperties;
const bars = (peaks: number[]) => peaks.map((p, i) => <i key={i} style={{ height: `${Math.max(8, p)}%` }} />);

const HEADPHONES = ['headphones'] as const;
/** Where «it is convenient for me to work here» is in the recording, in seconds: the end of the demo's second sentence. */
export const LINE_FROM = 35.25;
const LINE_UNTIL = 37.3;
const WORDS = ['it', 'is', 'convenient', 'for', 'me', 'to', 'work', 'here'];
const LETTERS = WORDS.join('').length;
/** A word's own little wave: three bars a letter, swelling and falling away, no two words alike. */
const wordWave = (w: string, seed: number) => {
  const n = w.length * 3;
  return Array.from({ length: n }, (_, k) => Math.round(100 * Math.sin((Math.PI * (k + 1)) / (n + 1)) ** 0.6 * (0.45 + 0.55 * Math.abs(Math.sin(k * 1.9 + seed * 2.3)))));
};

/** The line is read along word by word; then the letters go and each word is only its sound. */
export function ReadOrListen({ ours, tape }: SceneProps) {
  const [word, setWord] = useState(-1);
  const onTime = tape?.onTime;
  useEffect(() => {
    if (!onTime) return;
    // the words share the stretch by their length, which is close enough to follow by eye
    const off = onTime((s) => {
      const said = ((s - LINE_FROM) / (LINE_UNTIL - LINE_FROM)) * LETTERS;
      let sum = 0;
      setWord(WORDS.findIndex((w) => (sum += w.length) > said));
    });
    return () => { off(); setWord(-1); };
  }, [onTime]);
  return (
    <>
      <Actor action={ours ? 'listen' : 'idle'} expression={ours ? 'happy' : 'neutral'} wear={ours ? HEADPHONES : undefined} closedEyes={ours} className="ds-penguin" />
      <p className="ds-line">
        {WORDS.map((w, i) => (
          <span key={w} className={`ds-word${word === i ? ' on' : ''}`} style={v({ '--i': i })}>
            <span lang="en">{w}</span>
            <span className="ds-word-wave">{bars(wordWave(w, i))}</span>
          </span>
        ))}
      </p>
    </>
  );
}

const SLOWEST = Math.min(...PLAYBACK_RATES);

/** One wave and a hand busy with the buttons; then the hand is gone and the three speeds play by themselves. */
export function ByHandOrItself({ tape }: SceneProps) {
  const wave = TRY_PEAKS[0].slice(2, 42);
  const rows = useRef<(HTMLDivElement | null)[]>([]);
  const onTime = tape?.onTime;
  const rate = tape?.rate;
  useEffect(() => {
    if (!onTime || rate === undefined) return;
    const row = PLAYBACK_RATES.indexOf(rate);
    // the ones before it have been heard, the ones after it wait
    rows.current.forEach((el, i) => el?.style.setProperty('--p', i < row ? '1' : '0'));
    const [start, end] = [TRY_MARKERS[0], TRY_MARKERS[1]];
    return onTime((s) => {
      const bar = ((s - start) / (end - start)) * TRY_PEAKS[0].length - 2;
      rows.current[row]?.style.setProperty('--p', String(Math.min(1, Math.max(0, bar / wave.length))));
    });
  }, [onTime, rate, wave.length]);
  return (
    <>
      {PLAYBACK_RATES.map((r, i) => (
        <div key={r} ref={(el) => { rows.current[i] = el; }} className="ds-speed" style={v({ '--i': i, '--w': `${(SLOWEST / r) * 100}%` })}>
          <b>{r}</b>
          <span className="ds-speed-box">
            <span className="ds-speed-wave">
              <span>{bars(wave)}</span>
              <span className="ds-speed-on">{bars(wave)}</span>
            </span>
          </span>
        </div>
      ))}
      <div className="ds-buttons">
        <span><IoPlayBack /></span>
        <span className="ds-buttons-n">0.65</span>
        <span><IoRefresh /></span>
        <span><IoPlay /></span>
        <PiHandTapBold className="ds-hand" />
      </div>
    </>
  );
}

/** Each panel's place on the page, and where its card lies while the cards have nothing to do with each other. */
const CARDS: { img: string; Icon: typeof IoCartOutline; at: [number, number, number, number]; stray: [number, number, number]; focus?: string }[] = [
  { img: dreamImg, Icon: IoAirplaneOutline, at: [0, 0, 46, 54], stray: [-4, 10, -13], focus: '50% 30%' },
  { img: keysImg, Icon: IoCartOutline, at: [46, 0, 54, 54], stray: [12, -8, 9], focus: '40% 30%' },
  { img: awayImg, Icon: IoPartlySunnyOutline, at: [0, 54, 60, 46], stray: [6, 12, 7] },
  { img: sadImg, Icon: IoBriefcaseOutline, at: [60, 54, 40, 46], stray: [-2, -10, -10], focus: '50% 30%' },
];

/** Four cards about four different things turn over and close up into one page: Leo's red Fiat, from the dream to the loss. */
export function StrayOrStory({ step }: SceneProps) {
  return (
    <div className={`ds-page${step >= 0 ? ' has-on' : ''}`}>
      {CARDS.map(({ img, Icon, at, stray, focus }, i) => (
        <span key={img} className={`ds-card${step === i ? ' on' : ''}`} style={v({ '--i': i, left: `${at[0]}%`, top: `${at[1]}%`, width: `${at[2]}%`, height: `${at[3]}%`, '--x': `${stray[0]}%`, '--y': `${stray[1]}%`, '--r': `${stray[2]}deg` })}>
          <img src={img} alt="" loading="lazy" draggable={false} style={{ objectPosition: focus }} />
          <span className="ds-card-back"><Icon /></span>
        </span>
      ))}
    </div>
  );
}

const PAIR: { word: ReactNode; ru: string; Pic: typeof ShipSinking; w: string }[] = [
  { word: <>sh<em>i</em>p</>, ru: 'корабль', Pic: ShipSinking, w: '58%' },
  { word: <>sh<em>ee</em>p</>, ru: 'овца', Pic: SheepThinking, w: '100%' },
];
const VOICE = [16, 30, 42, 36, 28, 74, 96, 88, 99, 82, 60, 12, 4, 38, 22];

/** Both words are known, and both sound «шип»; then the length of the vowel is heard and they are two words. */
export function SameOrApart({ step }: SceneProps) {
  return (
    <>
      {PAIR.map(({ word, ru, Pic, w }, i) => (
        <div key={ru} className={`ds-pair${step === i ? ' on' : ''}`} style={v({ '--w': w })}>
          <p className="ds-pair-card"><b lang="en">{word}</b><span lang="ru">{ru}</span></p>
          <span className="ds-pair-box"><span className="ds-pair-wave">{bars(VOICE)}</span></span>
          <span className="ds-pair-end">
            <b lang="ru">«шип»</b>
            <Pic />
          </span>
        </div>
      ))}
    </>
  );
}
