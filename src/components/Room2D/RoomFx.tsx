import { useEffect, useRef } from 'react';
import windowMask from '../../assets/room/window_mask.png';
import { PROTO } from './roomProto';

/**
 * The painting's living parts, drawn on canvases laid exactly over it:
 *  - the fire: the painted flames themselves sway and lick upward (each row of
 *    the picture shifted by a wave that grows toward the tips), with flame
 *    tongues and sparks rising over them;
 *  - the window: snow falls in three depths behind the glass (masked to the
 *    panes, so never over the frame), and the town's lit windows flicker like
 *    candles, now and then one goes dark for a while and lights again.
 * Positions are pixels of the 1280 x 720 painting (PROTO.fx).
 */

const { fx } = PROTO;
const IMG_W = 1280;
const IMG_H = 720;

type Rect = readonly [number, number, number, number];

function box(r: Rect): React.CSSProperties {
  return {
    left: `${(r[0] / IMG_W) * 100}%`,
    top: `${(r[1] / IMG_H) * 100}%`,
    width: `${((r[2] - r[0]) / IMG_W) * 100}%`,
    height: `${((r[3] - r[1]) / IMG_H) * 100}%`,
  };
}

/** Size the canvas to its box in device pixels; returns device pixels per painting pixel. */
function fit(c: HTMLCanvasElement, r: Rect) {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = Math.max(1, Math.round(c.clientWidth * dpr));
  const h = Math.max(1, Math.round(c.clientHeight * dpr));
  if (c.width !== w || c.height !== h) {
    c.width = w;
    c.height = h;
  }
  return w / (r[2] - r[0]);
}

function useLoop(draw: (t: number, dt: number) => void, on: boolean) {
  const ref = useRef(draw);
  ref.current = draw;
  useEffect(() => {
    if (!on) return;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      ref.current(now / 1000, dt);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [on]);
}

function useImage(src: string) {
  const ref = useRef<HTMLImageElement | null>(null);
  useEffect(() => {
    const img = new Image();
    img.onload = () => {
      ref.current = img;
    };
    img.src = src;
  }, [src]);
  return ref;
}

interface Flame {
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  life: number;
  r: number;
  spark: boolean;
}

function Fire({ on }: { on: boolean }) {
  const cv = useRef<HTMLCanvasElement>(null);
  const img = useImage(PROTO.image);
  const flames = useRef<Flame[]>([]);
  const R = fx.fire.rect;
  const [x0, y0, x1] = R;
  const { base, top, left, right } = fx.fire;

  useLoop((t, dt) => {
    const c = cv.current;
    const im = img.current;
    if (!c || !im) return;
    const k = fit(c, R);
    const ctx = c.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, c.width, c.height);

    // 1. the painted flames, row by row: swayed sideways, stretched upward
    const stretch = 1 + 0.07 * Math.sin(t * 6.1) + 0.04 * Math.sin(t * 13.7 + 1) + 0.03 * Math.sin(t * 3.3);
    ctx.globalCompositeOperation = 'source-over';
    const rows = Math.ceil((base - y0) * k);
    for (let i = 0; i < rows; i++) {
      const y = y0 + i / k; // painting y of this canvas row
      const h = Math.max(0, Math.min(1, (base - y) / (base - top))); // 0 at the logs, 1 at the tips
      const e = Math.pow(h, 1.3);
      const sway = (Math.sin(t * 7.3 + y * 0.19) * 1.7 + Math.sin(t * 11.9 - y * 0.08) * 1.1 + Math.sin(t * 2.7 + y * 0.03) * 0.8) * e;
      const sy = base - (base - y) / stretch + Math.sin(t * 5.2 + y * 0.12) * 1.6 * e;
      ctx.drawImage(im, x0 + sway, sy, x1 - x0, 1 / k, 0, i, c.width, 1);
    }
    // soften the edges into the painting below, which shows through unchanged
    ctx.globalCompositeOperation = 'destination-in';
    const cx = ((left + right) / 2 - x0) * k;
    const g = ctx.createRadialGradient(cx, (base - y0) * k, 0, cx, (base - y0) * k, (base - top + 6) * k);
    g.addColorStop(0, 'rgba(0,0,0,1)');
    g.addColorStop(0.75, 'rgba(0,0,0,1)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, c.width, (base - y0) * k);
    ctx.clearRect(0, (base - y0) * k, c.width, c.height);

    // 2. flame tongues and sparks rising over them
    const F = flames.current;
    const spawn = dt * 34;
    for (let n = Math.floor(spawn + Math.random()); n > 0; n--) {
      const spark = Math.random() < 0.08;
      const bx = left + 6 + Math.random() * (right - left - 12);
      F.push({
        x: bx,
        y: base - 2 - Math.random() * 8,
        vx: (Math.random() - 0.5) * (spark ? 14 : 5),
        vy: -(spark ? 40 + Math.random() * 35 : 26 + Math.random() * 22),
        age: 0,
        life: spark ? 1 + Math.random() * 0.8 : 0.45 + Math.random() * 0.45,
        r: spark ? 0.9 : 4 + Math.random() * 4.5 * (1 - Math.abs(bx - (left + right) / 2) / ((right - left) / 2)),
        spark,
      });
    }
    ctx.globalCompositeOperation = 'lighter';
    for (let i = F.length - 1; i >= 0; i--) {
      const f = F[i];
      f.age += dt;
      if (f.age >= f.life) {
        F.splice(i, 1);
        continue;
      }
      f.x += (f.vx + Math.sin(t * 9 + f.y * 0.2) * (f.spark ? 10 : 4)) * dt;
      f.y += f.vy * dt;
      const q = f.age / f.life;
      const px = (f.x - x0) * k;
      const py = (f.y - y0) * k;
      if (f.spark) {
        ctx.fillStyle = `rgba(255, ${Math.round(220 - 120 * q)}, 90, ${(1 - q) * 0.9})`;
        ctx.beginPath();
        ctx.arc(px, py, f.r * k, 0, Math.PI * 2);
        ctx.fill();
      } else {
        const rr = f.r * (1 - q * 0.75) * k;
        const gg = ctx.createRadialGradient(px, py, 0, px, py, rr);
        const a = Math.sin(Math.PI * Math.min(1, q * 1.4)) * 0.32;
        gg.addColorStop(0, `rgba(255, ${Math.round(225 - 120 * q)}, ${Math.round(120 - 90 * q)}, ${a})`);
        gg.addColorStop(1, 'rgba(255, 80, 20, 0)');
        ctx.fillStyle = gg;
        ctx.fillRect(px - rr, py - rr, rr * 2, rr * 2);
      }
    }
  }, on);

  return <canvas ref={cv} className="pointer-events-none absolute" style={box(R)} />;
}

interface Flake {
  x: number;
  y: number;
  z: number;
  ph: number;
}

function Window({ on }: { on: boolean }) {
  const cv = useRef<HTMLCanvasElement>(null);
  const R = fx.window;
  const W = R[2] - R[0];
  const H = R[3] - R[1];
  const flakes = useRef<Flake[]>(
    Array.from({ length: 110 }, (_, i) => ({ x: Math.random() * W, y: Math.random() * H, z: i % 3, ph: Math.random() * 6.28 })),
  );
  // per lit window: its flicker phase, and when it next goes dark
  const lights = useRef(fx.lights.map(() => ({ ph: Math.random() * 100, darkAt: 4 + Math.random() * 20, dark: 0 })));

  useLoop((t, dt) => {
    const c = cv.current;
    if (!c) return;
    const k = fit(c, R);
    const ctx = c.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, c.width, c.height);

    // the town's windows: candlelight flicker, and one now and then put out for a while
    fx.lights.forEach(([lx, ly, lw, lh, night], i) => {
      const s = lights.current[i];
      if (t > s.darkAt) {
        const into = t - s.darkAt; // dims over 1 s, stays dark 3-7 s, lights again over 1 s
        const hold = 3 + (i % 5);
        s.dark = into < 1 ? into : into < 1 + hold ? 1 : Math.max(0, 2 + hold - into);
        if (into > 2 + hold) {
          s.darkAt = t + 12 + Math.random() * 25;
          s.dark = 0;
        }
      }
      const px = (lx - R[0]) * k;
      const py = (ly - R[1]) * k;
      if (s.dark > 0) {
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = s.dark * 0.88;
        ctx.fillStyle = night;
        ctx.fillRect(px - (lw / 2 + 0.8) * k, py - (lh / 2 + 0.8) * k, (lw + 1.6) * k, (lh + 1.6) * k);
        ctx.globalAlpha = 1;
      }
      const fl = 0.5 + 0.25 * Math.sin(t * 3.1 + s.ph) + 0.15 * Math.sin(t * 7.7 + s.ph * 2) + 0.1 * Math.sin(t * 13 + s.ph);
      const a = (0.12 + 0.32 * fl) * (1 - s.dark);
      if (a > 0.01) {
        ctx.globalCompositeOperation = 'lighter';
        const rr = Math.max(lw, lh) * 1.3 * k;
        const g = ctx.createRadialGradient(px, py, 0, px, py, rr);
        g.addColorStop(0, `rgba(255, 196, 100, ${a})`);
        g.addColorStop(1, 'rgba(255, 150, 60, 0)');
        ctx.fillStyle = g;
        ctx.fillRect(px - rr, py - rr, rr * 2, rr * 2);
      }
    });

    // snow, three depths: far ones small, slow and faint
    ctx.globalCompositeOperation = 'source-over';
    for (const f of flakes.current) {
      const sp = [9, 15, 24][f.z];
      f.y += sp * dt;
      f.x += (Math.sin(t * 0.9 + f.ph) * [3, 5, 8][f.z] + 2) * dt;
      if (f.y > H + 3) {
        f.y = -3;
        f.x = Math.random() * W;
      }
      if (f.x > W + 3) f.x = -3;
      ctx.fillStyle = `rgba(235, 242, 255, ${[0.45, 0.7, 0.9][f.z]})`;
      ctx.beginPath();
      ctx.arc(f.x * k, f.y * k, [0.7, 1.05, 1.5][f.z] * k, 0, Math.PI * 2);
      ctx.fill();
    }
  }, on);

  const mask = `url(${windowMask}) 0 0 / 100% 100% no-repeat`;
  return <canvas ref={cv} className="pointer-events-none absolute" style={{ ...box(R), mask, WebkitMask: mask }} />;
}

/** All of the painting's animations; nothing at all for reduced motion (the painting stays as painted). */
export default function RoomFx({ on }: { on: boolean }) {
  if (!on) return null;
  return (
    <>
      <Window on={on} />
      <Fire on={on} />
    </>
  );
}
