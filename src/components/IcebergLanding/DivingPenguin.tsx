import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import type { MascotAction, MascotExpression } from '../Mascot/mascotClips';
import { hasWebGL, prefersStill } from './Lazy3D';
import {
  BASE_H,
  BOX,
  JUMP,
  approach,
  canDive,
  clamp01,
  clearAt,
  easeInOut,
  flightAt,
  headingAngle,
  nearestAngle,
  sinkAt,
  smoothstep,
  springStep,
  throwLift,
  type Point,
  type Spring,
} from './penguinDive';
import type { DiveMotion } from './three/DiveScene';

const DiveScene = lazy(() => import('./three/DiveScene'));

/**
 * The penguin on the hero's iceberg. It sits on the tip until the water under it is
 * on screen, then dives: once, on its own clock. It jumps in head first, swims down
 * the whole iceberg and fades out in the dark near the bottom, and that is the last
 * of it: it does not follow the scroll, and scrolling back does not bring it back
 * (nor does returning to the page, until it is loaded anew).
 *
 * One small canvas in a fixed box. Where the penguin is, is kept in the iceberg's own
 * coordinates; every frame only puts the box where the iceberg is on screen, so the
 * page can be scrolled under the dive without touching it. It swims behind the text
 * and the glass cards, which frost it as it passes under them.
 *
 * Until it is live, and for good under reduced motion or without WebGL, the landing
 * shows a still of it on the tip (`onLive` says when to hide it).
 */
interface Pose {
  action: MascotAction;
  expression: MascotExpression;
  replay: number;
}

/** Where he sits on the hero iceberg: on its right side, just past the shoulder (568, 118), where
 * the outline eases to a gentler slope down to (616, 164): a ledge, above the vocabulary label's
 * pointer. In the iceberg SVG's 1000 x 310 frame. */
const SEAT = { x: 580 / 1000, y: 136 / 310 };
const LOAD_AFTER = 2500;
const SIZE = Math.round(BASE_H * BOX);
/** Head down, leaning a little to the right. */
const HEAD_DOWN = Math.PI * 0.92;

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clampTo = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** He has made his dive: for the rest of this visit the tip stays empty. */
let dived = false;

export default function DivingPenguin({ onLive }: { onLive: (live: boolean) => void }) {
  const [allowed] = useState(() => hasWebGL && !prefersStill());
  const [gone, setGone] = useState(dived);
  const [load, setLoad] = useState(false);
  const [ready, setReady] = useState(false);
  const [active, setActive] = useState(true);
  const [pose, setPose] = useState<Pose>({ action: 'sit', expression: 'neutral', replay: 0 });
  const box = useRef<HTMLDivElement>(null);
  const motion = useRef<DiveMotion>({ roll: 0, speed: 1, depth: 0 });
  const live = useRef(false);
  const onSceneReady = useCallback(() => {
    live.current = true;
    setReady(true);
  }, []);

  // three.js waits for the first scroll or a quiet moment
  useEffect(() => {
    if (!allowed || gone) return;
    const go = () => setLoad(true);
    window.addEventListener('scroll', go, { passive: true, once: true });
    const timer = window.setTimeout(go, LOAD_AFTER);
    return () => {
      window.removeEventListener('scroll', go);
      clearTimeout(timer);
    };
  }, [allowed, gone]);

  useEffect(() => onLive(ready || (allowed && gone)), [ready, allowed, gone, onLive]);

  useEffect(() => {
    const el = box.current;
    if (!allowed || gone || !el) return;
    const sky = document.querySelector<HTMLElement>('.ib-hero .ib-berg-sky');
    const sea = document.querySelector<HTMLElement>('.ib-hero .ib-berg-sea');
    if (!sky || !sea) return;
    // he swims behind the bands' text and glass cards: the CSS under .dv-behind lifts them above him
    const root = el.closest('.ib-dive');
    root?.classList.add('dv-behind');

    let mode: 'perch' | 'jump' | 'sink' = 'perch';
    /** Seconds since `mode` began. */
    let t = 0;
    // where he is, from the left end of the waterline
    const cur = { x: 0, y: 0, h: BASE_H, opacity: 1 };
    let from: Point = { x: 0, y: 0 };
    let h0 = BASE_H;
    const sx: Spring = { pos: 0, vel: 0 };
    const sy: Spring = { pos: 0, vel: 0 };
    const roll: Spring = { pos: 0, vel: 0 };
    let wet = false;
    let swimming = false;
    let shown = true;
    let lastT = performance.now();
    let splashEl: HTMLElement | null = null;

    /** Air bubbles from his beak: fixed elements in his own layer (behind the text, like him), kept in the iceberg's coordinates too. */
    interface Bubble { el: HTMLDivElement; x: number; y: number; r: number; vy: number; age: number; life: number; phase: number }
    const bubbles: Bubble[] = [];
    let nextBubble = 0;
    const layer = el.parentElement;
    const blow = (x: number, y: number, h: number, n: number) => {
      for (let i = 0; i < n && bubbles.length < 28 && layer; i++) {
        const b = document.createElement('div');
        b.className = 'dv-breath';
        b.setAttribute('aria-hidden', 'true');
        layer.insertBefore(b, el);
        const r = clampTo(h * (0.035 + Math.random() * 0.05), 2, 7);
        bubbles.push({
          el: b, r, x: x + (Math.random() - 0.5) * h * 0.12, y: y + (Math.random() - 0.5) * h * 0.1,
          vy: 38 + Math.random() * 34 + r * 4, age: 0, life: 1.8 + Math.random() * 1.2, phase: Math.random() * 6.3,
        });
      }
    };

    const act = (action: MascotAction, expression: MascotExpression) => setPose((p) => ({ action, expression, replay: p.replay + 1 }));

    const splash = (x: number, y: number) => {
      const s = document.createElement('div');
      s.className = 'dv-splash';
      s.setAttribute('aria-hidden', 'true');
      s.style.left = `${x + window.scrollX}px`;
      s.style.top = `${y + window.scrollY}px`;
      document.body.appendChild(s);
      splashEl = s;
      window.setTimeout(() => s.remove(), 1100);
    };

    let raf = 0;
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.1, (now - lastT) / 1000);
      lastT = now;
      if (dt <= 0) return;
      t += dt;
      const s = sky.getBoundingClientRect();
      const depthPx = sea.offsetHeight;
      const m = motion.current;

      const seat = { x: s.width * SEAT.x, y: -s.height * (1 - SEAT.y), h: clampTo(s.width * 0.08, 42, 65) };
      // under water: smaller, and its lane is right of the labels (on a narrow card, close to its edge)
      const swimH = clampTo(s.width * 0.075, 32, 60);
      const lane = s.width - Math.min(s.width * 0.13, swimH * 0.62);
      const across = (k: number) => lerp(seat.x, lane, k);
      const entry: Point = { x: across(0.55), y: swimH * 0.25 };

      if (mode === 'perch') {
        // sitting on the slope's edge, legs hanging down its face
        Object.assign(cur, { x: seat.x, y: seat.y - seat.h * 0.38, h: seat.h, opacity: 1 });
        if (live.current && canDive(window.innerHeight, s.bottom, s.bottom + depthPx)) {
          dived = true;
          mode = 'jump';
          t = 0;
          from = { x: cur.x, y: cur.y };
          h0 = cur.h;
          act('dive', 'excited');
        }
      } else if (mode === 'jump') {
        // crouch on the tip (the clip's own crouch is timed to the hold), then up and over, in head first
        const u = clamp01((t - JUMP.hold) / JUMP.air);
        if (u > 0) {
          cur.h = lerp(h0, swimH, easeInOut(u));
          const pos = flightAt(from, entry, throwLift(entry.y - from.y, JUMP.arc * cur.h), u);
          cur.x = pos.x;
          cur.y = pos.y;
          // the head follows the throw once he is up and going over
          const r = lerp(0, nearestAngle(headingAngle(pos.vx, pos.vy), roll.pos), smoothstep(0.02, 0.75, u));
          const turn = clampTo(r - roll.pos, -9 * dt, 9 * dt);
          roll.vel = turn / dt;
          roll.pos += turn;
          if (!wet && cur.y > 0) {
            wet = true;
            splash(s.left + cur.x, s.bottom);
            blow(cur.x, cur.h * 0.3, cur.h, 7);
          }
          if (u >= 1) {
            // in the water with the throw's speed: the spring takes it from there
            mode = 'sink';
            t = 0;
            Object.assign(sx, { pos: cur.x, vel: pos.vx / JUMP.air });
            Object.assign(sy, { pos: cur.y, vel: pos.vy / JUMP.air });
          }
        }
      } else {
        // down the whole iceberg: out to his lane past the texts, back in under the last of them
        const { depth, done } = sinkAt(t, depthPx);
        const gliding = t < JUMP.glide;
        const lead = 0.55 + 0.45 * smoothstep(0.1, 0.35, depth) - 0.6 * smoothstep(0.76, 0.95, depth);
        const x0 = sx.pos;
        const y0 = sy.pos;
        springStep(sx, across(lead) + Math.sin(t * 2.2) * swimH * 0.12, 0, 4, 1, dt);
        springStep(sy, depthPx * depth, 0, 4, 1, dt);
        // whatever the spring does, he only ever goes down
        sy.pos = Math.max(sy.pos, y0);
        cur.x = sx.pos;
        cur.y = sy.pos;
        cur.h = approach(cur.h, swimH, 6, dt);
        // by where he really is: he trails the clock a little
        cur.opacity = clearAt(cur.y / depthPx);
        const heading = headingAngle((sx.pos - x0) / dt, Math.max(40, (sy.pos - y0) / dt));
        springStep(roll, nearestAngle(gliding ? HEAD_DOWN : heading, roll.pos), 0, gliding ? 5 : 3, 1, dt);
        if (!gliding && !swimming) {
          swimming = true;
          act('swim', 'happy');
        }
        m.speed = approach(m.speed, swimming ? 1.3 : 1, 1.5, dt);

        if (cur.opacity > 0.5 && now >= nextBubble) {
          blow(cur.x - Math.sin(roll.pos) * cur.h * 0.4, cur.y - Math.cos(roll.pos) * cur.h * 0.4, cur.h, Math.random() < 0.35 ? 2 : 1);
          nextBubble = now + 420 * (0.6 + Math.random() * 0.8);
        }
        // the last bubble has gone after him: nothing left to draw, and the canvas goes too
        if (done && cur.opacity < 0.01 && bubbles.length === 0) {
          setGone(true);
          return;
        }
      }

      m.depth = approach(m.depth, clamp01(cur.y / depthPx) * 0.6, 3, dt);
      m.roll = roll.pos;

      for (let i = bubbles.length - 1; i >= 0; i--) {
        const b = bubbles[i];
        b.age += dt;
        b.y -= b.vy * dt;
        // gone at the surface or at the end of its life
        if (b.age >= b.life || b.y < b.r) {
          b.el.remove();
          bubbles.splice(i, 1);
          continue;
        }
        const wob = Math.sin(b.age * 5 + b.phase) * (2 + b.r * 0.4);
        const fade = Math.min(1, b.age / 0.15) * Math.min(1, (b.life - b.age) / 0.5);
        const grow = 1 + b.age * 0.18;
        b.el.style.transform = `translate3d(${s.left + b.x + wob - b.r}px, ${s.bottom + b.y - b.r}px, 0) scale(${grow.toFixed(3)})`;
        b.el.style.width = b.el.style.height = `${b.r * 2}px`;
        b.el.style.opacity = fade.toFixed(3);
      }

      const y = s.bottom + cur.y;
      el.style.transform = `translate3d(${s.left + cur.x - SIZE / 2}px, ${y - SIZE / 2}px, 0) scale(${cur.h / BASE_H})`;
      el.style.opacity = cur.opacity.toFixed(3);
      const visible = cur.opacity > 0.01 && y > -SIZE && y < window.innerHeight + SIZE;
      if (visible !== shown) {
        shown = visible;
        setActive(visible);
      }
    };
    raf = requestAnimationFrame(frame);

    return () => {
      root?.classList.remove('dv-behind');
      cancelAnimationFrame(raf);
      splashEl?.remove();
      bubbles.forEach((b) => b.el.remove());
    };
  }, [allowed, gone]);

  if (!allowed || gone) return null;
  return (
    <div ref={box} className={`dv-penguin${ready ? ' on' : ''} dv-back`} style={{ width: SIZE, height: SIZE }} aria-hidden="true">
      {load && (
        <Suspense fallback={null}>
          <DiveScene motion={motion} active={active} {...pose} onReady={onSceneReady} />
        </Suspense>
      )}
    </div>
  );
}
