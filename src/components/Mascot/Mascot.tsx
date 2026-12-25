import { Component, Suspense, lazy, useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import stillUrl from './penguin-still.webp';
import { roomInset } from './mascotFrame';
import type { MascotAction, MascotExpression, MascotProp } from './mascotClips';
import type { PenguinLook } from '../../config/wardrobeCatalog';

export type { MascotAction, MascotExpression, MascotProp } from './mascotClips';

// three.js and the model load only where a mascot is shown
const MascotScene = lazy(() => import('./MascotScene'));

export interface MascotProps {
  expression?: MascotExpression;
  action?: MascotAction;
  /** Bump it to replay the current action, e.g. another cheer. */
  replay?: number;
  /** A one-shot action ("cheer", "curious") has finished. */
  onActionEnd?: (action: MascotAction) => void;
  /** How fast the body clip plays (1 = as made, 0.4 a slow-motion walk). */
  speed?: number;
  /** Props to show: headphones, a phone. */
  wear?: readonly MascotProp[];
  /** Eyes shut over the face, eased (listening hard in headphones). */
  closedEyes?: boolean;
  /** How full the held glass is (wear 'glass'), 0-1: the milk drains smoothly. */
  glassFill?: number;
  /** What the learner dressed him in: colour, hat, shoes, outfit (config/wardrobeCatalog.ts). */
  look?: PenguinLook;
  /** Another build of the penguin (the mascot preview's experiments), and how far he is turned (radians). */
  model?: string;
  turn?: number;
  /** He turns to a new `turn` with his whole body over a moment, instead of at once. */
  easeTurn?: boolean;
  /** Spoken name for screen readers; without it the mascot is decorative. */
  label?: string;
  className?: string;
}

function canUseWebGL(): boolean {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return false;
  }
}

function usePrefersReducedMotion(): boolean {
  const query = '(prefers-reduced-motion: reduce)';
  const [reduced, setReduced] = useState(() => typeof window !== 'undefined' && window.matchMedia?.(query).matches);
  useEffect(() => {
    const mq = window.matchMedia?.(query);
    if (!mq) return;
    const on = () => setReduced(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return reduced;
}

/** Draw only while on screen: a hidden canvas should not burn the battery. */
function useOnScreen<T extends Element>() {
  const ref = useRef<T>(null);
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), { rootMargin: '100px' });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return [ref, visible] as const;
}

/** If the 3D scene fails (a lost context, a bad load), keep showing the still. */
class SceneBoundary extends Component<{ children: ReactNode; onError: () => void }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    this.props.onError();
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

/**
 * The malako penguin, live in 3D. Shows a still picture of it until the model
 * is ready (and for good, where WebGL is missing or fails), then fades to 3D.
 * Size it with className; it keeps a 7:9 box unless told otherwise.
 */
export default function Mascot({
  expression = 'neutral',
  action = 'idle',
  replay = 0,
  onActionEnd,
  speed = 1,
  wear,
  closedEyes,
  glassFill,
  look,
  model,
  turn,
  easeTurn,
  label,
  className = '',
}: MascotProps) {
  const [webgl] = useState(canUseWebGL);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const reduced = usePrefersReducedMotion();
  const [ref, onScreen] = useOnScreen<HTMLDivElement>();
  const onReady = useCallback(() => setReady(true), []);
  const onError = useCallback(() => setFailed(true), []);
  const live = webgl && !failed;

  return (
    <div
      ref={ref}
      className={`relative aspect-[7/9] select-none ${className}`}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      <img
        src={stillUrl}
        alt=""
        draggable={false}
        className={`absolute inset-0 h-full w-full object-contain transition-opacity duration-300 ${
          live && ready ? 'opacity-0' : 'opacity-100'
        }`}
      />
      {live && (
        // larger than the box, so no jump or wave is cut off (mascotFrame.ts); a tap still counts on the box only
        <div className="pointer-events-none absolute" style={roomInset}>
          <SceneBoundary onError={onError}>
            <Suspense fallback={null}>
              <MascotScene
                expression={expression}
                action={action}
                replay={replay}
                still={reduced}
                active={onScreen}
                onReady={onReady}
                onActionEnd={onActionEnd}
                speed={speed}
                wear={wear}
                closedEyes={closedEyes}
                glassFill={glassFill}
                look={look}
                model={model}
                turn={turn}
                easeTurn={easeTurn}
              />
            </Suspense>
          </SceneBoundary>
        </div>
      )}
    </div>
  );
}
