import { useEffect, useRef } from 'react';
import { QUALITY } from './roomQuality';

/**
 * A small frame-rate readout for trying the room on a phone (`?fps`):
 * frames in the last second, the slowest frame in it, the sharpness the
 * canvas is drawn at and the quality. Updated once a second, straight into
 * the DOM, so it costs nothing to React.
 */
export default function FpsMeter({ dpr }: { dpr: number }) {
  const out = useRef<HTMLDivElement>(null);
  const dprNow = useRef(dpr);
  dprNow.current = dpr;

  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    let since = last;
    let frames = 0;
    let worst = 0;
    const tick = (now: number) => {
      frames++;
      worst = Math.max(worst, now - last);
      last = now;
      if (now - since >= 1000) {
        const fps = Math.round((frames * 1000) / (now - since));
        if (out.current) {
          out.current.textContent = `${fps} fps · max ${Math.round(worst)} ms · ${dprNow.current.toFixed(2)}x · ${QUALITY}`;
          out.current.style.color = fps >= 55 ? '#9be89b' : fps >= 40 ? '#f3d27a' : '#ff8f8f';
        }
        since = now;
        frames = 0;
        worst = 0;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  return (
    <div
      ref={out}
      className="pointer-events-none absolute left-3 top-15 z-20 rounded-md bg-black/60 px-2 py-1 font-mono text-[11px] leading-none text-white"
    >
      …
    </div>
  );
}
