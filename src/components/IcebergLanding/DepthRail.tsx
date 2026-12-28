import { useEffect, useRef, useState } from 'react';

/**
 * Where the reader is on the page: a thin line down the right edge, like a
 * diver's depth line, with a dot per block, as far apart as the blocks are long
 * (never closer than a dot needs, see .dr li). The line fills as the page is read
 * and the block being read has its dot lit. Its name stands in the empty middle
 * of the navbar (when the page has it), where it covers no text; on the widest screens there is room for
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

/**
 * A block counts as being read once its top is this many px from the top of the
 * screen: under where a click on its dot puts it (72), yet so high that a short
 * block (the voice recording, 220px on a computer) still gets its turn.
 */
const READ_LINE = 240;
/** Over these the line is white, down to so many px above their end: the way up ends in light water. */
const DARK: [selector: string, light: number][] = [['.dv-dark', 0], ['.dv-ascent', 170], ['.dv-rise', 170], ['.lay-dive :is(.pb, .sl-quiz, .ib-claim)', 0]];

/** Whether the middle of the screen, where the line hangs, is over dark water. */
function overDark() {
  const mid = window.innerHeight / 2;
  return DARK.some(([sel, light]) => [...document.querySelectorAll(sel)].some((el) => {
    const r = el.getBoundingClientRect();
    return r.top <= mid && r.bottom - light > mid;
  }));
}

/** `bar`: the page has the navbar, so the block's name stands in it and a jump stops under it. */
export default function DepthRail({ stops, label, bar = true }: { stops: RailStop[]; label: string; bar?: boolean }) {
  const [active, setActive] = useState(-1);
  const [dark, setDark] = useState(false);
  const fill = useRef<HTMLSpanElement>(null);
  const dots = useRef<HTMLOListElement>(null);
  const list = stops.map((s) => s.at).join('|');

  useEffect(() => {
    const ats = list.split('|');
    let frame = 0;
    const measure = () => {
      frame = 0;
      const tops = ats.map((a) => document.querySelector(a)?.getBoundingClientRect().top ?? Infinity);
      const line = READ_LINE;
      const last = ats.length - 1;
      let i = -1;
      tops.forEach((top, k) => { if (top <= line) i = k; });
      // the last block may be too short to climb to the reading line: at the page's end it is the one being read
      const page = document.documentElement;
      if (window.scrollY > 0 && window.scrollY + window.innerHeight >= page.scrollHeight - 4) i = last;
      setActive(i);
      setDark(overDark());
      // between two dots the fill goes as far as the block has been read
      const items = [...(dots.current?.children ?? [])] as HTMLElement[];
      items.slice(0, last).forEach((li, k) => {
        const long = tops[k + 1] - tops[k];
        const grow = String(Number.isFinite(long) ? Math.max(0, Math.round(long)) : 0);
        if (li.style.flexGrow !== grow) li.style.flexGrow = grow;
      });
      const at = items.map((li) => li.offsetTop);
      const within = i < 0 || i >= last ? 0 : (line - tops[i]) / Math.max(1, tops[i + 1] - tops[i]);
      const read = i < 0 ? 0 : at[i] + within * ((at[i + 1] ?? at[i]) - at[i]);
      if (fill.current) fill.current.style.transform = `scaleY(${read / Math.max(1, at[last])})`;
    };
    const onScroll = () => { frame ||= requestAnimationFrame(measure); };
    measure();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    // the page also grows by itself: pictures load, the comic unfolds
    const grown = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(onScroll);
    grown?.observe(document.body);
    return () => {
      grown?.disconnect();
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  }, [list]);

  const go = (at: string) => {
    const el = document.querySelector(at);
    if (!el) return;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - (bar ? 72 : 24), behavior: still ? 'auto' : 'smooth' });
  };

  const on = active >= 0;
  return (
    <>
    {bar && <p className={`dr-now${on ? ' on' : ''}`} aria-hidden="true">{stops[Math.max(active, 0)].label}</p>}
    <nav className={`dr${on ? ' on' : ''}${dark ? ' is-dark' : ''}`} aria-label={label} aria-hidden={!on}>
      <span className="dr-line" aria-hidden="true"><span ref={fill} /></span>
      <ol ref={dots}>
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
