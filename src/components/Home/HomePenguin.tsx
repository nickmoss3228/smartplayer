// components/Home/HomePenguin.tsx
//
// The penguin on the hub's house card, alive: he greets the learner by name
// when they arrive (by the time of day, or "I missed you" after a few days
// away, or "I'm hungry" when the fridge is empty), then keeps busy while they
// look at the page: a dance, a wave, a jump, a curious look. A tap on him
// gets a reaction and a line. Choices live in penguinGreeting.ts.
//
// He sits above the card's stretched link, so tapping him does not open the
// house; tapping anywhere else on the card still does.

import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import Mascot, { type MascotAction } from '../Mascot/Mascot';
import { usePenguin } from '../../context/PenguinContext';
import {
  HUNGRY_MOVES,
  IDLE_MOVES,
  TAP_LINES,
  TAP_MOVES,
  greetingMove,
  idleDelay,
  nextMove,
  pickGreeting,
  type Move,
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

export default function HomePenguin({ hungry, name, userId }: { hungry: boolean; name?: string; userId?: string }) {
  const { t } = useTranslation();
  const { look } = usePenguin();
  const rest: Move = hungry ? { action: 'sad', expression: 'sad' } : { action: 'idle', expression: 'smiling' };
  const [move, setMove] = useState<Move>(rest);
  const [replay, setReplay] = useState(0);
  const [bubble, setBubble] = useState<string | null>(null);

  const moveRef = useRef<Move>(rest);
  const lastRef = useRef<Move | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const bubbleTimer = useRef<number | undefined>(undefined);
  const hungryRef = useRef(hungry);
  hungryRef.current = hungry;

  const say = useCallback((text: string, ms = BUBBLE_MS) => {
    setBubble(text);
    window.clearTimeout(bubbleTimer.current);
    bubbleTimer.current = window.setTimeout(() => setBubble(null), ms);
  }, []);

  // play a move, then rest, then after a pause the next one
  const play = useCallback((m: Move) => {
    window.clearTimeout(timer.current);
    moveRef.current = m;
    lastRef.current = m;
    setMove(m);
    setReplay((r) => r + 1);
    timer.current = window.setTimeout(() => settle(), m.hold ?? ONE_SHOT_FALLBACK_MS);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const settle = useCallback(() => {
    window.clearTimeout(timer.current);
    const r: Move = hungryRef.current ? { action: 'sad', expression: 'sad' } : { action: 'idle', expression: 'smiling' };
    moveRef.current = r;
    setMove(r);
    if (reducedMotion()) return;
    timer.current = window.setTimeout(
      () => play(nextMove(hungryRef.current ? HUNGRY_MOVES : IDLE_MOVES, lastRef.current)),
      idleDelay(),
    );
  }, [play]);

  // arriving: he recognises them and says hello
  useEffect(() => {
    const key = pickGreeting({ now: new Date(), lastSeen: readSeen(userId), hungry });
    writeSeen(userId);
    say(name ? t(`house.card.say.${key}`, { name }) : t(`house.card.say.${key}Plain`));
    const id = window.setTimeout(() => play(greetingMove(key)), 500);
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
      const m = moveRef.current;
      if (done === m.action && !m.hold) settle();
    },
    [settle],
  );

  const onTap = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const m = nextMove(TAP_MOVES, lastRef.current);
    const line = TAP_LINES[Math.floor(Math.random() * TAP_LINES.length)];
    say(hungryRef.current ? t('house.card.say.tap.hungry') : t(`house.card.say.tap.${line}`), 3200);
    play(hungryRef.current ? { action: 'wave', expression: 'sad' } : m);
  };

  return (
    <div className="absolute bottom-0 right-[64px] z-10 w-[108px] sm:right-[86px] sm:w-[124px]" data-action={move.action}>
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute bottom-[calc(100%-6px)] right-[-36px] w-max max-w-[176px] rounded-[16px] rounded-br-[5px] border border-line bg-white px-3 py-2
          text-[13px] font-semibold leading-snug text-ink shadow-sm transition-all duration-300
          ${bubble ? 'translate-y-0 opacity-100' : 'translate-y-1 opacity-0'}`}
      >
        {bubble ?? ' '}
      </div>
      <button
        type="button"
        onClick={onTap}
        aria-label={t('house.card.pet')}
        className="block w-full cursor-pointer border-0 bg-transparent p-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal"
      >
        <Mascot
          action={move.action}
          expression={move.expression}
          replay={replay}
          onActionEnd={onActionEnd}
          look={look}
          className="w-full"
        />
      </button>
    </div>
  );
}
