import { CheckIcon } from '@heroicons/react/24/outline';
import { SPEED_SEQUENCES } from '../Player/hooks/constants';
import './partDemos.css';

// Three tiny visual demos for the parts of the "Проблема #2" card. No audio, no state:
// SplitDemo and SlowDemo loop on CSS while `play` is true, ThriceDemo is driven by `step`.

const bars = (n: number) => Array.from({ length: n }, (_, i) => 0.3 + 0.7 * Math.abs(Math.sin(i * 1.7) * Math.cos(i * 0.6)));
const BARS_24 = bars(24);
const BARS_16 = bars(16);

function Wave({ heights, className, headClass, headStyle, headKey, style }: { style?: React.CSSProperties; heights: number[]; className?: string; headClass?: string; headStyle?: React.CSSProperties; headKey?: number }) {
  return (
    <div className={`dv-part-wave ${className ?? ''}`} style={style} aria-hidden="true">
      {heights.map((h, i) => <span key={i} className="dv-part-bar" style={{ height: `${Math.round(h * 100)}%` }} />)}
      <span key={headKey} className={`dv-part-head ${headClass ?? ''}`} style={headStyle} />
    </div>
  );
}

export function SplitDemo({ play }: { play: boolean }) {
  return (
    <div className="dv-part-demo">
      <p className={`dv-part-split${play ? ' is-play' : ''}`} lang="en">
        <span className="dv-part-sent">Hi, Tom!</span>{' '}
        <span className="dv-part-sent dv-part-sent-mid">
          <span className="dv-part-frag">What do you</span>
          <span className="dv-part-cut" aria-hidden="true" />
          <span className="dv-part-frag">want to do?</span>
        </span>{' '}
        <span className="dv-part-sent">Let&rsquo;s go to the park.</span>
      </p>
    </div>
  );
}

// The three stages of SlowDemo, 1x then 0.8x then 0.65x. The wave is as wide as 1/speed, and the slowest fills the box.
const SLOW_SPEEDS = [...SPEED_SEQUENCES[3]].reverse();
const SLOW_WIDTHS = SLOW_SPEEDS.map((v) => (Math.min(...SLOW_SPEEDS) / v) * 100);
const SLOW_SWEEP_MS = 1500; // a sweep over the wave at 1x; slower speeds take proportionally longer
const SLOW_STRETCH_MS = 500;

// Keyframes for one loop. Percentages follow the timeline: hold, then per stage a sweep (and a stretch before stages 2 and 3), hold, shrink back.
const SLOW_CSS = (() => {
  const HOLD_START = 300, HOLD_END = 500, SHRINK = 300;
  const stages: { stretchAt: number; from: number; to: number }[] = [];
  let t = HOLD_START;
  SLOW_SPEEDS.forEach((v, i) => {
    const stretchAt = t;
    if (i > 0) t += SLOW_STRETCH_MS;
    const dur = SLOW_SWEEP_MS / v;
    stages.push({ stretchAt, from: t, to: t + dur });
    t += dur;
  });
  const shrinkAt = t + HOLD_END;
  const total = shrinkAt + SHRINK;
  const p = (ms: number) => `${((ms / total) * 100).toFixed(3)}%`;
  const w = SLOW_WIDTHS.map((_, i) => `var(--w${i})`);
  let width = `0% { width: ${w[0]}; } ${p(stages[0].to + 1)} { width: ${w[0]}; }`;
  stages.forEach((st, i) => {
    if (i > 0) width += ` ${p(st.stretchAt)} { width: ${w[i - 1]}; } ${p(st.from)} { width: ${w[i]}; }`;
  });
  width += ` ${p(shrinkAt)} { width: ${w[w.length - 1]}; } 100% { width: ${w[0]}; }`;
  let head = '0% { left: 0; opacity: 0; }';
  stages.forEach((st, i) => {
    head += ` ${p(st.from - 1)} { left: 0; opacity: 0; } ${p(st.from)} { left: 0; opacity: 1; } ${p(st.to)} { left: 100%; opacity: 1; } ${p(st.to + 1)} { left: 100%; opacity: 0; }`;
    if (i === stages.length - 1) head += ' 100% { left: 100%; opacity: 0; }';
  });
  const labels = stages.map((st, i) => {
    const start = i === 0 ? 0 : st.stretchAt;
    const end = i === stages.length - 1 ? shrinkAt : stages[i + 1].stretchAt;
    let k = i === 0 ? '0% { opacity: 1; }' : `0% { opacity: 0; } ${p(start - 1)} { opacity: 0; } ${p(start)} { opacity: 1; }`;
    k += ` ${p(end - 1)} { opacity: 1; } ${p(end)} { opacity: 0; }`;
    if (i === 0) k += ` ${p(shrinkAt + SHRINK - 1)} { opacity: 0; } 100% { opacity: 1; }`;
    return `@keyframes dv-part-slow-l${i} { ${k} }`;
  });
  const anim = (name: string) => `${name} ${total}ms linear infinite`;
  return `@keyframes dv-part-slow-w { ${width} } @keyframes dv-part-slow-h { ${head} } ${labels.join(' ')}
.dv-part-slow.is-play .dv-part-slow-wave { animation: ${anim('dv-part-slow-w')}; }
.dv-part-slow.is-play .dv-part-head { animation: ${anim('dv-part-slow-h')}; }
${SLOW_SPEEDS.map((_, i) => `.dv-part-slow.is-play .dv-part-spd-${i} { animation: ${anim(`dv-part-slow-l${i}`)}; }`).join('\n')}`;
})();

const speedLabel = (v: number) => `${v}×`;

export function SlowDemo({ play }: { play: boolean }) {
  const vars = Object.fromEntries(SLOW_WIDTHS.map((v, i) => [`--w${i}`, `${v.toFixed(2)}%`])) as React.CSSProperties;
  return (
    <div className={`dv-part-demo dv-part-slow ${play ? 'is-play' : 'is-first'}`} style={vars}>
      {play && <style>{SLOW_CSS}</style>}
      <div className="dv-part-slow-row">
        <div className="dv-part-slow-box">
          <Wave heights={BARS_24} className="dv-part-slow-wave" />
        </div>
        <div className="dv-part-slow-speed" aria-hidden="true">
          {SLOW_SPEEDS.map((v, i) => <span key={i} className={`dv-part-spd dv-part-spd-${i}`}>{speedLabel(v)}</span>)}
        </div>
      </div>
      <span className="dv-part-slow-text" lang="en">want to do?</span>
    </div>
  );
}

/** How long listen `step` (0-2) lasts: the fragment's length at 1x, divided by that listen's speed. */
export function thriceStepMs(step: number, speeds: number[] = SPEED_SEQUENCES[3], baseMs = 1500): number {
  return baseMs / (speeds[step] ?? 1);
}

export function ThriceDemo({ step, speeds = SPEED_SEQUENCES[3], baseMs = 1500 }: { step: 0 | 1 | 2 | 3; speeds?: number[]; baseMs?: number }) {
  // the wave is as wide as 1/speed of the current listen, the slowest one filling the column
  const speed = speeds[Math.min(step, speeds.length - 1)] ?? 1;
  const wide = (Math.min(...speeds) / speed) * 100;
  return (
    <div className="dv-part-demo">
      <div className="dv-part-thrice-row">
        <div className="dv-part-thrice-main">
          <span className="dv-part-thrice-text" lang="en">want to do?</span>
          <Wave heights={BARS_16} className="dv-part-thrice-wave" headClass={step < 3 ? 'dv-part-thrice-head' : undefined} headKey={step}
            style={{ '--tw': `${wide.toFixed(2)}%` } as React.CSSProperties}
            headStyle={step < 3 ? { animationDuration: `${thriceStepMs(step, speeds, baseMs)}ms` } : undefined} />
          <span className="dv-part-speed-slot">{step < 3 && <span className="dv-part-speed">{speedLabel(speeds[step])}</span>}</span>
        </div>
        <div className="dv-part-thrice-badges">
          {[0, 1, 2].map((i) => (
            <span key={i} className={`dv-part-badge${i < step ? ' is-done' : ''}${i === step ? ' is-current' : ''}`}>{i + 1}</span>
          ))}
          {step === 3 && <CheckIcon className="dv-part-check" aria-hidden="true" />}
        </div>
      </div>
    </div>
  );
}
