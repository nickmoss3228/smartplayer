import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { LuMoon, LuSun } from 'react-icons/lu';
import type { Pt } from '../Room/roomLayout';
import { clampToPolygon, floorToPicture, inRect, insidePolygon, pictureToFloor, worldToPicture, type Floor } from '../Room/roomGeometry';
import Furniture, { type FurnitureLight } from './Furniture';
import Armchair, { ARMCHAIR_SEAT_Y, type V3 } from './Armchair';
import { ARMCHAIR_SCALE, ARMCHAIR_TURN, armchairToRoom, FURNITURE_BOX, furnitureFilter } from './furnitureBox';
import PenguinPuppet, { LIVE_DEFAULT, type PuppetAction, type PuppetFace, type PuppetLive } from './PenguinPuppet';
import { PROTO, type ProtoFurniture, type ProtoSpot } from './roomProto';
import RoomFx from './RoomFx';

/**
 * The 2D test: the painted room with the 2D puppet penguin living in it.
 *
 * The painting is the stage, its full height on screen; on a phone it scrolls
 * sideways and follows him. He stands on its floor (the floor maths of
 * Room/roomGeometry, calibrated for this picture), so he shrinks as he walks
 * away, and he is drawn in front of or behind the furniture by depth.
 * Tap the floor: he walks there, around the furniture. Tap a chair: he hops up
 * and sits. Tap the fireplace: he sits by the fire. Tap the window: he looks
 * out. Tap him: a happy jump. Left alone he potters about.
 *
 * Light, at night: the fire warms the side of him facing it and flickers on
 * him; the further he is from it the darker he gets and the deeper the far
 * side's shadow; near the window the moonlight rims him; his shadow falls away
 * from the fire. In the morning (the button in the corner) the room is the
 * daylit painting, the fire is out and the light comes in at the window: white,
 * from high up, brighter the nearer the window, every shadow falling away from
 * it. The switch fades over TURN seconds, the light on him with it.
 */

const { camera: CAM, aspect: ASPECT } = PROTO;
const toFloor = (p: Pt) => pictureToFloor(CAM, ASPECT, p) as Floor;
const WALK = PROTO.walk.map(toFloor);
const FIRE = toFloor(PROTO.fire);
const MOON = toFloor(PROTO.spots[1].stand);
/** The morning sun: behind the window, high up (penguin heights). */
const SUN = (() => {
  const w = toFloor(PROTO.sun);
  return { x: w.x, z: w.z - 1.2 };
})();
const SUN_H = 2.6;
/** How long night turns to morning and back, seconds. */
const TURN = 1.4;
const TIME_KEY = 'malako.room2d.time';
/** The night painting is very dark: lifted, so the room reads at a glance. */
const NIGHT_LIFT = 'brightness(1.35) saturate(1.08)';
/** How high the fire's light sits above the floor, in penguin heights. */
const FIRE_H = 0.3;
/** Dark at the object's foot, fading out along the shadow's length. */
const SHADOW_BG = 'linear-gradient(to right, rgba(10,5,8,1), rgba(10,5,8,.7) 30%, rgba(10,5,8,.3) 70%, rgba(10,5,8,0))';
/** By day the shadows are the cool blue-grey of the painting's own. */
const SHADOW_DAY = 'linear-gradient(to right, rgba(28,34,58,.85), rgba(28,34,58,.55) 35%, rgba(28,34,58,.2) 75%, rgba(28,34,58,0))';

/**
 * A shadow cast on the floor away from the fire, from an object standing at
 * `at` (`half` its half-width). The fire is a small, low light, so the shadow
 * starts at the object's foot as wide as the object, then widens as it runs
 * away (the rays spread from one point) and fades: long and faint far from
 * the fire, short and dark near it, laid on the floor in the painting's
 * perspective. It is a 100 x 100 box centred on (0, 0) whose x runs along the
 * shadow (-50 at the foot) and y across it; `transform` places it and `clip`
 * cuts the widening wedge out of it.
 */
function castShadow(at: Floor, half: number, size: { w: number; h: number }, by: 'fire' | 'sun' = 'fire') {
  const src = by === 'fire' ? FIRE : SUN;
  const dx = at.x - src.x;
  const dz = at.z - src.z;
  const d = Math.hypot(dx, dz) || 1;
  const ax = dx / d;
  const az = dz / d;
  // the sun is high and far: a shorter shadow, its sides all but parallel
  const len = by === 'fire' ? Math.min(2.2, 0.5 + 0.45 * d) : 0.85;
  const start = -0.12; // begins just behind the foot, where his own body hides it
  const farHalf = by === 'fire' ? (half * (d + start + len)) / Math.max(0.3, d + start) : half * 1.08;
  const P = (x: number, z: number) => {
    const [u, v] = floorToPicture(CAM, ASPECT, { x, z });
    return [u * size.w, v * size.h];
  };
  const c = { x: at.x + ax * (start + len / 2), z: at.z + az * (start + len / 2) };
  const pc = P(c.x, c.z);
  const pa = P(c.x + (ax * len) / 2, c.z + (az * len) / 2);
  const pb = P(c.x - az * farHalf, c.z + ax * farHalf);
  const m = [(pa[0] - pc[0]) / 50, (pa[1] - pc[1]) / 50, (pb[0] - pc[0]) / 50, (pb[1] - pc[1]) / 50, pc[0], pc[1]];
  const inset = (50 * (1 - half / farHalf)).toFixed(1);
  return {
    transform: `matrix(${m.map((n) => n.toFixed(3)).join(',')})`,
    clip: `polygon(0% ${inset}%, 100% 0%, 100% 100%, 0% ${100 - +inset}%)`,
    strength: by === 'fire' ? clamp01(1.25 - d / 2.6) : 0.55,
  };
}
/** The cast shadow's look: the wedge, blurred so its edges are soft (the penumbra). */
const shadowBox = { left: -50, top: -50, width: 100, height: 100, filter: 'blur(3px)' } as const;
/** The puppet's height in its own units, brow to sole, and its viewBox. */
const PUPPET_H = 251;
const VB = { x: -110, y: -268, w: 220, h: 280 };
/** Penguin heights a second. */
const SPEED = 0.62;
const HOP = 0.5;
/** How far he keeps from furniture (about half his width). */
const PAD = 0.3;
const pick = <T,>(xs: readonly T[]) => xs[Math.floor(Math.random() * xs.length)];
const clamp01 = (x: number) => Math.max(0, Math.min(1, x));

// ── the light at a spot on the floor ──
const warmAt = (p: Floor) => clamp01(1.3 - Math.hypot(p.x - FIRE.x, p.z - FIRE.z) / 2);
const darkAt = (p: Floor) => clamp01((Math.hypot(p.x - FIRE.x, p.z - FIRE.z) - 0.9) / 3);
const coolAt = (p: Floor) => clamp01(1 - Math.hypot(p.x - MOON.x, p.z - MOON.z) / 1.6);
/** By day: how much of the window's light reaches a spot (the room is light all over). */
const sunAt = (p: Floor) => clamp01(1 - Math.hypot(p.x - SUN.x, p.z - SUN.z) / 5);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** The light at a spot, from night (day 0) to morning (day 1). */
function lightAt(p: Floor, day: number) {
  const s = sunAt(p);
  return {
    warm: lerp(warmAt(p), 0.3 + 0.4 * s, day),
    dark: lerp(darkAt(p), 0.12 * (1 - s), day),
    cool: lerp(coolAt(p), 0.25 + 0.45 * s, day),
  };
}

/** The furniture's light: which side it comes from, and how bright. */
function pieceLight(f: ProtoFurniture, mid: Floor, day: number): FurnitureLight {
  const l = lightAt(mid, day);
  const src = day < 0.5 ? FIRE : SUN;
  return { side: src.x < mid.x ? -1 : 1, warm: l.warm, dark: l.dark, lamp: f.lamp && day < 0.5 };
}

// ── the furniture on the floor ──
interface Piece {
  f: ProtoFurniture;
  front: Floor;
  seat: Floor;
  from: Floor;
  /** Its footprint, grown by PAD: x0..x1, z0 (back) .. z1 (front). */
  keep: { x0: number; x1: number; z0: number; z1: number };
  /** Picture v of its front edge: what depth-sorts it. */
  v: number;
  /** The armchair's near arm: drawn in front of him when he sits in it (its own depth). */
  vFront?: number;
  /** Its middle on the floor, where its light is taken. */
  mid: Floor;
}
const PIECES: Piece[] = PROTO.furniture.map((f) => {
  const front = toFloor(f.front);
  if (f.kind === 'armchair') {
    // turned toward the fire: its seat, hop-up spot and footprint follow the turn
    const at = (x: number, z: number) => {
      const o = armchairToRoom(x, z);
      return { x: front.x + o.x, z: front.z + o.z };
    };
    const corners = [at(-48, 0), at(48, 0), at(48, -84), at(-48, -84)];
    const mid = at(0, -40);
    return {
      f: { ...f, seat: (ARMCHAIR_SEAT_Y * ARMCHAIR_SCALE) / 100 }, // he sits on its cushion
      front,
      seat: at(12, -24), // toward the far arm, so his feet hang clear of the near one
      from: at(0, 44),
      keep: {
        x0: Math.min(...corners.map((c) => c.x)) - PAD,
        x1: Math.max(...corners.map((c) => c.x)) + PAD,
        z0: Math.min(...corners.map((c) => c.z)) - PAD,
        z1: Math.max(...corners.map((c) => c.z)) + PAD * 0.5,
      },
      v: floorToPicture(CAM, ASPECT, front)[1],
      vFront: floorToPicture(CAM, ASPECT, at(-48, -10))[1],
      mid,
    };
  }
  const mid = { x: front.x, z: front.z - f.depth / 2 };
  return {
    f,
    front,
    seat: { x: front.x, z: front.z - f.sitBack },
    from: { x: front.x + f.from[0], z: front.z + f.from[1] },
    keep: { x0: front.x - f.width / 2 - PAD, x1: front.x + f.width / 2 + PAD, z0: front.z - f.depth - PAD, z1: front.z + PAD },
    v: floorToPicture(CAM, ASPECT, front)[1],
    mid,
  };
});
/** What he can sit on (not the tree). */
const SEATS = PIECES.map((pc, i) => (pc.f.kind === 'tree' ? -1 : i)).filter((i) => i >= 0);
const TREE = PIECES.findIndex((pc) => pc.f.kind === 'tree');

const inside = (k: Piece['keep'], p: Floor, e = 0) => p.x > k.x0 + e && p.x < k.x1 - e && p.z > k.z0 + e && p.z < k.z1 - e;

/** Does the segment a-b cross the box (shrunk a hair, so walking along its edge is fine)? */
function crosses(k: Piece['keep'], a: Floor, b: Floor) {
  const e = 0.01;
  let t0 = 0;
  let t1 = 1;
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const edges: [number, number][] = [
    [-dx, a.x - (k.x0 + e)],
    [dx, k.x1 - e - a.x],
    [-dz, a.z - (k.z0 + e)],
    [dz, k.z1 - e - a.z],
  ];
  for (const [p, q] of edges) {
    if (p === 0) {
      if (q < 0) return false;
    } else {
      const r = q / p;
      if (p < 0) t0 = Math.max(t0, r);
      else t1 = Math.min(t1, r);
      if (t0 > t1) return false;
    }
  }
  return true;
}

/** A point he can stand on: on the visible floor, outside the furniture. */
function standable(p: Floor) {
  const [u, v] = floorToPicture(CAM, ASPECT, p);
  return u > 0.02 && u < 0.98 && v > 0.79 && v < 0.97 && !PIECES.some((pc) => inside(pc.keep, p));
}

/** Push a point out of any furniture, to the nearest free side. */
function outOfFurniture(p: Floor): Floor {
  for (const pc of PIECES) {
    const k = pc.keep;
    if (!inside(k, p)) continue;
    const opts: Floor[] = [
      { x: k.x0 - 0.02, z: p.z },
      { x: k.x1 + 0.02, z: p.z },
      { x: p.x, z: k.z1 + 0.02 },
    ].filter(standable);
    if (opts.length) return opts.sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[0];
  }
  return p;
}

/** The shortest way from a to b around the furniture: through the corners of their footprints. */
function route(a: Floor, b: Floor): Floor[] {
  const clear = (p: Floor, q: Floor) => !PIECES.some((pc) => crosses(pc.keep, p, q));
  if (clear(a, b)) return [b];
  const corners = PIECES.flatMap(({ keep: k }) => [
    { x: k.x0 - 0.02, z: k.z0 - 0.02 },
    { x: k.x1 + 0.02, z: k.z0 - 0.02 },
    { x: k.x0 - 0.02, z: k.z1 + 0.02 },
    { x: k.x1 + 0.02, z: k.z1 + 0.02 },
  ]).filter(standable);
  const nodes = [a, ...corners, b];
  const dist = nodes.map(() => Infinity);
  const prev = nodes.map(() => -1);
  const done = nodes.map(() => false);
  dist[0] = 0;
  for (;;) {
    let i = -1;
    nodes.forEach((_, j) => {
      if (!done[j] && dist[j] < Infinity && (i < 0 || dist[j] < dist[i])) i = j;
    });
    if (i < 0 || i === nodes.length - 1) break;
    done[i] = true;
    nodes.forEach((n, j) => {
      if (done[j] || !clear(nodes[i], n)) return;
      const d = dist[i] + Math.hypot(n.x - nodes[i].x, n.z - nodes[i].z);
      if (d < dist[j]) {
        dist[j] = d;
        prev[j] = i;
      }
    });
  }
  if (prev[nodes.length - 1] < 0) return [b]; // no way round: just go
  const path: Floor[] = [];
  for (let j = nodes.length - 1; j > 0; j = prev[j]) path.unshift(nodes[j]);
  return path;
}

function wanderSpot(from: Floor): Floor {
  const xs = WALK.map((p) => p.x);
  const zs = WALK.map((p) => p.z);
  for (let i = 0; i < 60; i++) {
    const q = {
      x: Math.min(...xs) + Math.random() * (Math.max(...xs) - Math.min(...xs)),
      z: Math.min(...zs) + Math.random() * (Math.max(...zs) - Math.min(...zs)),
    };
    if (insidePolygon(WALK, q) && standable(q) && Math.hypot(q.x - from.x, q.z - from.z) > 0.7) return q;
  }
  return from;
}

type Then = { kind: 'stand' } | { kind: 'floorSit' } | { kind: 'look' } | { kind: 'admire' } | { kind: 'seat'; piece: number };

function readTime(): boolean {
  try {
    return localStorage.getItem(TIME_KEY) !== 'morning';
  } catch {
    return true;
  }
}
type Hop = { from: Floor; fromH: number; to: Floor; toH: number; t: number; up: boolean };

export default function Room2DScene() {
  const { t } = useTranslation();
  const box = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const holder = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const [pose, setPose] = useState<{ action: PuppetAction; face: PuppetFace; n: number }>({ action: 'idle', face: 'neutral', n: 0 });
  const live = useRef<PuppetLive>({ ...LIVE_DEFAULT });
  const shadow = useRef<HTMLDivElement>(null);
  const shadowSun = useRef<HTMLDivElement>(null);
  // night or morning: the button's choice, and the light on him easing toward it (0 night, 1 morning)
  const [night, setNight] = useState(readTime);
  const day = useRef(night ? 0 : 1);
  const [fxOn, setFxOn] = useState(night);
  const nightRef = useRef(night);
  nightRef.current = night;
  const reduced = useMemo(() => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false, []);

  const m = useRef({
    pos: toFloor(PROTO.home),
    h: 0,
    path: [] as Floor[],
    then: { kind: 'stand' } as Then,
    /** After hopping down, go here. */
    next: null as { to: Floor; then: Then } | null,
    phase: 'stand' as 'stand' | 'walk' | 'act' | 'sit' | 'hop',
    hop: null as Hop | null,
    /** The furniture he is on (or hopping onto), by index. */
    on: -1,
    idle: 4,
    follow: true,
  });

  const act = useCallback((action: PuppetAction, face: PuppetFace = 'neutral') => {
    setPose((p) => ({ action, face, n: p.n + 1 }));
  }, []);

  const go = useCallback(
    (to: Floor, then: Then) => {
      const s = m.current;
      s.idle = 6 + Math.random() * 6;
      s.follow = true;
      if (s.on >= 0 && s.phase !== 'hop') {
        // first, down off the chair
        const pc = PIECES[s.on];
        s.next = { to, then };
        s.hop = { from: { ...s.pos }, fromH: s.h, to: pc.from, toH: 0, t: 0, up: false };
        s.phase = 'hop';
        act('idle', 'happy');
        return;
      }
      if (s.phase === 'hop') {
        s.next = { to, then };
        return;
      }
      s.path = route(s.pos, to);
      s.then = then;
      s.phase = 'walk';
      act('walk');
    },
    [act],
  );

  const goSit = useCallback((i: number) => go(PIECES[i].from, { kind: 'seat', piece: i }), [go]);
  /** Tap a piece: sit in a chair, stand and look at the tree. */
  const goTo = useCallback((i: number) => (PIECES[i].f.kind === 'tree' ? go(PIECES[i].from, { kind: 'admire' }) : goSit(i)), [go, goSit]);

  // the switch: remember it; the night's animations run until the morning has faded in
  useEffect(() => {
    try {
      localStorage.setItem(TIME_KEY, night ? 'night' : 'morning');
    } catch {
      /* private mode: just not remembered */
    }
    if (night) {
      setFxOn(true);
      return;
    }
    const id = window.setTimeout(() => setFxOn(false), TURN * 1000 + 100);
    return () => window.clearTimeout(id);
  }, [night]);

  // the painting fills the height; wider than the screen, it scrolls sideways
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const fit = () => setSize({ w: Math.round(el.clientHeight * ASPECT), h: el.clientHeight });
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // start with him in the middle of the screen
  useEffect(() => {
    const el = box.current;
    if (!el || !size) return;
    el.scrollLeft = PROTO.home[0] * size.w - el.clientWidth / 2;
  }, [size]);

  // the loop: move him, size him for his depth, light him, follow him
  useEffect(() => {
    if (!size) return;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const T = now / 1000;
      const s = m.current;
      let lean = 0;
      let headX = 0; // where he is heading, for the puppet's view (front, profile, back)
      let headZ = 0;
      let lift = 0; // the hop's arc

      if (s.phase === 'walk') {
        const to = s.path[0];
        const dx = to.x - s.pos.x;
        const dz = to.z - s.pos.z;
        const d = Math.hypot(dx, dz);
        const step = SPEED * dt;
        if (d > step) {
          s.pos = { x: s.pos.x + (dx / d) * step, z: s.pos.z + (dz / d) * step };
          lean = Math.max(-1, Math.min(1, dx / Math.max(0.05, Math.abs(dz) + Math.abs(dx))));
          headX = dx / d;
          headZ = dz / d;
        } else {
          s.pos = { ...to };
          s.path.shift();
          if (!s.path.length) {
            const th = s.then;
            if (th.kind === 'seat') {
              const pc = PIECES[th.piece];
              s.on = th.piece;
              s.hop = { from: { ...s.pos }, fromH: 0, to: pc.seat, toH: pc.f.seat, t: 0, up: true };
              s.phase = 'hop';
              act('idle', 'happy');
            } else if (th.kind === 'floorSit') {
              s.phase = 'sit';
              s.idle = 10 + Math.random() * 8;
              act('sit', 'happy');
            } else if (th.kind === 'look') {
              s.phase = 'act';
              act('look', 'surprised');
            } else if (th.kind === 'admire') {
              s.phase = 'act';
              act('look', 'happy');
            } else {
              s.phase = 'stand';
              act('idle');
            }
          }
        }
      } else if (s.phase === 'hop' && s.hop) {
        const hp = s.hop;
        hp.t = Math.min(1, hp.t + dt / HOP);
        const q = hp.t * hp.t * (3 - 2 * hp.t);
        s.pos = { x: hp.from.x + (hp.to.x - hp.from.x) * q, z: hp.from.z + (hp.to.z - hp.from.z) * q };
        s.h = hp.fromH + (hp.toH - hp.fromH) * q;
        lift = Math.sin(hp.t * Math.PI) * 0.22;
        lean = Math.sign(hp.to.x - hp.from.x) * Math.sin(hp.t * Math.PI) * 0.6;
        if (hp.t >= 1) {
          s.hop = null;
          if (hp.up) {
            s.phase = 'sit';
            s.idle = 10 + Math.random() * 10;
            act('sit', 'happy');
          } else {
            s.on = -1;
            s.h = 0;
            s.phase = 'stand';
            const nx = s.next;
            s.next = null;
            if (nx) go(nx.to, nx.then);
            else act('idle');
          }
        }
      }

      // left alone, he finds something to do
      if (!reduced && (s.phase === 'stand' || s.phase === 'sit')) {
        s.idle -= dt;
        if (s.idle <= 0) {
          const r = Math.random();
          if (s.phase === 'sit' || r < 0.35) go(wanderSpot(s.pos), { kind: 'stand' });
          else if (r < 0.47) go(toFloor(PROTO.spots[0].stand), { kind: 'floorSit' });
          else if (r < 0.62) goSit(pick(SEATS));
          else if (r < 0.7 && TREE >= 0) go(PIECES[TREE].from, { kind: 'admire' });
          else {
            s.phase = 'act';
            act(pick(['wave', 'drink', 'look'] as const), 'neutral');
          }
          s.idle = 6 + Math.random() * 6;
        }
      }

      // where he is in the picture, and how tall (up on a chair: from the seat)
      const [u, vFloor] = floorToPicture(CAM, ASPECT, s.pos);
      const feet = worldToPicture(CAM, ASPECT, s.pos.x, s.h + lift, s.pos.z)[1];
      const top = worldToPicture(CAM, ASPECT, s.pos.x, s.h + lift + 1, s.pos.z)[1];
      const k = ((feet - top) * size.h) / PUPPET_H;
      const L = live.current;
      // night or morning, easing toward the button's choice over about TURN seconds
      const want = nightRef.current ? 0 : 1;
      const dd = want - day.current;
      day.current = Math.abs(dd) < 0.002 ? want : day.current + dd * Math.min(1, (dt * 3.2) / TURN);
      const D = day.current;
      // the light where he is: the fire (flickering) or the window, the room's dark, the moon's or the day's rim
      const flick = lerp(0.86 + 0.08 * Math.sin(T * 9.1) + 0.06 * Math.sin(T * 23.3 + 1.3), 1, D);
      const here = lightAt(s.pos, D);
      L.warm = here.warm * flick;
      L.dark = here.dark;
      L.cool = here.cool;
      L.coolSide = (D < 0.5 ? MOON.x : SUN.x) > s.pos.x ? 1 : -1;
      L.day = D;
      L.perched = s.on >= 0 && s.phase === 'sit' ? 1 : 0;
      // toward the light from the middle of his body: the fire is low (up on a chair he is above
      // it), the sun high in the window; between the two, the way the light turns
      const mid = s.h + lift + 0.45;
      const toLight = (x: number, y: number, z: number) => {
        const l = Math.hypot(x, y, z) || 1;
        return [x / l, y / l, z / l];
      };
      const f = toLight(FIRE.x - s.pos.x, FIRE_H - mid, FIRE.z - s.pos.z);
      const g = toLight(SUN.x - s.pos.x, SUN_H - mid, SUN.z - s.pos.z);
      const k3 = toLight(lerp(f[0], g[0], D), lerp(f[1], g[1], D), lerp(f[2], g[2], D));
      L.lx = k3[0];
      L.ly = k3[1];
      L.lz = k3[2];
      // his shadow on the floor, away from the fire and away from the window, each as strong as
      // its light (on a chair, the chair's shadow does it)
      const lay = (el: HTMLDivElement | null, by: 'fire' | 'sun', share: number) => {
        if (!el) return;
        const c = castShadow(s.pos, 0.3, size, by);
        el.style.transform = c.transform;
        (el.firstChild as HTMLElement).style.clipPath = c.clip;
        el.style.opacity = s.on >= 0 || share < 0.01 ? '0' : ((0.45 + 0.5 * c.strength) * share * (1 - Math.min(1, lift * 3))).toFixed(3);
        el.style.zIndex = String(Math.round(vFloor * 1000) - 1);
      };
      lay(shadow.current, 'fire', 1 - D);
      lay(shadowSun.current, 'sun', D);
      // sitting in a chair that is turned, he turns with it
      if (s.on >= 0 && s.phase === 'sit') lean = PIECES[s.on].f.turn ?? 0;
      L.lean += (lean - L.lean) * Math.min(1, dt * 8);
      L.hx = (L.hx ?? 0) + (headX - (L.hx ?? 0)) * Math.min(1, dt * 8);
      L.hz = (L.hz ?? 0) + (headZ - (L.hz ?? 0)) * Math.min(1, dt * 8);
      const el = holder.current;
      if (el) {
        el.style.width = `${VB.w * k}px`;
        el.style.height = `${VB.h * k}px`;
        el.style.transform = `translate(${u * size.w + VB.x * k}px, ${feet * size.h + VB.y * k}px)`;
        // in front of what is behind him: up on a chair, just in front of that chair
        el.style.zIndex = String(s.on >= 0 ? Math.round(PIECES[s.on].v * 1000) + 1 : Math.round(vFloor * 1000));
        const b = 1.02 - 0.3 * L.dark + 0.12 * L.warm + 0.04 * D;
        el.style.filter = `brightness(${b.toFixed(3)}) saturate(${(0.95 - 0.15 * L.dark).toFixed(3)})`;
      }

      // keep him on screen while he walks
      const bx = box.current;
      if (bx && s.follow && bx.scrollWidth > bx.clientWidth) {
        const want = u * size.w - bx.clientWidth / 2;
        const off = want - bx.scrollLeft;
        // walking: catch up when he nears the edge; standing or sitting: settle him in the middle
        const moving = s.phase === 'walk' || s.phase === 'hop';
        if (!moving || Math.abs(off) > bx.clientWidth * 0.18) bx.scrollLeft += off * Math.min(1, dt * (moving ? 3 : 2));
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [size, act, go, goSit, reduced]);

  const onActionEnd = useCallback(
    (a: PuppetAction) => {
      const s = m.current;
      if (s.phase === 'act' || (a === 'jump' && s.phase !== 'walk' && s.phase !== 'hop')) {
        s.phase = 'stand';
        s.idle = 5 + Math.random() * 5;
        act('idle');
      }
    },
    [act],
  );

  // a tap on the room: a spot (the fire, the window) or the floor
  const onStageClick = (e: React.MouseEvent) => {
    const r = stage.current?.getBoundingClientRect();
    if (!r) return;
    const p: Pt = [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height];
    const spot: ProtoSpot | undefined = PROTO.spots.find((sp) => inRect(p, sp.hotspot));
    if (spot) return go(toFloor(spot.stand), { kind: spot.id === 'fire' ? 'floorSit' : 'look' });
    const f = pictureToFloor(CAM, ASPECT, [p[0], Math.max(p[1], CAM.horizon + 0.17)]);
    if (f) go(outOfFurniture(clampToPolygon(WALK, f)), { kind: 'stand' });
  };

  const onPenguinClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    const s = m.current;
    if (s.phase !== 'stand' && s.phase !== 'act') return;
    s.phase = 'act';
    act('jump', 'happy');
  };

  // stop following once the learner scrolls the room themselves
  const onUserScroll = () => {
    m.current.follow = false;
  };

  const { glow } = PROTO;
  const D = night ? 0 : 1; // where the light is heading; CSS fades the room there over TURN
  const fade = `opacity ${TURN}s ease-in-out`;
  return (
    <div className="absolute inset-0">
      <div
        ref={box}
        className="absolute inset-0 overflow-x-auto overflow-y-hidden bg-[#1a0f09] [scrollbar-width:none]"
        onWheel={onUserScroll}
        onTouchStart={onUserScroll}
      >
        <style>{`
@keyframes r2-flicker { 0%,100% { opacity: .8 } 21% { opacity: 1 } 43% { opacity: .68 } 66% { opacity: .95 } 84% { opacity: .75 } }
@keyframes r2-lamp { 0%,100% { opacity: .75 } 50% { opacity: .9 } }
@media (prefers-reduced-motion: reduce) { .r2-anim { animation: none !important } }
`}</style>
        {size && (
          <div
            ref={stage}
            className="relative isolate select-none overflow-hidden"
            style={{ width: size.w, height: size.h, cursor: 'pointer' }}
            onClick={onStageClick}
          >
            {/* the morning painting underneath; the night one over it, fading out at daybreak,
                with everything that belongs to the night: the fire and its glow, the lamp, the snow */}
            <img src={PROTO.imageMorning} alt="" draggable={false} className="absolute inset-0 h-full w-full" />
            <div className="pointer-events-none absolute inset-0" style={{ opacity: 1 - D, transition: fade, filter: NIGHT_LIFT }}>
              <img src={PROTO.image} alt="" draggable={false} className="absolute inset-0 h-full w-full" />
              <RoomFx on={!reduced && fxOn} />
              <div
                className="r2-anim pointer-events-none absolute inset-0 mix-blend-screen"
                style={{
                  background: `radial-gradient(ellipse 30% 42% at ${glow.at[0] * 100}% ${glow.at[1] * 100}%, rgba(${glow.color}, .42), rgba(${glow.color}, .12) 55%, rgba(${glow.color}, 0) 100%)`,
                  animation: 'r2-flicker 1.6s ease-in-out infinite',
                }}
              />
              {PROTO.lamps.map(([lu, lv], i) => (
                <div
                  key={i}
                  className="r2-anim pointer-events-none absolute inset-0 mix-blend-screen"
                  style={{
                    background: `radial-gradient(circle at ${lu * 100}% ${lv * 100}%, rgba(255, 200, 120, .28), rgba(255, 200, 120, 0) 9%)`,
                    animation: `r2-lamp ${3 + i}s ease-in-out infinite`,
                  }}
                />
              ))}
            </div>
            {/* the furniture, sized for its depth; it sorts with him by its front edge */}
            {PIECES.map((pc, i) => {
              if (pc.f.kind === 'armchair') return null; // drawn through the camera, below
              const b = FURNITURE_BOX[pc.f.kind];
              const [u, v] = pc.f.front;
              const top = worldToPicture(CAM, ASPECT, pc.front.x, 1, pc.front.z)[1];
              const k = ((v - top) * size.h) / 100; // px per unit (100 = a penguin height)
              const light = pieceLight(pc.f, pc.mid, D);
              return (
                <div
                  key={pc.f.id}
                  className="pointer-events-none absolute left-0 top-0"
                  style={{
                    width: b.w * k,
                    height: b.h * k,
                    transform: `translate(${u * size.w + b.x * k}px, ${v * size.h + b.y * k}px)`,
                    zIndex: Math.round(pc.v * 1000),
                  }}
                  onClick={(e) => {
                    e.stopPropagation();
                    goTo(i);
                  }}
                >
                  <Furniture
                    kind={pc.f.kind}
                    light={light}
                    night={1 - D}
                    onTap={() => undefined}
                    className="h-full w-full"
                    style={{ transition: `filter ${TURN}s ease-in-out` }}
                  />
                </div>
              );
            })}
            {/* the armchair, drawn through the room's own camera; its near wing and arm are a
                layer of their own, in front of him when he sits in it */}
            {PIECES.map((pc, i) => {
              if (pc.f.kind !== 'armchair') return null;
              const light = pieceLight(pc.f, pc.mid, D);
              const proj = (p: V3): [number, number] => {
                const o = armchairToRoom(p[0], p[2]);
                const [u, v] = worldToPicture(CAM, ASPECT, pc.front.x + o.x, (p[1] * ARMCHAIR_SCALE) / 100, pc.front.z + o.z);
                return [u * size.w, v * size.h];
              };
              const tap = (e: { stopPropagation(): void }) => {
                e.stopPropagation();
                goTo(i);
              };
              const layer = (part: 'main' | 'front', z: number) => (
                <div
                  key={`${part}-${pc.f.id}`}
                  className="pointer-events-none absolute left-0 top-0"
                  style={{ width: size.w, height: size.h, zIndex: z, filter: furnitureFilter(light), transition: `filter ${TURN}s ease-in-out` }}
                >
                  <Armchair light={light} part={part} proj={proj} turn={ARMCHAIR_TURN} width={size.w} height={size.h} onTap={tap} />
                </div>
              );
              return [layer('main', Math.round(pc.v * 1000)), layer('front', Math.max(Math.round(pc.v * 1000) + 2, Math.round((pc.vFront ?? 0) * 1000)))];
            })}
            {/* the furniture's shadows on the floor, just under each piece: away from the fire at
                night, away from the window by day, cross-fading with the light */}
            {(['fire', 'sun'] as const).flatMap((by) =>
              PIECES.map((pc) => {
                const c = castShadow({ x: pc.front.x, z: pc.front.z - pc.f.depth / 2 }, pc.f.width / 2, size, by);
                const share = by === 'fire' ? 1 - D : D;
                return (
                  <div
                    key={`sh-${by}-${pc.f.id}`}
                    className="pointer-events-none absolute"
                    style={{ ...shadowBox, transform: c.transform, opacity: (0.45 + 0.5 * c.strength) * share, transition: fade, zIndex: Math.round(pc.v * 1000) - 1 }}
                  >
                    <div className="absolute inset-0" style={{ background: by === 'fire' ? SHADOW_BG : SHADOW_DAY, clipPath: c.clip }} />
                  </div>
                );
              }),
            )}
            <div ref={shadow} className="pointer-events-none absolute" style={{ ...shadowBox, opacity: 0 }}>
              <div className="absolute inset-0" style={{ background: SHADOW_BG }} />
            </div>
            <div ref={shadowSun} className="pointer-events-none absolute" style={{ ...shadowBox, opacity: 0 }}>
              <div className="absolute inset-0" style={{ background: SHADOW_DAY }} />
            </div>
            <div ref={holder} className="pointer-events-none absolute left-0 top-0 will-change-transform" onClick={onPenguinClick}>
              <PenguinPuppet
                action={pose.action}
                face={pose.face}
                replay={pose.n}
                live={live}
                still={reduced}
                onActionEnd={onActionEnd}
                className="h-full w-full"
              />
            </div>
            {/* the room's dark corners, over everything (lighter by day) */}
            <div
              className="pointer-events-none absolute inset-0"
              style={{
                zIndex: 5000,
                opacity: 1 - 0.65 * D,
                transition: fade,
                background: 'radial-gradient(ellipse 75% 75% at 50% 55%, rgba(0,0,0,0) 60%, rgba(12,6,20,.3) 100%)',
              }}
            />
          </div>
        )}
      </div>
      {/* night or morning */}
      <button
        type="button"
        onClick={() => setNight((n) => !n)}
        aria-label={night ? t('room.timeOfDay.toMorning') : t('room.timeOfDay.toNight')}
        title={night ? t('room.timeOfDay.toMorning') : t('room.timeOfDay.toNight')}
        className="absolute right-3 top-3 z-10 flex items-center gap-2 rounded-full bg-black/45 px-4 py-2 text-sm font-medium text-white shadow-lg backdrop-blur-md transition hover:bg-black/60"
      >
        {night ? <LuSun className="h-4 w-4" /> : <LuMoon className="h-4 w-4" />}
        {night ? t('room.timeOfDay.morning') : t('room.timeOfDay.night')}
      </button>
    </div>
  );
}
