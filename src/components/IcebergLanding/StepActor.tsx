import { useCallback, useEffect, useRef, useState } from 'react';
import Mascot, { type MascotAction, type MascotExpression, type MascotProp } from '../Mascot/Mascot';

/**
 * The penguin in the "what to do about it" block. He leads it: he reaches for the
 * glass of milk at the top, listens in headphones beside the words on the first
 * card, listens on his phone beside each part of the second, and jumps again and
 * again on the last.
 *
 * Each one is mounted only while near the screen and dropped once scrolled well
 * away, so the page never holds more than a few live 3D penguins (browsers cap
 * the number of WebGL canvases). The still picture shows until the model is live.
 */

/** True while the element is within `margin` of the viewport. */
export function useNear<T extends Element>(margin = '300px 0px') {
  const ref = useRef<T>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (typeof IntersectionObserver === 'undefined') {
      setNear(true);
      return;
    }
    const io = new IntersectionObserver(([e]) => setNear(e.isIntersecting), { rootMargin: margin });
    io.observe(el);
    return () => io.disconnect();
  }, [margin]);
  return [ref, near] as const;
}

export interface ActorProps {
  action: MascotAction;
  expression?: MascotExpression;
  speed?: number;
  wear?: readonly MascotProp[];
  replay?: number;
  onActionEnd?: (action: MascotAction) => void;
  /** Eyes shut (listening hard in headphones). */
  closedEyes?: boolean;
  /** How full the held glass is (wear 'glass'), 0-1. */
  glassFill?: number;
  className?: string;
}

/** One penguin, live only near the screen. */
export function Actor({ action, expression = 'neutral', speed, wear, replay, onActionEnd, closedEyes, glassFill, className = '' }: ActorProps) {
  const [ref, near] = useNear<HTMLDivElement>();
  return (
    <div ref={ref} className={`dv-actor ${className}`} aria-hidden="true">
      {near && (
        <Mascot action={action} expression={expression} speed={speed} wear={wear} replay={replay} onActionEnd={onActionEnd} closedEyes={closedEyes} glassFill={glassFill} className="w-full" />
      )}
    </div>
  );
}

const HEADPHONES = ['headphones'] as const;
/** The breath between two jumps, ms. */
const AGAIN_PAUSE = 700;

/** Making it stick, again and again: he jumps, lands, and jumps again after a short breath. */
export function AgainActor({ className }: { className?: string }) {
  const [replay, setReplay] = useState(0);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const onActionEnd = useCallback(() => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setReplay((n) => n + 1), AGAIN_PAUSE);
  }, []);
  return <Actor action="jump" expression="excited" replay={replay} onActionEnd={onActionEnd} className={className} />;
}

/** The audio vocabulary: headphones on, a flipper on the cup, eyes shut, nodding to what he hears. */
export function ListenActor({ className }: { className?: string }) {
  return <Actor action="listen" expression="happy" wear={HEADPHONES} closedEyes className={className} />;
}
