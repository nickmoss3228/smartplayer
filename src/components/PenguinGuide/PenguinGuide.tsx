// components/PenguinGuide/PenguinGuide.tsx
//
// The penguin shows the learner round a page. Each step lights up one part of
// the page (an element marked data-guide="<name>") and dims the rest; the
// penguin stands in a speech card beside it and says what it is for. A step
// with no target is the penguin alone: hello at the start, or a last word.
//
// He moves with the words (guideModel.beatFor): waves hello, points up at the
// card lit above him, explains with his flipper when he can't point, and
// presents the last one with a ta-da; he talks while a step's words come in,
// then smiles. The spotlight slides from card to card.
//
// Any page can use it: give the parts data-guide names and pass the steps.
// The page decides when to show it (usually once: useGuide.ts).

import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { IoClose } from 'react-icons/io5';
import Mascot from '../Mascot/Mascot';
import { usePenguin } from '../../context/PenguinContext';
import { useBackLayer } from '../../hooks/useBackNav';
import { beatFor, placeCard, scrollFor, EDGE, SPOT_PAD, type Box } from './guideModel';

export interface GuideStep {
  /** The data-guide name of the part this step lights up; none for the penguin alone. */
  target?: string;
  title: string;
  body: string;
}

/** How long he talks before he smiles, per step. */
const TALK_MS = 2200;
const CARD_MAX = 420;
/** The strip at the top the Skip button sits in. */
const SKIP_STRIP = 64;

const reducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

const findTarget = (name?: string) =>
  name ? document.querySelector<HTMLElement>(`[data-guide="${CSS.escape(name)}"]`) : null;

const boxOf = (el: HTMLElement): Box => {
  const r = el.getBoundingClientRect();
  return { top: r.top, left: r.left, width: r.width, height: r.height };
};

/** How much of the bottom of the screen the floating tab bar covers. */
const tabBarInset = () => {
  const bar = document.querySelector<HTMLElement>('.tabbar-float');
  if (!bar || getComputedStyle(bar).display === 'none') return 0;
  const r = bar.getBoundingClientRect();
  return r.height > 0 ? Math.max(0, window.innerHeight - r.top) : 0;
};

export default function PenguinGuide({
  steps,
  onClose,
  startLabel,
  laterLabel,
}: {
  steps: GuideStep[];
  onClose: () => void;
  /** The first step's buttons, when it is the penguin's hello: «Покажи» and «Я сам разберусь». */
  startLabel?: string;
  laterLabel?: string;
}) {
  const { t } = useTranslation();
  const { look } = usePenguin();
  const titleId = useId();
  const [index, setIndex] = useState(0);
  const [spot, setSpot] = useState<Box | null>(null);
  const [cardHeight, setCardHeight] = useState(240);
  const [talking, setTalking] = useState(true);
  const [view, setView] = useState(() => ({ width: window.innerWidth, height: window.innerHeight, inset: tabBarInset() }));
  const cardRef = useRef<HTMLDivElement>(null);
  const cardHeightRef = useRef(cardHeight);
  cardHeightRef.current = cardHeight;
  const nextRef = useRef<HTMLButtonElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  useBackLayer(true, onClose);

  const step = steps[index];
  const first = index === 0;
  const last = index === steps.length - 1;
  const hello = first && !step.target && !!startLabel;

  // Bring the step's part into view, then follow it while it settles (a smooth
  // scroll, a card still fading in) and whenever the page moves under it.
  useEffect(() => {
    const el = findTarget(step.target);
    if (!el) {
      setSpot(null);
      return;
    }
    // The page moves only when the step doesn't fit on screen as it is, and
    // only as far as it must (guideModel.scrollFor): on a wide screen the
    // tour mostly lights up the cards where they stand.
    const by = scrollFor(
      boxOf(el),
      { width: window.innerWidth, height: window.innerHeight, topInset: SKIP_STRIP, bottomInset: tabBarInset() },
      { height: cardHeightRef.current },
    );
    if (by !== 0) window.scrollBy({ top: by, behavior: reducedMotion() ? 'auto' : 'smooth' });
    let frame = 0;
    let until = performance.now() + 900;
    const track = () => {
      setSpot(boxOf(el));
      if (performance.now() < until) frame = requestAnimationFrame(track);
    };
    track();
    const follow = () => {
      setView({ width: window.innerWidth, height: window.innerHeight, inset: tabBarInset() });
      until = performance.now() + 200;
      cancelAnimationFrame(frame);
      track();
    };
    window.addEventListener('resize', follow);
    window.addEventListener('scroll', follow, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', follow);
      window.removeEventListener('scroll', follow);
    };
  }, [step.target]);

  // He talks for a moment on every step, then smiles.
  useEffect(() => {
    setTalking(true);
    const id = window.setTimeout(() => setTalking(false), TALK_MS);
    return () => window.clearTimeout(id);
  }, [index]);

  useLayoutEffect(() => {
    if (cardRef.current) setCardHeight(cardRef.current.offsetHeight);
  }, [index, view.width]);

  useEffect(() => {
    nextRef.current?.focus({ preventScroll: true });
  }, [index]);

  // Escape skips; the page under the guide gets its focus back after.
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseRef.current();
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      opener?.focus?.({ preventScroll: true });
    };
  }, []);

  const cardWidth = Math.min(CARD_MAX, view.width - EDGE * 2);
  const place = placeCard(
    spot,
    { width: view.width, height: view.height, topInset: SKIP_STRIP, bottomInset: view.inset },
    { width: cardWidth, height: cardHeight },
  );
  const beat = beatFor({ hasTarget: !!spot, side: place.side, first, last }, talking);
  const cardLeft = place.left;
  // The speech card's tail points at the middle of the lit card.
  const tail = !spot
    ? null
    : place.side === 'below' || place.side === 'above'
      ? { left: Math.min(Math.max(20, spot.left + spot.width / 2 - cardLeft - 8), cardWidth - 36) }
      : { top: Math.min(Math.max(20, spot.top + spot.height / 2 - place.top - 8), cardHeight - 36) };
  const smooth = !reducedMotion();

  const next = () => (last ? onClose() : setIndex((i) => i + 1));

  return createPortal(
    <div className="fixed inset-0 z-[60]" data-penguin-guide="">
      {/* Holds the page still: taps behind the guide do nothing. */}
      <div className="absolute inset-0" onClick={(e) => e.stopPropagation()} />

      {spot ? (
        <div
          aria-hidden="true"
          className={`pointer-events-none fixed rounded-[20px] ${smooth ? 'transition-[top,left,width,height] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]' : ''}`}
          style={{
            top: spot.top - SPOT_PAD,
            left: spot.left - SPOT_PAD,
            width: spot.width + SPOT_PAD * 2,
            height: spot.height + SPOT_PAD * 2,
            boxShadow: '0 0 0 2px #fff, 0 0 0 9999px rgba(10,12,14,0.66)',
          }}
        />
      ) : (
        <div aria-hidden="true" className="dialog-backdrop-in absolute inset-0 bg-[rgba(10,12,14,0.66)]" />
      )}

      <button
        type="button"
        onClick={onClose}
        className="absolute right-3 top-3 z-10 flex min-h-11 items-center gap-1 rounded-full bg-white/15 px-4 text-[13px] font-bold text-white
          backdrop-blur hover:bg-white/25 focus-visible:outline-2 focus-visible:outline-white"
        style={{ top: 'max(12px, env(safe-area-inset-top))' }}
      >
        {t('guide.skip')}
        <IoClose size={16} aria-hidden="true" />
      </button>

      <div
        ref={cardRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={`fixed ${smooth ? 'transition-[top,left] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]' : ''}`}
        style={{ top: place.top, left: cardLeft, width: cardWidth }}
      >
        <div key={index} className="guide-pop relative rounded-[20px] bg-white p-4 pb-3 text-ink shadow-[0_12px_32px_rgba(0,0,0,0.3)]">
          {tail && place.side !== 'bottom' && (
            <span
              aria-hidden="true"
              className={`absolute h-4 w-4 rotate-45 rounded-[3px] bg-white ${
                { below: '-top-2', above: '-bottom-2', right: '-left-2', left: '-right-2' }[place.side]
              }`}
              style={tail}
            />
          )}
          <div className="flex items-start gap-3">
            <div className={`-mb-1 -mt-10 flex-none ${hello ? 'w-[104px]' : 'w-[84px]'}`}>
              <Mascot action={beat.action} expression={beat.expression} replay={index} look={look} className="w-full" />
            </div>
            <div className="min-w-0 flex-1 pt-0.5">
              {steps.length > 1 && !hello && (
                <p className="m-0 font-mono text-[12px] uppercase tracking-[0.08em] text-dim">
                  {t('guide.step', { n: index + 1, total: steps.length })}
                </p>
              )}
              <h2 id={titleId} aria-live="polite" className="m-0 mt-1 text-[18px] font-extrabold leading-tight tracking-[-0.02em]">
                {step.title}
              </h2>
              <p className="m-0 mt-1.5 text-[14px] leading-snug text-[#3d4a57]">{step.body}</p>
            </div>
          </div>

          {hello ? (
            <div className="mt-4 flex flex-col gap-1.5">
              <button
                ref={nextRef}
                type="button"
                onClick={next}
                className="min-h-12 rounded-full bg-ink text-[15px] font-extrabold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal"
              >
                {startLabel}
              </button>
              <button type="button" onClick={onClose} className="min-h-11 text-[14px] font-semibold text-dim hover:text-ink">
                {laterLabel}
              </button>
            </div>
          ) : (
            <div className="mt-3 flex items-center justify-between gap-2">
              <span className="flex gap-1.5" aria-hidden="true">
                {steps.map((_, i) => (
                  <span
                    key={i}
                    className={`h-1.5 rounded-full transition-all duration-300 ${i === index ? 'w-4 bg-ink' : 'w-1.5 bg-line-strong'}`}
                  />
                ))}
              </span>
              <span className="flex gap-1">
                {!first && (
                  <button
                    type="button"
                    onClick={() => setIndex((i) => i - 1)}
                    className="min-h-11 rounded-full px-3.5 text-[14px] font-bold text-dim hover:text-ink"
                  >
                    {t('guide.back')}
                  </button>
                )}
                <button
                  ref={nextRef}
                  type="button"
                  onClick={next}
                  className="min-h-11 rounded-full bg-ink px-5 text-[14px] font-extrabold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal"
                >
                  {last ? t('guide.done') : t('guide.next')}
                </button>
              </span>
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
