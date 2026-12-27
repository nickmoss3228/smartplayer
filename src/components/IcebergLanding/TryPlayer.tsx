import { lazy, Suspense, useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { IoChevronBack, IoChevronForward } from 'react-icons/io5';
import type { LeoPart1 } from '../Landing/leoPart1';
import { PLAYER, type PhraseDemo } from '../LandingVariants/usePhraseDemo';
import { ComicsDisplay } from '../Player/Comics/ComicsDisplay';
import { MobileProgressBar } from '../Player/Controls/MobileProgressBar';
import { PlayerControls } from '../Player/Controls/PlayerControls';
import { TimeMarkers } from '../Player/Controls/TimeMarkers';
import { formatTime } from '../Player/hooks/constants';
import { playerThemes } from '../Player/playerThemes';
import WordsButton from '../Player/Vocabulary/WordsButton';
import type { SentenceProgress } from '../Player/WaveformDisplay';
import XpBar from '../Experience/XpBar';
import { ExperienceDemo, useExperience, type Gain } from '../../context/ExperienceContext';
import { listeningXp, type Repeats } from '../../modules/experience/math';
import Sheet from '../Sheet/Sheet';
import { useWordLook, wordPageClass } from '../../modules/vocab/wordLook';
import PartQuiz, { QUESTION } from './PartQuiz';
import comicAhead from '../../assets/landing/player-comic.webp';

const WordWindow = lazy(() => import('../Player/Vocabulary/WordWindow'));

/**
 * The app's player on the landing, over two sentences of Leo's first part. It is
 * put together from the player's own components (the comic, the words and practice
 * buttons, the timeline, the controls, the level's gradient), so it looks and
 * works as the app does and follows it when the app changes. Phones get the
 * phone player, wide screens the desktop one.
 *
 * As in the app, the quiz is not beside the player but inside it: «Практика» opens
 * it in the same panel (PartQuiz: the app's own Quiz, with one question of the part), and it
 * lights up once both sentences have been heard. Unlike the app it is never locked:
 * a visitor may go straight to it.
 */

/** Where the two sentences start, and where the second ends, in seconds. */
export const TRY_MARKERS = [29, 33];
export const TRY_UNTIL = 37.6;
const START = TRY_MARKERS[0];
const LENGTH = TRY_UNTIL - START;
/** The two phrases on the demo's own clock, which starts at the first of them. */
const MARKERS = TRY_MARKERS.map((time, i) => ({ time: time - START, label: String(i + 1), color: '' }));
/** The sentences' loudness, measured from the recording (0-99), 11 bars a second. */
// prettier-ignore
export const TRY_PEAKS = [
  [2,1,28,14,88,25,38,70,31,41,35,99,40,28,24,40,36,26,16,55,36,14,14,7,26,45,17,25,39,43,42,24,4,20,26,27,33,41,3,10,11,8,1,1],
  [1,1,1,1,2,1,1,69,28,40,99,78,87,52,4,60,43,17,68,45,18,9,1,1,1,36,69,47,32,54,58,10,52,47,37,30,46,45,52,25,44,40,33,32,17,9,2,1,1,2],
];
const BARS = TRY_PEAKS.flat();
const STARTS = MARKERS.map((m) => m.time);

/**
 * The top of the part's comic, small and shipped with the page: it fills the frame while the
 * story and then its full picture (400 KB, from the storage) are on their way. Cut from the
 * part's comic.jpg; make it anew if that one is redrawn.
 */
const AHEAD = { backgroundImage: `url(${comicAhead})` };

const NONE: Set<string> = new Set();
const sayKey = (rate: number) => (rate <= 0.65 ? 'slow' : rate < 1 ? 'mid' : 'full');
/** From here up there is room for the desktop player. */
const WIDE = '(min-width: 900px)';

function useWide() {
  const [wide, setWide] = useState(() => window.matchMedia(WIDE).matches);
  useEffect(() => {
    const mq = window.matchMedia(WIDE);
    const on = () => setWide(mq.matches);
    on();
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return wide;
}

/** The desktop waveform, drawn from the measured peaks where the app's is drawn by wavesurfer: same colours, same phrase marks. */
function Waveform({ demo, onPhrase, sentences }: { demo: PhraseDemo; onPhrase: (time: number) => void; sentences: SentenceProgress }) {
  const box = useRef<HTMLDivElement>(null);
  const { onTime } = demo;
  useEffect(() => onTime((s) => box.current?.style.setProperty('--played', String(Math.min(1, Math.max(0, (s - START) / LENGTH))))), [onTime]);
  const bars = BARS.map((p, i) => <i key={i} style={{ height: `${Math.max(5, p)}%` }} />);
  return (
    <div ref={box} data-milk-origin className="tpl-wave relative isolate h-[60px] rounded-tile bg-black/15 px-2 py-1">
      <span className="tpl-bars" aria-hidden="true">{bars}</span>
      <span className="tpl-bars tpl-bars-on" aria-hidden="true">{bars}</span>
      <TimeMarkers timeMarkers={MARKERS} durationSeconds={LENGTH} onMarkerClick={onPhrase} activeIndex={demo.phrase} sentences={sentences} />
    </div>
  );
}

export default function TryPlayer({ demo, leo }: { demo: PhraseDemo; leo: LeoPart1 | null }) {
  const { t } = useTranslation();
  const wide = useWide();
  const [look] = useWordLook();
  const [view, setView] = useState<'player' | 'quiz'>('player');
  const [words, setWords] = useState(false);
  /** Off plays the two sentences one after the other, as the app's «Подряд». */
  const [phrases, setPhrases] = useState(true);
  const [heard, setHeard] = useState(false);
  const [clock, setClock] = useState('0:00');
  const at = useRef(0);
  const panel = useRef<HTMLElement>(null);

  const mine = demo.playing && demo.source === PLAYER;
  const { onTime, phrase } = demo;
  useEffect(() => onTime((s) => {
    at.current = Math.min(LENGTH, Math.max(0, s - START));
    setClock(formatTime(at.current));
  }), [onTime]);
  const getAudioTime = useCallback(() => at.current, []);

  // XP as the app counts it, but only for show: nothing here is saved.
  const { economy } = useExperience();
  const { done } = demo;
  const [earned, setEarned] = useState<{ xp: number; gain: Gain | null; sentences: SentenceProgress }>({
    xp: 0,
    gain: null,
    sentences: { best: MARKERS.map(() => 0), missed: [], last: null },
  });
  const counted = useRef(0);
  useEffect(() => {
    if (!done || done.id === counted.current) return;
    counted.current = done.id;
    const { id, index } = done;
    const repeats = Math.min(3, Math.max(1, done.repeats)) as Repeats;
    setEarned(({ xp, sentences }) => {
      const seconds = (STARTS[index + 1] ?? LENGTH) - STARTS[index];
      const more = listeningXp(economy, { difficulty: 'easy', seconds, repeats, fullPay: sentences.best[index] === 0 }, () => 0.5);
      return {
        xp: xp + more,
        gain: { id, kind: 'sentence', xp: more, milk: 0, sentence: index },
        sentences: { best: sentences.best.map((b, i) => (i === index ? Math.max(b, repeats) : b)), missed: [], last: { id, index, repeats } },
      };
    });
  }, [done, economy]);
  const xpBar = (
    <ExperienceDemo xp={earned.xp} gain={earned.gain}>
      <XpBar markers={STARTS} duration={LENGTH} className="mt-4" />
    </ExperienceDemo>
  );

  // both sentences heard to the end: the practice lights up
  const was = useRef(false);
  useEffect(() => {
    if (was.current && !mine && phrase === TRY_MARKERS.length - 1 && at.current > LENGTH - 0.4) setHeard(true);
    was.current = mine;
  }, [mine, phrase]);

  const toPhrase = (time: number) => demo.goTo(MARKERS.filter((m) => m.time <= time + 0.05).length - 1);
  const toggleMode = () => {
    if (phrases) demo.setRate(1);
    else demo.setRepeats(3);
    setPhrases(!phrases);
  };

  const open = (next: typeof view) => {
    demo.stop();
    setView(next);
    // the panel may be scrolled past its top on a phone: what opens inside it starts there
    const el = panel.current;
    if (el && el.getBoundingClientRect().top < 52) el.scrollIntoView({ block: 'start' });
  };

  const clip = useRef<HTMLAudioElement | null>(null);
  useEffect(() => () => clip.current?.pause(), []);
  const playWord = useCallback((_key: string, url: string) => {
    clip.current?.pause();
    clip.current = new Audio(url);
    clip.current.play().catch(() => {});
    return clip.current;
  }, []);

  // fetched ahead, so the question is there the moment the quiz opens (its answers wait for it to be heard)
  const asked = leo?.quiz[QUESTION]?.audio?.fast;
  useEffect(() => {
    if (!asked) return;
    const ahead = new Audio();
    ahead.preload = 'auto';
    ahead.src = asked;
    return () => ahead.removeAttribute('src');
  }, [asked]);

  const status = demo.failed ? t('landingV.player.failed') : t(`landingV.player.say.${mine ? sayKey(demo.rate) : 'idle'}`);
  const controls = (layout: 'mobile' | 'desktop') => (
    <PlayerControls
      layout={layout}
      isPlaying={mine}
      isControlledMode={phrases}
      onToggleControlledMode={toggleMode}
      onPlayPause={demo.toggle}
      isEnhancedMode={phrases}
      onToggleEnhancedMode={toggleMode}
      isEnhancedSessionActive={mine}
      repeatCount={demo.repeats}
      onRepeatCountChange={demo.setRepeats}
      playbackRate={demo.rate}
      onSpeedChange={demo.setRate}
      onPrev={() => demo.goTo(phrase - 1)}
      onNext={() => demo.goTo(phrase + 1)}
      canGoPrev={demo.ready && phrase > 0}
      canGoNext={demo.ready && phrase < TRY_MARKERS.length - 1}
      // the app's SOS says the phrase again, clearly; here, the same phrase at the slowest speed
      onOpenHelp={() => demo.playOnce(PLAYER, phrase, [0.65])}
      hasHelpAudio={demo.ready}
      showKeys={false}
    />
  );
  const count = t('practice.cardCount', { count: 1 });

  let body: ReactNode;
  if (view === 'quiz') {
    body = <PartQuiz leo={leo} onBack={() => open('player')} />;
  } else if (wide) {
    body = (
      <div className="flex flex-1 flex-col gap-4 text-left">
        <div className="tpl-ahead h-[200px]" style={AHEAD}>{leo?.comicUrl && <ComicsDisplay variant="banner" src={leo.comicUrl} title={t('landingV.player.title')} />}</div>
        <div className="flex flex-col gap-1.5">
          <Waveform demo={demo} onPhrase={toPhrase} sentences={earned.sentences} />
          <div className="flex items-center justify-between gap-4 text-[12px] tabular-nums text-white">
            <span className="font-mono">{clock}</span>
            <span className="text-[15px] font-semibold" role="status">{status}</span>
            <span className="font-mono">{formatTime(LENGTH)}</span>
          </div>
        </div>
        {controls('desktop')}
        {xpBar}
        <button
          type="button"
          disabled={!leo}
          onClick={() => open('quiz')}
          className={`tpl-practice flex w-full cursor-pointer items-center gap-3.5 rounded-card bg-ink px-4 py-3.5 text-left text-panel-text shadow-lg transition-colors hover:bg-ink/90 disabled:cursor-default ${heard ? 'tpl-lit' : ''}`}
        >
          <span className="flex min-w-0 flex-col gap-0.5">
            <span className="text-[15px] font-bold">{t('practice.button')}</span>
            <span className="text-[14px] text-panel-dim">{count}</span>
          </span>
          <IoChevronForward size={18} className="ml-auto shrink-0 text-panel-dim" aria-hidden="true" />
        </button>
      </div>
    );
  } else {
    body = (
      <div className="flex flex-1 flex-col gap-2 text-left">
        <div className="tpl-comic tpl-ahead" style={AHEAD}>{leo?.comicUrl && <ComicsDisplay src={leo.comicUrl} title={t('landingV.player.title')} />}</div>
        <div className="tpl-tiles grid grid-cols-2 gap-2">
          <WordsButton compact total={leo?.words.length ?? 0} learned={0} onOpen={() => { demo.stop(); setWords(true); }} />
          <button
            type="button"
            disabled={!leo}
            onClick={() => open('quiz')}
            className={`flex min-h-16 w-full flex-col items-start justify-center rounded-tile px-3 py-2.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white ${heard ? 'tpl-lit bg-ink text-panel-text shadow-lg' : 'bg-white/[0.18] text-white'}`}
          >
            <b className="text-[15px] font-bold leading-snug">{t('practice.button')}</b>
            <span className={`text-[12.5px] leading-snug ${heard ? 'text-panel-dim' : 'text-white/90'}`}>{count}</span>
          </button>
        </div>
        <div data-milk-origin>
        <MobileProgressBar
          getAudioTime={getAudioTime}
          durationSeconds={LENGTH}
          timeMarkers={MARKERS}
          onSeek={(p) => toPhrase(p * LENGTH)}
          onMarkerClick={toPhrase}
          currentTime={clock}
          duration={formatTime(LENGTH)}
          isLoading={!demo.ready && !demo.failed}
          sentences={earned.sentences}
        />
        </div>
        <div className="mt-3">{controls('mobile')}</div>
        {xpBar}
      </div>
    );
  }

  return (
    <section ref={panel} className={`tpl bg-gradient-to-br ${playerThemes.easy.background}`} aria-label={t('landingV.player.label')}>
      <div className="tpl-in bg-white/15">
        <header className="relative flex min-h-[52px] items-center justify-center md:min-h-0">
          {view !== 'player' && (
            <button type="button" onClick={() => open('player')} aria-label={t('player.back')} className="absolute -left-2 grid h-11 w-11 cursor-pointer place-items-center rounded-full text-white transition-colors">
              <IoChevronBack className="h-5 w-5" aria-hidden="true" />
            </button>
          )}
          <div className={`min-w-0 text-center ${wide && view === 'player' ? 'mr-auto !text-left' : ''}`}>
            <p className="text-lg font-bold leading-tight text-white md:text-[22px] md:font-extrabold md:tracking-tight">{t('landingV.player.title')}</p>
            {/* a phone says here what it is doing; the desktop player says it under the waveform */}
            {view === 'player' && <p className="mt-0.5 text-[14px] font-medium leading-snug text-white/90" role={wide ? undefined : 'status'}>{wide ? t('landingV.player.story') : status}</p>}
          </div>
        </header>
        {body}
      </div>
      {words && leo && createPortal(
        <Sheet
          onClose={() => setWords(false)}
          labelledBy="tpl-words"
          widthClass="sm:max-w-xl"
          panelClass={`${wordPageClass(look)} rounded-t-[20px] sm:rounded-card h-[88dvh] sm:h-[80vh]`}
          handleClass={look === 'ink' ? 'bg-white/25' : 'bg-black/20'}
        >
          <Suspense fallback={null}>
            <WordWindow variant="sheet" words={leo.words} shape={leo.shape} seed="leo-1" partNumber={1} learnedWords={NONE} onPlay={playWord} onClose={() => setWords(false)} titleId="tpl-words" />
          </Suspense>
        </Sheet>,
        document.body,
      )}
    </section>
  );
}
