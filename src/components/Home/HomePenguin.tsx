// components/Home/HomePenguin.tsx
//
// The penguin on the hub's house card, alive and never still for long. He
// greets the learner by name when they arrive (by the time of day, or "I
// missed you" after a few days away, or "I'm hungry" when the fridge is
// empty), then puts on a show for how he feels (penguinGreeting.ts has the
// moods and their routines):
// - treat (an ice cream today): over the moon, the craziest dances and cheers;
// - happy: a party: a groove, clapping, a crazy dance, jumps for joy;
// - low (the milk about to run out): worried, he frets and comes up to plead;
// - hungry: he sits down and cries, or waddles right up to the glass and
//   pleads with big eyes, then goes back;
// - calm (his house didn't load): smiling, a wave now and then.
// He stands in the middle of the card. A tap on him gets a reaction and a line.
//
// He sits above the card's stretched link, so tapping him does not open the
// house; tapping anywhere else on the card still does.

import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import Mascot, { type MascotAction } from '../Mascot/Mascot';
import { usePenguin } from '../../context/PenguinContext';
import {
  ROUTINES,
  TAP_LINES,
  TAP_MOVES,
  breathFor,
  greetingMove,
  isSad,
  nextMove,
  nextRoutine,
  pickGreeting,
  type Beat,
  type Mood,
  type Routine,
  type Spot,
} from './penguinGreeting';

const seenKey = (userId: string) => `malako.penguin.lastSeen.${userId}`;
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

const reducedMotion = () => typeof window !== 'undefined' && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

/** His size where he stands: at most 118px wide, less on a short card (his box is 9/7 as tall as it is wide). */
const SIZE = 'min(118px, 46cqh)';

export default function HomePenguin({ mood, lifted = false, name, userId }: { mood: Mood; lifted?: boolean; name?: string; userId?: string }) {
  const { t } = useTranslation();
  const { look } = usePenguin();
  const hungry = mood === 'hungry';
  const sad = isSad(mood);
  const [beat, setBeat] = useState<Beat>(() => breathFor(mood));
  const [replay, setReplay] = useState(0);
  const [spot, setSpot] = useState<{ at: Spot; ms: number }>({ at: 'home', ms: 0 });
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
    if (b.spot) setSpot({ at: b.spot, ms: b.ms });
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

  // his mood changed (the house loaded, he was fed): start the other show, back at his spot
  useEffect(() => {
    queue.current = [];
    lastRoutine.current = null;
    setSpot({ at: 'home', ms: 900 });
  }, [mood]);

  // arriving: he recognises them and says hello, then the show starts
  useEffect(() => {
    const key = pickGreeting({ now: new Date(), lastSeen: readSeen(userId), hungry });
    writeSeen(userId);
    say(name ? t(`house.card.say.${key}`, { name }) : t(`house.card.say.${key}Plain`));
    const hello = greetingMove(key);
    const id = window.setTimeout(() => play({ ...hello, ms: 1600, once: true }), 500);
    return () => {
      window.clearTimeout(id);
      window.clearTimeout(timer.current);
      window.clearTimeout(bubbleTimer.current);
    };
    // once per visit to the page: a nickname arriving late should not greet twice
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
      queue.current = [
        { action: 'plead', expression: 'pleading', ms: 3600, spot: 'close' },
        { action: 'walk', expression: 'sad', ms: 1900, spot: 'home' },
        breathFor(moodRef.current),
      ];
      play({ action: 'walk', expression: 'sad', ms: 1200, spot: 'close' });
      return;
    }
    const m = nextMove(TAP_MOVES, beatRef.current);
    const line = TAP_LINES[Math.floor(Math.random() * TAP_LINES.length)];
    say(t(`house.card.say.tap.${line}`), 3200);
    queue.current = [];
    play({ ...m, ms: m.hold ?? 1600, once: !m.hold, spot: 'home' });
  };

  const close = spot.at === 'close';
  const ease = `${spot.ms}ms ease-in-out`;
  // where his feet are: on the floor, or a little higher when the card's button sits under them
  const floor = lifted ? '52px' : '5cqh';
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
          // home: standing on the floor in the middle of the card; close: right up at the glass,
          // big and sharp (the canvas really grows), his eyes in the middle of the card, the rest
          // of him below its edge
          width: close ? '108cqh' : SIZE,
          left: '50%',
          bottom: close ? '-58cqh' : floor,
          transform: 'translateX(-50%)',
          transition: `width ${ease}, left ${ease}, bottom ${ease}`,
        }}
      >
        <button
          type="button"
          onClick={onTap}
          aria-label={t('house.card.pet')}
          className="pointer-events-auto block w-full cursor-pointer border-0 bg-transparent p-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal"
        >
          <Mascot action={beat.action} expression={beat.expression} replay={replay} onActionEnd={onActionEnd} look={look} className="w-full" />
        </button>
      </div>
      <div
        aria-hidden="true"
        // just over his head where he stands (his box is 9/7 as tall as it is wide)
        style={{ bottom: `calc(${floor} + ${SIZE} * 9 / 7 - 6px)` }}
        className={`absolute left-1/2 w-max max-w-[180px] -translate-x-1/2 rounded-[16px] rounded-bl-[5px] border border-line bg-white px-3 py-2
          text-[13px] font-semibold leading-snug text-ink shadow-sm transition-all duration-300
          ${bubble && !close ? 'translate-y-0 opacity-100' : 'translate-y-1 opacity-0'}`}
      >
        {bubble ?? ' '}
      </div>
    </div>
  );
}
