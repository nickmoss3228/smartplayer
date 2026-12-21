// components/Player/RunningTitle.tsx
//
// The part's name in the player header on a phone. When it fits, it is plain
// text. When it does not, it runs from right to left like a ticker: it waits
// a moment on the start of the name, then slides left at an even, readable
// speed, with a second copy following the first so the loop has no seam.
// The edges fade so the text slips in and out instead of being cut.
//
// From `md` up the header has room and the name is simply truncated; with
// reduced motion asked for it never moves either. Screen readers get the
// name once: the following copy is aria-hidden.

import { useEffect, useLayoutEffect, useRef, useState } from 'react';

/** How fast the name runs, in px per second: slow enough to read. */
const SPEED = 36;
/** How long it rests on the start of the name before each pass. */
const HOLD_MS = 1600;
/** The space between the end of the name and the start of its next copy. */
const GAP_PX = 48;

const PHONE = '(max-width: 767.98px)';
const REDUCED = '(prefers-reduced-motion: reduce)';

const matches = (query: string) => typeof window !== 'undefined' && Boolean(window.matchMedia?.(query).matches);

/** Whether a media query matches, kept up to date. */
function useMedia(query: string) {
  const [on, setOn] = useState(() => matches(query));
  useEffect(() => {
    const mq = window.matchMedia?.(query);
    if (!mq) return;
    const update = () => setOn(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, [query]);
  return on;
}

export default function RunningTitle({ text }: { text: string }) {
  const phone = useMedia(PHONE);
  const reduced = useMedia(REDUCED);
  const viewport = useRef<HTMLSpanElement>(null);
  const first = useRef<HTMLSpanElement>(null);
  const track = useRef<HTMLSpanElement>(null);
  // how far one pass travels (the name's width plus the gap), or 0 when it fits
  const [distance, setDistance] = useState(0);
  const allowed = phone && !reduced;

  // Measure: does the name fit? Again whenever the box or the name changes
  // size (rotation, the web font arriving, another part's name).
  useLayoutEffect(() => {
    const box = viewport.current;
    const name = first.current;
    if (!box || !name || !allowed) {
      setDistance(0);
      return;
    }
    const measure = () => {
      // the name's own width (an inline-block, so it is measured whole)
      const width = name.offsetWidth;
      setDistance(width - box.clientWidth > 1 ? width + GAP_PX : 0);
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(box);
    ro.observe(name);
    return () => ro.disconnect();
  }, [text, allowed]);

  // Run: rest on the start, then slide one full name to the left; the copy
  // behind it then sits exactly where the name began, so the loop is seamless.
  useEffect(() => {
    const el = track.current;
    if (!el || !distance || typeof el.animate !== 'function') return;
    const travel = (distance / SPEED) * 1000;
    const total = HOLD_MS + travel;
    const anim = el.animate(
      [
        { transform: 'translateX(0)', offset: 0 },
        { transform: 'translateX(0)', offset: HOLD_MS / total },
        { transform: `translateX(-${distance}px)`, offset: 1 },
      ],
      { duration: total, iterations: Infinity, easing: 'linear' },
    );
    return () => anim.cancel();
  }, [distance]);

  const running = distance > 0;
  // desktop, or no motion: the name as it always was, cut with an ellipsis
  if (!allowed) return <span className="block truncate">{text}</span>;
  return (
    <span
      ref={viewport}
      className={`block overflow-hidden whitespace-nowrap ${
        running ? 'text-left [mask-image:linear-gradient(to_right,transparent,#000_14px,#000_calc(100%-14px),transparent)]' : ''
      }`}
    >
      <span ref={track} className={`inline-block ${running ? 'will-change-transform' : ''}`}>
        <span ref={first} className="inline-block">
          {text}
        </span>
        {running && (
          <span aria-hidden="true" className="inline-block" style={{ paddingLeft: GAP_PX }}>
            {text}
          </span>
        )}
      </span>
    </span>
  );
}
