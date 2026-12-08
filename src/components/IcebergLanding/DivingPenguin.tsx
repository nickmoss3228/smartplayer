import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import type { MascotAction, MascotExpression } from '../Mascot/mascotClips';
import { hasWebGL, prefersStill } from './Lazy3D';
import {
  BASE_H,
  BOX,
  SETTLED,
  approach,
  blend,
  clamp01,
  easeInOut,
  expressionFor,
  flightAt,
  headingAngle,
  moveFor,
  nearestAngle,
  phaseAt,
  smoothstep,
  springStep,
  swimAim,
  swimSpeed,
  throwLift,
  type DivePhase,
  type Move,
  type Point,
  type Spring,
} from './penguinDive';
import type { DiveMotion } from './three/DiveScene';

const DiveScene = lazy(() => import('./three/DiveScene'));

/**
 * The penguin that makes the dive with the reader (penguinDive.ts has the
 * beats). It stands on the hero's iceberg; when the waterline climbs the
 * screen it jumps in head first, swims down with the four layers (first in
 * the hero card's own water, then beside or behind the text), turns head-up
 * on the steps' rope, swims off before the comics card, and is waiting on the last iceberg's tip at the end, waving.
 *
 * One small canvas carried around in a fixed box: every frame reads where the
 * page's landmarks are and moves the box, so it is never out of step with the
 * scroll. It moves in one of three ways: pinned to a tip (anchored), thrown
 * through the air on a real arc between beats (flight), or swimming after
 * its spot on a spring, so it eases in, coasts and turns instead of being
 * dragged (spring). A dive hands the spring its speed at the water: it
 * plunges past its spot and floats back, still streamlined, before it swims.
 *
 * Under the layers it stays with the reader on any screen, until the comics
 * card, where it swims off: behind the text and the glass cards, which
 * frost it as it passes under them, so it never covers a word.
 *
 * Until it is live, and for good under reduced motion or without WebGL, the
 * landing shows a still of it on the hero's tip (`onLive` says when to hide it).
 * three.js loads on the first scroll, or after a short idle: never for the
 * first paint.
 */

interface Pose {
  action: MascotAction;
  expression: MascotExpression;
  replay: number;
}

interface Place {
  x: number;
  y: number;
  roll: number;
  /** Penguin height in px. */
  h: number;
  opacity: number;
}

/** Where he sits on the hero iceberg: on its right side, just past the shoulder (568, 118), where
 * the outline eases to a gentler slope down to (616, 164): a ledge, above the vocabulary label's
 * pointer. In the iceberg SVG's 1000 x 310 frame. */
const SEAT = { x: 580 / 1000, y: 136 / 310 };
/** The final iceberg's tip stands this many of its own "sky" heights above its waterline (Iceberg3D's camera). */
const FINAL_TIP = 0.44;
const LOAD_AFTER = 2500;
/** Fastest turn in the air, radians per second. */
const MAX_TURN = 9;
const SIZE = Math.round(BASE_H * BOX);

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clampTo = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export default function DivingPenguin({ onLive }: { onLive: (live: boolean) => void }) {
  const [allowed] = useState(() => hasWebGL && !prefersStill());
  const [load, setLoad] = useState(false);
  const [ready, setReady] = useState(false);
  const [active, setActive] = useState(true);
  const [pose, setPose] = useState<Pose>({ action: 'sit', expression: 'neutral', replay: 0 });
  const box = useRef<HTMLDivElement>(null);
  const motion = useRef<DiveMotion>({ roll: 0, speed: 1, depth: 0 });
  const onSceneReady = useCallback(() => setReady(true), []);

  // three.js waits for the first scroll (the dive needs one anyway) or a quiet moment
  useEffect(() => {
    if (!allowed) return;
    const go = () => setLoad(true);
    window.addEventListener('scroll', go, { passive: true, once: true });
    const timer = window.setTimeout(go, LOAD_AFTER);
    return () => {
      window.removeEventListener('scroll', go);
      clearTimeout(timer);
    };
  }, [allowed]);

  useEffect(() => onLive(ready), [ready, onLive]);

  useEffect(() => {
    const el = box.current;
    if (!allowed || !el) return;
    const q = (s: string) => document.querySelector<HTMLElement>(s);
    const sky = q('.ib-hero .ib-berg-sky');
    const ascent = q('.dv-ascent');
    const comics = q('.dv-show');
    const stage = q('.dv-final-stage');
    const finalSky = q('.dv-final-3d');
    const zones = [1, 2, 3, 4].map((i) => q(`.dv-z${i}`));
    if (!sky || !ascent || !comics || !stage || !finalSky || zones.some((z) => !z)) return;
    // it swims behind the bands' text and glass cards: the CSS under .dv-behind lifts them above it
    const root = el.closest('.ib-dive');
    root?.classList.add('dv-behind');

    let phase: DivePhase | null = null;
    let mode: 'anchored' | 'spring' | 'flight' = 'anchored';
    const cur: Place = { x: 0, y: 0, roll: 0, h: BASE_H, opacity: 0 };
    const sx: Spring = { pos: 0, vel: 0 };
    const sy: Spring = { pos: 0, vel: 0 };
    const roll: Spring = { pos: 0, vel: 0 };
    /** A throw: it leaves at `t0` (after the hold), from where it was then, in page coordinates. */
    let flight: {
      m: Move;
      origin: DivePhase;
      target: DivePhase;
      t0: number;
      from: Point | null;
      h0: number;
      op0: number;
      roll0: number;
      aim: number;
      away: Point | null;
      /** Its speed when it left, in px/s on the page: null for a standing jump, which leaves with a kick. */
      v0: Point | null;
      kick: Point;
      wet: boolean;
      splashed: boolean;
    } | null = null;
    /** Its speed in the air, on screen, for a spring that takes over mid-throw. */
    const airVel: Point = { x: 0, y: 0 };
    let glideUntil = 0;
    let gliding = false;
    /** The scroll speed smoothed slowly (0.7 s): what the swimmer's lean and stroke follow, so they never twitch with a wheel's notches. */
    let drift = 0;
    /** Its velocity through the water, smoothed (0.3 s), and the side it last swam to: what its head follows. */
    const waterVel: Point = { x: 0, y: 0 };
    let facing: 1 | -1 = -1;
    let swimAimAt = Math.PI / 2;
    /** The spot's own speed, smoothed: a notched scroll moves it in jumps, which a spring fed raw would kick at. */
    const spotVel: Point = { x: 0, y: 0 };
    let lastTarget: Point | null = null;
    let vel = 0;
    let lastY = window.scrollY;
    let lastT = performance.now();
    let shown = true;
    let said = { action: 'sit' as MascotAction, expression: 'neutral' as MascotExpression };
    let replay = 0;
    const splashes = new Set<HTMLElement>();
    /**
     * Air bubbles from his beak while he is under water. Each is a fixed element in the
     * penguin's own layer (behind the text, like him), placed by this loop in page
     * coordinates, so it rises with the water as the page scrolls and pops at the surface.
     */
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
          el: b, r, x: x + (Math.random() - 0.5) * h * 0.12, y: y + window.scrollY + (Math.random() - 0.5) * h * 0.1,
          vy: 38 + Math.random() * 34 + r * 4, age: 0, life: 1.8 + Math.random() * 1.2, phase: Math.random() * 6.3,
        });
      }
    };

    const act = (action: MascotAction, expression: MascotExpression, again = false) => {
      if (!again && action === said.action && expression === said.expression) return;
      said = { action, expression };
      if (again) replay += 1;
      setPose({ action, expression, replay });
    };

    const splash = (x: number, y: number) => {
      const s = document.createElement('div');
      s.className = 'dv-splash';
      s.setAttribute('aria-hidden', 'true');
      s.style.left = `${x + window.scrollX}px`;
      s.style.top = `${y + window.scrollY}px`;
      document.body.appendChild(s);
      splashes.add(s);
      window.setTimeout(() => {
        s.remove();
        splashes.delete(s);
      }, 1100);
    };

    const heroH = (s: DOMRect) => clampTo(s.width * 0.08, 42, 65);
    /** Its spot in the hero card's water, right of the labels (on a narrow card: smaller, and close to its edge). */
    const cardSpot = (s: DOMRect) => {
      const h = clampTo(s.width * 0.075, 32, 60);
      return { x: s.right - Math.min(s.width * 0.13, h * 0.62), h };
    };

    /** Where each beat wants the penguin right now, on screen. */
    const placeFor = (p: DivePhase): Place => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const s = sky.getBoundingClientRect();
      if (p === 'perch') {
        const h = heroH(s);
        // sitting on the slope's edge, legs hanging down its face
        return { x: s.left + s.width * SEAT.x, y: s.top + s.height * SEAT.y - h * 0.38, roll: 0, h, opacity: 1 };
      }
      if (p === 'swim') {
        // gone down: under the hero card's water he keeps sinking, deeper than where he went in,
        // and fades away there (the spring takes him down; DivingPenguin's frame fades him out)
        const card = cardSpot(s);
        const tipX = s.left + s.width * SEAT.x;
        return { x: tipX + (card.x - tipX) * 0.55, y: s.bottom + card.h * 2.6, roll: Math.PI * 0.92, h: card.h, opacity: 0 };
      }
      if (p === 'away') {
        // off past the right edge, up and away (head towards it, for the swim off)
        return { x: vw + SIZE, y: vh * 0.25, roll: -1.1, h: heroH(s), opacity: 0 };
      }
      const st = stage.getBoundingClientRect();
      const skyPx = finalSky.getBoundingClientRect().height / 2;
      const h = clampTo(skyPx * 0.26, 28, 40);
      return { x: st.left + st.width / 2, y: st.top + skyPx * (1 - FINAL_TIP) - h * 0.48, roll: 0, h, opacity: 0 };
    };

    /** Where a throw lands, in page coordinates. */
    const landing = (f: NonNullable<typeof flight>): Point => {
      if (f.m.action === 'dive') {
        // the dive goes in a little past halfway to its spot in the card, half under the surface
        const s = sky.getBoundingClientRect();
        const tipX = s.left + s.width * SEAT.x;
        const card = cardSpot(s);
        return { x: tipX + (card.x - tipX) * 0.55, y: s.bottom + card.h * 0.25 + window.scrollY };
      }
      if (f.away) return f.away;
      const to = placeFor(f.target);
      return { x: to.x, y: to.y + window.scrollY };
    };

    const startMove = (from: DivePhase, to: DivePhase, now: number) => {
      // back where it was before it even left: just stay
      if (flight && !flight.from && to === flight.origin) {
        flight = null;
        mode = 'anchored';
        act(SETTLED[to], to === 'final' ? 'happy' : 'neutral', true);
        return;
      }
      // back to the seat from out of sight: he comes up out of the water just under it, not from wherever
      // the page carried him while he was hidden, and with no speed from that
      if (to === 'perch' && cur.opacity < 0.05) {
        const sk = sky.getBoundingClientRect();
        const card = cardSpot(sk);
        cur.x = sk.left + sk.width * SEAT.x;
        cur.y = sk.bottom + card.h * 1.1;
        cur.h = card.h;
        roll.pos = 0;
        roll.vel = 0;
        mode = 'anchored';
        flight = null;
      }
      const m = moveFor(from, to);
      act(m.action, m.expression, true);
      if (m.kind === 'spring') {
        if (mode !== 'spring') {
          sx.pos = cur.x;
          sy.pos = cur.y;
          sx.vel = mode === 'flight' ? clampTo(airVel.x, -1500, 1500) : 0;
          sy.vel = mode === 'flight' ? clampTo(airVel.y, -1500, 1500) : 0;
        }
        mode = 'spring';
        flight = null;
        glideUntil = 0;
        lastTarget = null;
        return;
      }
      flight = {
        m, origin: from, target: to, t0: now + m.hold * 1000, from: null,
        h0: cur.h, op0: cur.opacity, roll0: roll.pos, aim: roll.pos, away: null, wet: false, splashed: false,
        v0: null, kick: { x: 0, y: 0 },
      };
      if (m.action === 'dive') motion.current.speed = 1; // the clip's crouch is timed to the hold
    };

    let raf = 0;
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.1, (now - lastT) / 1000);
      lastT = now;
      if (dt <= 0) return;
      const y = window.scrollY;
      vel += ((y - lastY) / dt - vel) * (1 - Math.exp(-dt / 0.2));
      lastY = y;
      drift += (vel - drift) * (1 - Math.exp(-dt / 0.7));

      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const s = sky.getBoundingClientRect();
      const a = ascent.getBoundingClientRect();
      const p = phaseAt({ vh, waterline: s.bottom, surface: comics.getBoundingClientRect().top, finalTop: stage.getBoundingClientRect().top });

      // the band under the swim line: 0-3 the layers, 4 the steps
      const line = vh * 0.55;
      let zone = zones.findIndex((z) => {
        const r = z!.getBoundingClientRect();
        return r.top <= line && r.bottom > line;
      });
      if (zone < 0 && a.top <= line && a.bottom > line) zone = 4;
      const rising = zone === 4;

      if (phase === null) {
        phase = p;
        Object.assign(cur, placeFor(p));
        roll.pos = cur.roll;
        mode = p === 'swim' ? 'spring' : 'anchored';
        sx.pos = cur.x;
        sy.pos = cur.y;
        act(SETTLED[p], p === 'swim' ? expressionFor(zone) : p === 'final' ? 'happy' : 'neutral');
      } else if (p !== phase) {
        startMove(phase, p, now);
        phase = p;
      }

      const m = motion.current;
      if (flight && now >= flight.t0) {
        // ---- in the air
        const f = flight;
        if (!f.from) {
          f.from = { x: cur.x, y: cur.y + y };
          f.h0 = cur.h;
          f.op0 = cur.opacity;
          f.roll0 = roll.pos;
          if (f.target === 'away' && f.m.action !== 'dive') f.away = { x: vw + SIZE, y: y + vh * 0.25 };
          // a swimmer, or a throw cut short, is already moving: the new arc picks that up
          if (mode === 'spring') f.v0 = { x: sx.vel, y: sy.vel + vel };
          else if (mode === 'flight') f.v0 = { x: airVel.x, y: airVel.y + vel };
          mode = 'flight';
        }
        const T = f.m.duration;
        const u = clamp01((now - f.t0) / (T * 1000));
        const to = placeFor(f.target);
        const end = landing(f);
        const h = lerp(f.h0, f.m.action === 'dive' ? cardSpot(s).h : to.h, easeInOut(u));
        const lift = throwLift(end.y - f.from.y, f.m.arc * h);
        if (f.v0) {
          const start = flightAt(f.from, end, lift, 0);
          f.kick = { x: f.v0.x - start.vx / T, y: f.v0.y - start.vy / T };
          f.v0 = null;
        }
        const pos = flightAt(f.from, end, lift, u);
        const b = blend(u);
        pos.x += f.kick.x * T * b.at;
        pos.y += f.kick.y * T * b.at;
        pos.vx += f.kick.x * T * b.rate;
        pos.vy += f.kick.y * T * b.rate;
        cur.x = pos.x;
        cur.y = pos.y - y;
        cur.h = h;
        airVel.x = pos.vx / T;
        airVel.y = pos.vy / T - vel;
        // the dive stays clear all the way in: he fades only once under water, as he sinks
        cur.opacity = f.m.action === 'dive' ? f.op0 : lerp(f.op0, to.opacity, to.opacity > f.op0 ? smoothstep(0, 0.3, u) : smoothstep(0.6, 1, u));

        // the head follows the throw (the dive only once it is up and going over); a landing comes upright
        f.aim = nearestAngle(headingAngle(pos.vx, pos.vy), f.aim);
        let r: number;
        if (f.m.action === 'dive') r = lerp(f.roll0, f.aim, smoothstep(0.02, 0.75, u));
        else if (f.m.splash === 'out') {
          const upright = nearestAngle(0, f.aim);
          r = lerp(lerp(f.roll0, f.aim, smoothstep(0, 0.25, u)), upright, smoothstep(0.45, 0.95, u));
        } else {
          // a hop: comes upright, leaning into the way it goes
          r = lerp(f.roll0, nearestAngle(0, f.roll0), easeInOut(u)) - Math.sign(pos.vx) * 0.22 * Math.sin(Math.PI * u);
        }
        // however hard the reader flings the page, it turns at a believable rate
        const turn = clampTo(r - roll.pos, -MAX_TURN * dt, MAX_TURN * dt);
        roll.vel = turn / dt;
        roll.pos += turn;

        // splash where it goes in, or comes out
        const surface = s.bottom;
        const below = cur.y > surface;
        if (f.m.splash && !f.splashed && u > 0 && below !== f.wet && (f.m.splash === 'in') === below) {
          f.splashed = true;
          splash(cur.x, surface);
          if (f.m.splash === 'in') blow(cur.x, surface + cur.h * 0.3, cur.h, 7);
        }
        f.wet = below;
        m.speed = f.m.action === 'swim' ? approach(m.speed, 1.4, 4, dt) : 1;

        if (u >= 1) {
          flight = null;
          if (f.m.action === 'dive') {
            // in the water with the throw's speed: the spring takes it from there
            mode = 'spring';
            sx.pos = cur.x;
            sy.pos = cur.y;
            // a hard fling of the page would hand it the page's speed: keep to what a penguin can swim
            sx.vel = clampTo(airVel.x, -1500, 1500);
            sy.vel = clampTo(airVel.y, -1500, 1500);
            lastTarget = null;
            glideUntil = now + f.m.glide * 1000;
          } else {
            mode = 'anchored';
            act(SETTLED[f.target], f.target === 'final' ? 'happy' : 'neutral', true);
          }
        }
      } else if (mode === 'spring') {
        // ---- swimming after its spot
        const to = placeFor(p);
        const tv = { x: 0, y: 0 };
        if (lastTarget) {
          const k = 1 - Math.exp(-dt / 0.12);
          spotVel.x += (clampTo((to.x - lastTarget.x) / dt, -4000, 4000) - spotVel.x) * k;
          spotVel.y += (clampTo((to.y - lastTarget.y) / dt, -4000, 4000) - spotVel.y) * k;
          tv.x = spotVel.x;
          tv.y = spotVel.y;
        } else {
          spotVel.x = 0;
          spotVel.y = 0;
        }
        lastTarget = { x: to.x, y: to.y };
        const wasGliding = gliding;
        gliding = now < glideUntil;
        // coasting after the dive: a loose spring, so it sinks past its spot and floats back
        const [omega, zeta] = gliding ? [3.2, 0.75] : [6, 1];
        springStep(sx, to.x, tv.x, omega, zeta, dt);
        springStep(sy, to.y, tv.y, omega, zeta, dt);
        // never back above the hero card's surface
        const floor = s.bottom + cur.h * 0.25;
        if (sy.pos < floor) {
          sy.pos = floor;
          sy.vel = Math.max(sy.vel, tv.y);
        }
        cur.x = sx.pos;
        cur.y = sy.pos;
        cur.h = approach(cur.h, to.h, 6, dt);
        // after the dive he sinks a moment, still clear, then fades out as he goes deeper
        cur.opacity = approach(cur.opacity, to.opacity, gliding ? 0.9 : 3, dt);
        // its head follows the way it moves through the water: its own swimming plus the scroll carrying
        // the water past it (on the steps reading on means going up, so the scroll counts the other way)
        const kv = 1 - Math.exp(-dt / 0.3);
        waterVel.x += (sx.vel - waterVel.x) * kv;
        waterVel.y += (sy.vel + (rising ? -drift : drift) - waterVel.y) * kv;
        if (Math.abs(waterVel.x) > 20) facing = waterVel.x > 0 ? 1 : -1;
        swimAimAt = swimAim(waterVel.x, waterVel.y, facing, swimAimAt);
        const aim = gliding ? Math.PI * 0.92 : swimAimAt;
        springStep(roll, nearestAngle(aim, roll.pos), 0, gliding ? 5 : 2.6, 1, dt);
        if (p === 'swim' && !gliding) act('swim', expressionFor(zone), wasGliding);
        m.speed = approach(m.speed, p === 'swim' && !gliding ? swimSpeed(Math.hypot(waterVel.x, waterVel.y), zone) : 1, 1.5, dt);
      } else {
        // ---- on a tip (or waiting to leave one, or off the side)
        const at = placeFor(flight ? flight.origin : p);
        cur.x = at.x;
        cur.y = at.y;
        cur.h = at.h;
        cur.opacity = at.opacity;
        springStep(roll, nearestAngle(at.roll, roll.pos), 0, 8, 1, dt);
        m.speed = 1;
      }
      cur.roll = roll.pos;

      // how deep: down through the layers, back up the steps
      let depth = 0;
      if (p === 'swim') {
        const bottom = zones[3]!.getBoundingClientRect().bottom;
        depth = a.top <= line ? 1 - clamp01((line - a.top) / a.height) : clamp01((cur.y - s.bottom) / Math.max(1, bottom - s.bottom));
      }
      m.depth = approach(m.depth, depth, 3, dt);
      m.roll = cur.roll;

      // breathing out under water: a little trail from the beak, quicker while he swims hard
      const under = cur.y > s.bottom + cur.h * 0.2 && cur.opacity > 0.5 && (p === 'swim' || mode === 'flight');
      if (under && now >= nextBubble) {
        const beak = { x: cur.x - Math.sin(cur.roll) * cur.h * 0.4, y: cur.y - Math.cos(cur.roll) * cur.h * 0.4 };
        blow(beak.x, beak.y, cur.h, Math.random() < 0.35 ? 2 : 1);
        const busy = Math.min(1, Math.abs(drift) / 600);
        nextBubble = now + (520 - 300 * busy) * (0.6 + Math.random() * 0.8);
      }
      for (let i = bubbles.length - 1; i >= 0; i--) {
        const b = bubbles[i];
        b.age += dt;
        b.y -= b.vy * dt;
        const sy2 = b.y - y;
        // gone at the surface (above it, the hero's water ends) or at the end of its life
        if (b.age >= b.life || sy2 < s.bottom + b.r) {
          b.el.remove();
          bubbles.splice(i, 1);
          continue;
        }
        const wob = Math.sin(b.age * 5 + b.phase) * (2 + b.r * 0.4);
        const fade = Math.min(1, b.age / 0.15) * Math.min(1, (b.life - b.age) / 0.5);
        const grow = 1 + b.age * 0.18;
        b.el.style.transform = `translate3d(${b.x + wob - b.r}px, ${sy2 - b.r}px, 0) scale(${grow.toFixed(3)})`;
        b.el.style.width = b.el.style.height = `${b.r * 2}px`;
        b.el.style.opacity = fade.toFixed(3);
      }

      el.style.transform = `translate3d(${cur.x - SIZE / 2}px, ${cur.y - SIZE / 2}px, 0) scale(${cur.h / BASE_H})`;
      el.style.opacity = cur.opacity.toFixed(3);
      const visible = cur.opacity > 0.01 && cur.x < vw + SIZE && cur.y > -SIZE && cur.y < vh + SIZE;
      if (visible !== shown) {
        shown = visible;
        setActive(visible);
      }
    };
    raf = requestAnimationFrame(frame);

    return () => {
      root?.classList.remove('dv-behind');
      cancelAnimationFrame(raf);
      splashes.forEach((s) => s.remove());
      bubbles.forEach((b) => b.el.remove());
    };
  }, [allowed]);

  if (!allowed) return null;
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
