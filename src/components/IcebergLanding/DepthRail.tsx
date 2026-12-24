import { useEffect, useRef, useState } from 'react';

/**
 * Where the reader is on the page: a thin line down the right edge, like a
 * diver's depth line, with a dot per block. The line fills as the page is read
 * and the block being read has its dot lit. Its name stands in the empty middle
 * of the navbar, where it covers no text; on the widest screens there is room for
 * it beside the dot. With a mouse the dots are buttons, named on hover; on a phone
 * the page's margin has no room for a tap target, so the line only shows the place.
 *
 * It replaced the layer tabs (LayerBar) that hung under the navbar.
 */
export interface RailStop {
  /** The block's element, by selector: it is found once the page has mounted. */
  at: string;
  label: string;
}

/** A block counts as being read once its top passes this far down the screen. */
const READ_LINE = 0.45;
/** Over these the line is white, down to so many px above their end: the way up ends in light water. */
const DARK: [selector: string, light: number][] = [['.dv-dark', 0], ['.dv-ascent', 170]];

/** Whether the middle of the screen, where the line hangs, is over dark water. */
function overDark() {
  const mid = window.innerHeight / 2;
  return DARK.some(([sel, light]) => [...document.querySelectorAll(sel)].some((el) => {
    const r = el.getBoundingClientRect();
    return r.top <= mid && r.bottom - light > mid;
  }));
}

export default function DepthRail({ stops, label }: { stops: RailStop[]; label: string }) {
  const [active, setActive] = useState(-1);
  const [dark, setDark] = useState(false);
  const fill = useRef<HTMLSpanElement>(null);
  const list = stops.map((s) => s.at).join('|');

  useEffect(() => {
    const ats = list.split('|');
    let frame = 0;
    const measure = () => {
      frame = 0;
      const tops = ats.map((a) => document.querySelector(a)?.getBoundingClientRect().top ?? Infinity);
      const line = window.innerHeight * READ_LINE;
      let i = -1;
      tops.forEach((top, k) => { if (top <= line) i = k; });
      setActive(i);
      setDark(overDark());
      // between two dots the fill goes as far as the block has been read
      const last = ats.length - 1;
      const end = i < 0 ? 0 : i >= last ? tops[i] : tops[i + 1];
      const within = i < 0 || i >= last ? 0 : (line - tops[i]) / Math.max(1, end - tops[i]);
      if (fill.current) fill.current.style.transform = `scaleY(${Math.max(0, (i + within) / last)})`;
    };
    const onScroll = () => { frame ||= requestAnimationFrame(measure); };
    measure();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  }, [list]);

  const go = (at: string) => {
    const el = document.querySelector(at);
    if (!el) return;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - 72, behavior: still ? 'auto' : 'smooth' });
  };

  const on = active >= 0;
  return (
    <>
    <p className={`dr-now${on ? ' on' : ''}`} aria-hidden="true">{stops[Math.max(active, 0)].label}</p>
    <nav className={`dr${on ? ' on' : ''}${dark ? ' is-dark' : ''}`} aria-label={label} aria-hidden={!on}>
      <span className="dr-line" aria-hidden="true"><span ref={fill} /></span>
      <ol>
        {stops.map((s, i) => (
          <li key={s.at}>
            <button
              type="button"
              className={`dr-stop${i === active ? ' on' : ''}${i < active ? ' past' : ''}`}
              onClick={() => go(s.at)}
              aria-current={i === active ? 'step' : undefined}
              tabIndex={on ? 0 : -1}
            >
              <span className="dr-name">{s.label}</span>
              <span className="dr-dot" aria-hidden="true" />
            </button>
          </li>
        ))}
      </ol>
    </nav>
    </>
  );
}
