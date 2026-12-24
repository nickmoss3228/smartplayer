import { useCallback, useEffect, useRef, useState, type ComponentType } from 'react';
import { useTranslation } from 'react-i18next';
import { IoPause, IoVolumeHigh } from 'react-icons/io5';
import { SPEED_SEQUENCES } from '../Player/hooks/constants';
import { ByHandOrItself, LINE_FROM, ReadOrListen, SameOrApart, StrayOrStory, type SceneProps } from './DifferenceScenes';
import { useNear } from './FeatureCarousel';
import { prefersStill } from './Lazy3D';
import { canSpeak, hush, say, type Lang } from './speech';
import { useStoryDemo } from './StoryDemo';
import { useInView } from './useInView';

/**
 * What sets malako apart, after the stories. Other audio courses were read up on
 * (2026-12-24: AllEars, Dictingo, Beelinguapp, LingQ, Polyglot's «Аудирование»,
 * Puzzle English, Pimsleur): nearly all put the text or subtitles beside the
 * sound, and those that can slow down and repeat leave it to the listener. No
 * service is named, and there is nothing here against AI tutors: malako may have
 * one itself.
 *
 * Each point is a picture (DifferenceScenes) that opens on the usual way and,
 * once it has been looked at for a moment, turns into malako's. The two lines
 * under it say the same in words and are its switch: press either to see it.
 *
 * Press the picture and it sounds, whichever way it is showing: two of them play
 * the story's own recording, the other two are said by the browser's voice, which
 * also stands in for the recording until it has loaded.
 */
interface Row {
  title: string;
  usual: string;
  ours: string;
}

interface Line {
  text: string;
  lang?: Lang;
  rate?: number;
}
/** What a scene says one way: a phrase of the demo's recording, spoken lines, or the first with the second to fall back on. */
interface Sound {
  tape?: { phrase: number; rates: number[]; from?: number };
  lines: Line[];
}

const LINE = 'It is convenient for me to work here.';
const STUDENT = 'I’m a student and I’m studying designing now.';
const RISING = SPEED_SEQUENCES[3];
const HEARD: Sound = { tape: { phrase: 1, rates: [1], from: LINE_FROM }, lines: [{ text: LINE }] };

/** In the order of iceberg.two.difference.rows. What is said is language data and stays in code. */
const SCENES: { cls: string; Scene: ComponentType<SceneProps>; usual: Sound; ours: Sound }[] = [
  // the same words both ways: only what the eyes do changes
  { cls: 'ds-read', Scene: ReadOrListen, usual: HEARD, ours: HEARD },
  {
    cls: 'ds-hand-or',
    Scene: ByHandOrItself,
    usual: { tape: { phrase: 0, rates: [1] }, lines: [{ text: STUDENT }] },
    ours: { tape: { phrase: 0, rates: RISING }, lines: RISING.map((rate) => ({ text: STUDENT, rate })) },
  },
  // four phrase-book lines, or one story: a line for each card
  {
    cls: 'ds-story',
    Scene: StrayOrStory,
    usual: { lines: [{ text: 'At the airport.' }, { text: 'At the supermarket.' }, { text: 'What’s the weather like?' }, { text: 'At the office.' }] },
    ours: { lines: [{ text: 'My first car! A red Fiat!' }, { text: 'I bought it.' }, { text: 'And then a girl drove away in it.' }, { text: 'Long story…' }] },
  },
  // what a Russian ear makes of both words; then the words themselves, slowly enough to hear the length
  {
    cls: 'ds-ear',
    Scene: SameOrApart,
    usual: { lines: [{ text: 'шип', lang: 'ru-RU' }, { text: 'шип', lang: 'ru-RU' }] },
    ours: { lines: [{ text: 'ship', rate: 0.7 }, { text: 'sheep', rate: 0.6 }] },
  },
];
/** How long the usual way is shown before it turns, ms. */
const TURN_AFTER = 2800;
/** The breath between two spoken lines, ms. */
const BREATH = 380;
/** About how long a line takes to say, ms: some browsers report a line said the moment it is asked for, and the picture must not race through. */
const atLeast = (text: string, rate: number) => Math.max(600, (text.length * 60) / rate);
const sourceOf = (k: number) => `scene-${k}`;

/** The section's one voice: which scene is sounding, and which of its spoken lines. */
function useSceneSound(near: boolean) {
  const { demo } = useStoryDemo(near);
  const [said, setSaid] = useState<{ scene: number; step: number } | null>(null);
  /** Bumped to call off a run of lines: each step checks it is still its own. */
  const run = useRef(0);
  const timer = useRef(0);

  const quiet = useCallback(() => {
    run.current++;
    window.clearTimeout(timer.current);
    setSaid(null);
  }, []);
  // the player or another part of the page started the recording: the lines give way
  const { playing } = demo;
  useEffect(() => { if (playing) quiet(); }, [playing, quiet]);
  useEffect(() => () => {
    run.current++;
    window.clearTimeout(timer.current);
    hush();
  }, []);

  const sounding = demo.playing && demo.source?.startsWith('scene-') ? Number(demo.source.slice(6)) : (said?.scene ?? -1);
  const stop = () => {
    if (sounding < 0) return;
    quiet();
    hush();
    demo.stop();
  };
  const play = (scene: number, { tape, lines }: Sound) => {
    quiet();
    hush();
    if (tape && demo.ready) return demo.playOnce(sourceOf(scene), tape.phrase, tape.rates, undefined, tape.from);
    demo.stop();
    const mine = run.current;
    const next = (step: number) => {
      if (run.current !== mine) return;
      if (step >= lines.length) return setSaid(null);
      setSaid({ scene, step });
      const { text, lang = 'en-US', rate = 0.9 } = lines[step];
      const begun = performance.now();
      say(text, lang, () => {
        const left = Math.max(0, atLeast(text, rate) - (performance.now() - begun));
        if (run.current === mine) timer.current = window.setTimeout(() => next(step + 1), left + BREATH);
      }, rate);
    };
    next(0);
  };
  return {
    sounding,
    stop,
    play,
    can: (s: Sound) => canSpeak || Boolean(s.tape && demo.ready),
    propsFor: (scene: number): Omit<SceneProps, 'ours'> => ({
      step: said?.scene === scene ? said.step : -1,
      tape: demo.playing && demo.source === sourceOf(scene) ? { rate: demo.rate, onTime: demo.onTime } : null,
    }),
  };
}

function Point({ row, k, sound }: { row: Row; k: number; sound: ReturnType<typeof useSceneSound> }) {
  const { t } = useTranslation();
  const { cls, Scene, ...ways } = SCENES[k];
  const [ref, seen] = useInView<HTMLDivElement>(0.6);
  const [ours, setOurs] = useState(prefersStill);
  const [touched, setTouched] = useState(false);
  useEffect(() => {
    if (!seen || touched) return;
    const id = window.setTimeout(() => setOurs(true), TURN_AFTER);
    return () => window.clearTimeout(id);
  }, [seen, touched]);

  const on = sound.sounding === k;
  const way = ours ? ways.ours : ways.usual;
  const scene = sound.propsFor(k);
  const show = (next: boolean) => {
    setTouched(true);
    if (on && next !== ours) sound.stop();
    setOurs(next);
  };
  const press = () => {
    // it is being listened to: it no longer turns by itself
    setTouched(true);
    if (on) sound.stop();
    else sound.play(k, way);
  };
  const side = (mine: boolean) => (
    <button type="button" className={`df-side${mine ? ' df-side-ours' : ''}`} aria-pressed={ours === mine} onClick={() => show(mine)}>
      <b>{t(mine ? 'iceberg.two.difference.ours' : 'iceberg.two.difference.usual')}</b> {mine ? row.ours : row.usual}
    </button>
  );
  return (
    <li className="df-point">
      <div className="ds-frame">
        <div ref={ref} className={`ds ${cls}${ours ? ' is-ours' : ''}${scene.tape ? ' is-sounding' : ''}`} aria-hidden="true"><Scene ours={ours} {...scene} /></div>
        {/* the whole picture is the button; the disc on its edge says so */}
        {sound.can(way) && (
          <button type="button" className={`ds-play${on ? ' on' : ''}`} onClick={press} aria-pressed={on} aria-label={`${t('iceberg.two.checks.listen')}: ${row.title}`}>
            <span aria-hidden="true">{on ? <IoPause /> : <IoVolumeHigh />}</span>
          </button>
        )}
      </div>
      <h3>{row.title}</h3>
      <div className="df-sides" role="group" aria-label={row.title}>
        {side(false)}
        {side(true)}
      </div>
    </li>
  );
}

export default function Difference() {
  const { t } = useTranslation();
  const rows = t('iceberg.two.difference.rows', { returnObjects: true }) as Row[];
  const sectionRef = useRef<HTMLElement>(null);
  const sound = useSceneSound(useNear(sectionRef));
  return (
    <section ref={sectionRef} className="ib-sec df" aria-labelledby="df-title">
      <div className="ib-wrap">
        <h2 id="df-title" className="ib-kicker">{t('iceberg.two.difference.title')}</h2>
        <ul className="df-points">
          {SCENES.map((s, k) => rows[k] && <Point key={s.cls} row={rows[k]} k={k} sound={sound} />)}
        </ul>
      </div>
    </section>
  );
}
