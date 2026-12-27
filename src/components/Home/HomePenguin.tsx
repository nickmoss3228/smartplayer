// components/Home/HomePenguin.tsx
//
// The penguin on the hub's house card, alive and never still for long. He
// greets the learner by name when they arrive (a line for the time of day, or "I
// missed you" after a few days away, or "I'm hungry" when the fridge is
// empty; a different line each time), then puts on a show for how he feels (penguinGreeting.ts has the
// moods and their routines):
// - treat (an ice cream today): over the moon, the craziest dances and cheers;
// - happy: a party: a groove, clapping, a crazy dance, jumps for joy;
// - low (the milk about to run out): worried, he frets and comes up to plead;
// - hungry: he sits down and cries, or waddles right up to the glass and
//   pleads with big eyes, then goes back;
// - calm (his house didn't load): smiling, a wave now and then.
// He stands full height on the hub's stage (PenguinHouseCard), left of the middle, with his speech bubble beside his head. A tap on him gets a
// reaction and a line.
//
// He sits above the card's stretched link, so tapping him does not open the
// house; tapping anywhere else on the card still does.

import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import Mascot, { type MascotAction } from '../Mascot/Mascot';
import { usePenguin } from '../../context/PenguinContext';
import {
  GREET_AGAIN_AFTER,
  ROUTINES,
  TAP_LINES,
  TAP_MOVES,
  breathFor,
  greetingMove,
  isSad,
  nextMove,
  nextRoutine,
  pickGreeting,
  pickLine,
  type Beat,
  type Mood,
  type Routine,
  type Spot,
} from './penguinGreeting';

const seenKey = (userId: string) => `malako.penguin.lastSeen.${userId}`;
const LAST_LINE_KEY = 'malako.penguin.lastLine';
const BUBBLE_MS = 5200;
/** A one-shot that never reports its end (the still picture, no WebGL) still moves on. */
const ONE_SHOT_FALLBACK_MS = 4000;

function readSeen(userId?: string): number | null {
  if (!userId) return null;
  try {
    const v = Number(localStorage.getItem(seenKey(userId)));
    return Number.isFinite(v) && v > 0 ? v : null;
  } catch {
    return null;
  }
}

function writeSeen(userId?: string) {
  if (!userId) return;
  try {
    localStorage.setItem(seenKey(userId), String(Date.now()));
  } catch {
    /* private mode: he just won't say he missed them */
  }
}

/** A welcome for this arrival, not the one he used last time on this device. */
function freshLine(key: ReturnType<typeof pickGreeting>): string {
  let last: string | null = null;
  try {
    last = localStorage.getItem(LAST_LINE_KEY);
  } catch {
    /* private mode: he may repeat himself */
  }
  const line = pickLine(key, last);
  try {
    localStorage.setItem(LAST_LINE_KEY, line);
  } catch {
    /* same */
  }
  return line;
}

const reducedMotion = () => typeof window !== 'undefined' && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

/** Where his feet are, above the card's bottom edge: on the front of the rug, just over the buttons. */
const FEET = '72px';
/**
 * His size where he stands: from the buttons up to the title. The picture he is
 * drawn in is 9/7 as tall as it is wide and he fills 73% of that height, with
 * 15% of it empty under his feet, so its bottom edge sits lower than they do.
 */
const SIZE = 'min(340px, 72cqw, calc((100cqh - 138px) / 0.73 * 7 / 9))';
const FLOOR = `calc(${FEET} - ${SIZE} * 9 / 7 * 0.15)`;
/**
 * Where he stands across the card: left of the middle, so the bubble fits at his
 * right. He comes up to the glass and goes back along this same line: a step to
 * the side would need him to turn that way, or he slides across the floor.
 */
const HOME_X = '36%';
/**
 * Which way he faces (radians). The camera stands a little to his side, so 0 is
 * three-quarters on; to come up to the glass he turns to face it squarely. He goes
 * back facing it too, stepping backwards: from behind, his eyes stand up over his
 * head and it reads as a face with no beak.
 */
const TO_CAMERA = Math.atan2(-2.1, 5.6);
/** He turns first, and only then sets off. */
const TURN_MS = 160;

export default function HomePenguin({ mood, name, userId }: { mood: Mood; name?: string; userId?: string }) {
  const { t } = useTranslation();
  const { look } = usePenguin();
  const sad = isSad(mood);
  const [beat, setBeat] = useState<Beat>(() => breathFor(mood));
  const [replay, setReplay] = useState(0);
  const [spot, setSpot] = useState<{ at: Spot; ms: number }>({ at: 'home', ms: 0 });
  const spotRef = useRef<Spot>('home');
  const [bubble, setBubble] = useState<string | null>(null);

  const beatRef = useRef<Beat>(beat);
  const queue = useRef<Beat[]>([]);
  const lastRoutine = useRef<Routine | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const bubbleTimer = useRef<number | undefined>(undefined);
  const nextRef = useRef<() => void>(() => {});
  const sadRef = useRef(sad);
  sadRef.current = sad;
  const moodRef = useRef(mood);
  moodRef.current = mood;

  const say = useCallback((text: string, ms = BUBBLE_MS) => {
    setBubble(text);
    window.clearTimeout(bubbleTimer.current);
    bubbleTimer.current = window.setTimeout(() => setBubble(null), ms);
  }, []);

  // play one beat; when it is over (its time, or its one-shot clip ends) the next one
  const play = useCallback((b: Beat) => {
    window.clearTimeout(timer.current);
    beatRef.current = b;
    setBeat(b);
    setReplay((r) => r + 1);
    if (b.spot) {
      spotRef.current = b.spot;
      setSpot({ at: b.spot, ms: b.ms });
    }
    if (reducedMotion()) return;
    timer.current = window.setTimeout(() => nextRef.current(), b.once ? ONE_SHOT_FALLBACK_MS : b.ms);
  }, []);

  const next = useCallback(() => {
    if (!queue.current.length) {
      const routine = nextRoutine(ROUTINES[moodRef.current], lastRoutine.current);
      lastRoutine.current = routine;
      queue.current = [...routine, breathFor(moodRef.current)];
    }
    play(queue.current.shift()!);
  }, [play]);
  nextRef.current = next;

  // his mood changed (the house loaded, he was fed): start the other show; if he is up at the
  // glass, he walks back to his spot first
  useEffect(() => {
    queue.current = [];
    lastRoutine.current = null;
    if (spotRef.current === 'close') play({ action: 'walk', expression: breathFor(mood).expression, ms: 1900, spot: 'home' });
  }, [mood, play]);

  // he recognises them and says hello, by the clock on their device
  const greet = () => {
    const key = pickGreeting({ now: new Date(), lastSeen: readSeen(userId), hungry: moodRef.current === 'hungry' });
    writeSeen(userId);
    const line = freshLine(key);
    say(name ? t(`house.card.say.${line}`, { name }) : t(`house.card.say.${line}Plain`));
    return greetingMove(key);
  };
  const greetRef = useRef(greet);
  greetRef.current = greet;

  // arriving: hello, then the show starts
  useEffect(() => {
    const hello = greetRef.current();
    const id = window.setTimeout(() => play({ ...hello, ms: 1600, once: true }), 500);
    return () => {
      window.clearTimeout(id);
      window.clearTimeout(timer.current);
      window.clearTimeout(bubbleTimer.current);
    };
    // once per visit to the page: a nickname arriving late should not greet twice
  }, [play]);

  // the app opened again after a while in the background (a phone keeps the page): a new hello
  useEffect(() => {
    let hiddenAt: number | null = null;
    const onVisibility = () => {
      if (document.hidden) {
        hiddenAt = Date.now();
      } else if (hiddenAt !== null) {
        if (Date.now() - hiddenAt >= GREET_AGAIN_AFTER) greetRef.current();
        hiddenAt = null;
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

  const onActionEnd = useCallback(
    (done: MascotAction) => {
      const b = beatRef.current;
      if (b.once && done === b.action) next();
    },
    [next],
  );

  const onTap = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (sadRef.current) {
      say(t('house.card.say.tap.hungry'), 3600);
      // he comes right up and pleads, then goes on with his day
      const plead: Beat = { action: 'plead', expression: 'pleading', ms: 3600, spot: 'close' };
      const back: Beat[] = [{ action: 'walk', expression: 'sad', ms: 1900, spot: 'home' }, breathFor(moodRef.current)];
      // already there (or on his way): no walking on the spot
      if (spotRef.current === 'close' && beatRef.current.action === 'plead') {
        queue.current = back;
        play(plead);
      } else {
        queue.current = [plead, ...back];
        play({ action: 'walk', expression: 'sad', ms: 1900, spot: 'close' });
      }
      return;
    }
    const m = nextMove(TAP_MOVES, beatRef.current);
    const line = TAP_LINES[Math.floor(Math.random() * TAP_LINES.length)];
    say(t(`house.card.say.tap.${line}`), 3200);
    queue.current = [];
    play({ ...m, ms: m.hold ?? 1600, once: !m.hold, spot: 'home' });
  };

  const close = spot.at === 'close';
  const walking = beat.action === 'walk';
  const turn = walking || close ? TO_CAMERA : 0;
  // going back, his steps run backwards
  const speed = walking && !close ? -1 : 1;
  // an even walk, as the eye sees it: things grow faster the nearer they come
  const move = `${spot.ms - TURN_MS}ms ${close ? 'cubic-bezier(0.4, 0.15, 0.8, 0.7)' : 'cubic-bezier(0.2, 0.3, 0.6, 0.85)'} ${TURN_MS}ms`;
  return (
    // a size container: up close he is sized by the card's height (cqh), whatever the card's shape
    <div
      className="pointer-events-none absolute inset-0 z-10 overflow-hidden rounded-card"
      style={{ containerType: 'size' }}
      data-action={beat.action}
      data-spot={spot.at}
    >
      <div
        className="absolute"
        style={{
          // home: standing on the stage's floor; close: right up at the glass, big and sharp (the
          // canvas really grows), his eyes in the middle of the card, the rest of him below its edge
          width: close ? 'min(108cqh, 150cqw)' : SIZE,
          left: HOME_X,
          bottom: close ? '-58cqh' : FLOOR,
          transform: 'translateX(-50%)',
          // only a walk moves him; the card changing shape must not send him sliding
          transition: walking ? `width ${move}, bottom ${move}` : 'none',
        }}
      >
        <button
          type="button"
          onClick={onTap}
          aria-label={t('house.card.pet')}
          className="pointer-events-auto block w-full cursor-pointer border-0 bg-transparent p-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal"
        >
          <Mascot action={beat.action} expression={beat.expression} replay={replay} onActionEnd={onActionEnd} look={look} turn={turn} easeTurn speed={speed} className="w-full" />
        </button>
      </div>
      <div
        aria-hidden="true"
        // beside his head, level with the top of it, the tail toward him
        style={{
          left: `calc(${HOME_X} + ${SIZE} * 0.24)`,
          bottom: `calc(${FEET} + ${SIZE} * 9 / 7 * 0.73 - 60px)`,
          maxWidth: `min(180px, calc(100% - ${HOME_X} - ${SIZE} * 0.24 - 12px))`,
        }}
        className={`absolute w-max rounded-[18px] rounded-bl-[6px] bg-white px-3.5 py-2.5
          text-[14px] font-bold leading-snug text-ink shadow-[0_6px_18px_rgba(0,0,0,0.25)] origin-bottom-left transition-all duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)]
          ${bubble && !close ? 'scale-100 opacity-100' : 'scale-75 opacity-0'}`}
      >
        {bubble ?? ' '}
      </div>
    </div>
  );
}
