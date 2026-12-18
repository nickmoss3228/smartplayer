import { useEffect, useRef, type ReactNode, type RefObject } from 'react';

/**
 * The penguin as a 2D cut-out puppet, drawn after the 2D design sheet
 * (assets-src/room/reference/penguin-2d-sheet.webp): an SVG in parts (body,
 * belly, flippers, feet, eyes, pupils, brows, beak, cheeks) that code moves.
 *
 * Coordinates: the origin is on the floor between his feet, up is -y; he is
 * about 240 units tall. Every frame a loop sets each part's transform from the
 * current action and the time since it started, so React never re-renders for
 * the motion. The room feeds `live` (where he faces, where the light is) the
 * same way.
 *
 * Shading: cartoon light and shadow, laid by the room's real light. Every
 * part (body, belly, flippers, eyes, beak, feet) has a hard-edged shadow side
 * away from the light and a thin bright reflex on the edge facing it; the beak,
 * the eyes and the flippers cast shadows onto his body. The light's side comes
 * from where the fire is (seen from him, turned the way he faces), and, as in a
 * cartoon, from above: the reflex runs over his head, the shadows fall below
 * and away. With the fire in front of him the shadows are slim; with it
 * behind, wider. The fire also warms the reflexes and the side facing it, and
 * the window adds a cool rim. The eyes' glints sit toward the light.
 *
 * Turning: walking a little to one side he turns three-quarters that way (the
 * face, beak and belly slide toward it, the far eye narrows, the far flipper
 * goes round the back). Walking across the room he is drawn in profile: one
 * eye, the beak pointing ahead, the near flipper on his side, the feet one in
 * front of the other, striding. Walking away he shows his back: all blue, the
 * tops of his eyes peeking over his head, the heels peeling up at each step.
 * A quick squash marks each change of view.
 */

export type PuppetAction = 'idle' | 'walk' | 'wave' | 'jump' | 'sit' | 'drink' | 'sad' | 'look';
export type PuppetFace = 'neutral' | 'happy' | 'sad' | 'surprised';

/** Played once, then `onActionEnd`; the rest loop. */
const DURATION: Partial<Record<PuppetAction, number>> = { wave: 1.8, jump: 0.9, drink: 2.6, look: 2.4 };

export interface PuppetLive {
  /** -1 .. 1: how far he is turned toward the viewer's left / right. */
  lean: number;
  /** 0..1 how much firelight reaches him (it flickers). */
  warm: number;
  /** 0..1 how far he is into the room's shadow (away from the fire). */
  dark: number;
  /** 0..1 how close he is to the window's moonlight, and which side it is on (-1 left, 1 right). */
  cool: number;
  coolSide: number;
  /** Toward the fire from the middle of his body (a unit vector): x right, y up, z toward us. */
  lx: number;
  ly: number;
  lz: number;
  /** 0 at night (the fire's orange light, the moon's blue rim), 1 in the morning (the window's
   *  white daylight for both): the colour of the light that the fields above describe. */
  day?: number;
  /** 1 when he sits up on furniture: his feet hang over the edge and swing. */
  perched?: number;
  /** Where he is heading on the floor (smoothed): x to the viewer's right, z toward the viewer. */
  hx?: number;
  hz?: number;
}

export const LIVE_DEFAULT: PuppetLive = { lean: 0, warm: 0, dark: 0, cool: 0, coolSide: 1, lx: -1, ly: 0, lz: 0 };

interface Props {
  action: PuppetAction;
  face: PuppetFace;
  /** Changing it restarts the action. */
  replay: number;
  live: RefObject<PuppetLive>;
  /** Hold still (prefers-reduced-motion). */
  still?: boolean;
  onActionEnd?: (a: PuppetAction) => void;
  className?: string;
  style?: React.CSSProperties;
}

const C = {
  body: '#2d5aa8', // a deeper, duller blue, so he belongs in the painted room
  outline: '#141414', // black borders, for a cartoon look
  belly: '#dde2ec',
  beak: '#df9a2c',
  beakDark: '#b86a0c',
  cheek: '#d48797',
  eye: '#eceff5',
  pupil: '#11204f', // a deep navy (a shade darker than the first #1b2f72)
  mouth: '#7a1f2c',
  tongue: '#ef7d93',
  foot: '#d6922a',
  glass: '#e8f3fb',
  milk: '#ffffff',
};
/** Each part's cartoon tones: its shadow side and its reflex (the bright edge facing the light). */
const TONE = {
  body: { sh: '#1c3d7a', hi: '#5b86cc' },
  belly: { sh: '#aeb7c9', hi: '#f1f3f7' },
  eye: { sh: '#bcc4d6', hi: '#f7f8fb' },
  beak: { sh: '#b96d14', hi: '#f2c46e' },
  foot: { sh: '#a9670f', hi: '#efc06c', edge: '#cf7f12' },
};
const OW = 3; // outline width
/** How far the body rides up on its feet, where the feet sit, and the shoulders (in body units). */
const LEG = 6;
const FOOT_X = 50;
const SHOULDER = -137;
const WARM = '#ffad5c';
/** The morning's light through the window, and its rim: a warm white, a cool white. */
const DAYLIGHT = '#fff1d8';
const MOON = '#a9c4ff';
const DAY_RIM = '#f2f7ff';
/** Mix two #rrggbb colours. */
function mix(a: string, b: string, t: number) {
  const ch = (c: string, i: number) => parseInt(c.slice(1 + 2 * i, 3 + 2 * i), 16);
  return `#${[0, 1, 2].map((i) => Math.round(ch(a, i) + (ch(b, i) - ch(a, i)) * t).toString(16).padStart(2, '0')).join('')}`;
}
/** Shadows one part casts on another: night blue, see-through (deep blue on his body, grey-blue on white). */
const CAST = '#0b1236';

const BODY_PATH =
  'M0 -201 C31 -201 45 -179 51 -151 C60 -112 75 -79 75 -48 C75 -20 55 -7 0 -7 C-55 -7 -75 -20 -75 -48 C-75 -79 -60 -112 -51 -151 C-45 -179 -31 -201 0 -201 Z';
// a flipper hanging from its root at (0, 0), pointing down
// after the design sheet: a broad wing growing out of the body, narrowing to a rounded point
const FLIPPER_PATH = 'M0 -4 C19 2 23 32 17 56 C14 70 6 80 -1 79 C-10 71 -17 44 -16 18 C-15 5 -9 -3 0 -4 Z';
const FLIPPER_PATH_R = 'M0 -4 C-19 2 -23 32 -17 56 C-14 70 -6 80 1 79 C10 71 17 44 16 18 C15 5 9 -3 0 -4 Z';
const ell = (cx: number, cy: number, rx: number, ry: number) =>
  `M${cx - rx} ${cy} a${rx} ${ry} 0 1 0 ${2 * rx} 0 a${rx} ${ry} 0 1 0 ${-2 * rx} 0 Z`;
const EYE = ell(0, 0, 20, 23);
// big flat feet, toes turned out: the outline, and the darker front edge (left foot; the right mirrors it)
const FOOT_L = 'M17 -21 L-24 -19 Q-45 -14 -53 -5 Q-54 7 -37 9 L13 9 Q22 8 22 -1 Z';
const FOOT_R = 'M-17 -21 L24 -19 Q45 -14 53 -5 Q54 7 37 9 L-13 9 Q-22 8 -22 -1 Z';
const FOOT_EDGE_L = 'M-53 -5 Q-54 7 -37 9 L13 9 Q22 8 22 -1 L21 -4 Q-12 0 -53 -5 Z';
const FOOT_EDGE_R = 'M53 -5 Q54 7 37 9 L-13 9 Q-22 8 -22 -1 L-21 -4 Q12 0 53 -5 Z';
// sitting, the sole faces us: a thick wedge from the narrow heel (hidden behind the body) out to
// the broad toes, pointing down and outward (left foot; the right mirrors it)
const SOLE_L = 'M-1 -32 Q13 -33 16 -21 L19 5 Q19 15 8 16 L-30 13 Q-41 11 -38 1 L-15 -24 Q-9 -32 -1 -32 Z';
const SOLE_R = 'M1 -32 Q-13 -33 -16 -21 L-19 5 Q-19 15 -8 16 L30 13 Q41 11 38 1 L15 -24 Q9 -32 1 -32 Z';
const SOLE_EDGE_L = 'M-38 1 Q-41 11 -30 13 L8 16 Q19 15 19 5 L19 2 Q-10 7 -38 1 Z';
const SOLE_EDGE_R = 'M38 1 Q41 11 30 13 L-8 16 Q-19 15 -19 5 L-19 2 Q10 7 38 1 Z';
// ── in profile, facing right (the puppet is mirrored to face left) ──
// the body: egg-shaped, the belly bulging ahead, a short tail at the back
const SIDE_BODY =
  'M2 -201 C26 -201 40 -182 44 -156 C50 -118 66 -88 66 -54 C66 -22 46 -7 6 -7 C-28 -7 -48 -12 -58 -22 L-71 -17 Q-67 -32 -57 -42 C-56 -82 -46 -120 -40 -156 C-36 -182 -22 -201 2 -201 Z';
// the white front: a crescent from under the beak down the belly
const SIDE_BELLY = 'M28 -174 C40 -162 46 -142 50 -120 C58 -94 68 -76 68 -52 C68 -22 48 -6 12 -6 C24 -30 28 -62 24 -98 C21 -128 17 -154 28 -174 Z';
const SIDE_BEAK = 'M31 -193 Q45 -195 55 -185 Q46 -176 32 -176 Z';
// a big flat foot seen from the side, toes ahead (the origin under the middle of the foot)
const SIDE_FOOT = 'M-24 -13 Q-28 -1 -19 4 L34 4 Q49 2 47 -9 Q41 -17 22 -21 L-11 -23 Q-22 -22 -24 -13 Z';
const SIDE_FOOT_EDGE = 'M-19 4 L34 4 Q49 2 47 -9 L45 -7 Q31 -1 -22 -2 Q-25 2 -19 4 Z';
// ── from behind: the heels under him, and the sole that shows as a foot peels up ──
const BACK_HEEL = 'M-21 -15 Q-24 3 -11 7 L11 7 Q24 3 21 -15 Z';
const BACK_SOLE = 'M-22 -3 Q-23 5 -11 7 L11 7 Q23 5 22 -3 Q0 1 -22 -3 Z';
const BACK_TAIL = 'M-13 -14 Q0 9 13 -14 Z';
// the white front: from under the beak, widening down to the belly
const BELLY = 'M0 -180 C13 -180 19 -167 23 -152 C32 -120 58 -102 58 -64 C58 -28 33 -13 0 -13 C-33 -13 -58 -28 -58 -64 C-58 -102 -32 -120 -23 -152 C-19 -167 -13 -180 0 -180 Z';
// after the design sheet: small and wide, with the mouth line across it; its middle comes to a
// sharp point above and below
const BEAK = 'M-15 -184 Q-7 -191 0 -197 Q7 -191 15 -184 Q7 -177 0 -170 Q-7 -177 -15 -184 Z';
const BEAK_TOP = 'M-15 -184 Q-7 -191 0 -197 Q7 -191 15 -184 Q0 -181 -15 -184 Z';

/**
 * The shaded parts. Each one's shadow is the part minus a copy of itself
 * shifted toward the light (what is left is a crescent on the far side, with a
 * hard cartoon edge); its reflex is the part minus a copy shifted away from
 * the light (a thin crescent on the lit edge). `w` is the part's width, which
 * scales the shifts; flippers turn, so their shifts are turned back by their angle.
 */
const PARTS = {
  body: { d: BODY_PATH, w: 162 },
  belly: { d: BELLY, w: 116 },
  eye: { d: EYE, w: 22 }, // a smaller shift: the eyes only get a sliver of shadow
  beak: { d: BEAK, w: 30 },
  beakTop: { d: BEAK_TOP, w: 30 },
  footL: { d: FOOT_L, w: 50 },
  soleL: { d: SOLE_L, w: 46 },
  soleR: { d: SOLE_R, w: 46 },
  footR: { d: FOOT_R, w: 50 },
  flipL: { d: FLIPPER_PATH, w: 30 },
  flipR: { d: FLIPPER_PATH_R, w: 30 },
  sideBody: { d: SIDE_BODY, w: 130 },
  sideBelly: { d: SIDE_BELLY, w: 50 },
  sideBeak: { d: SIDE_BEAK, w: 30 },
  sideFoot: { d: SIDE_FOOT, w: 56 },
  sideFlip: { d: FLIPPER_PATH, w: 30 }, // the same broad wing as on the front view
  backHeel: { d: BACK_HEEL, w: 44 },
} as const;
type PartKey = keyof typeof PARTS;
const PART_KEYS = Object.keys(PARTS) as PartKey[];
const BENT = {
  body: parseOutline(BODY_PATH),
  belly: parseOutline(BELLY),
  sideBody: parseOutline(SIDE_BODY),
  sideBelly: parseOutline(SIDE_BELLY),
};

const ease = (t: number) => t * t * (3 - 2 * t);
const clamp01 = (t: number) => Math.max(0, Math.min(1, t));

/**
 * Bending the body: each point of an outline slides sideways by `b` times the
 * square of its height above the bottom, so the bottom stays put and the head
 * swings furthest, along a smooth curve. The outlines are parsed once.
 */
const BEND_Y0 = -7;
const BEND_H = 194;
const bendAt = (b: number, y: number) => b * ((BEND_Y0 - y) / BEND_H) ** 2;
function parseOutline(d: string) {
  return d.match(/[A-Za-z]|-?\d*\.?\d+/g)!.map((t) => (/[A-Za-z]/.test(t) ? t : Number(t)));
}
function bendOutline(tokens: (string | number)[], b: number) {
  const out: string[] = [];
  let i = 0;
  while (i < tokens.length) {
    const t = tokens[i];
    if (typeof t === 'string') {
      out.push(t);
      i++;
    } else {
      const x = t;
      const y = tokens[i + 1] as number;
      out.push(`${(x + bendAt(b, y)).toFixed(1)} ${y}`);
      i += 2;
    }
  }
  return out.join(' ');
}

function set(el: SVGElement | null | undefined, attr: string, value: string) {
  if (el && el.getAttribute(attr) !== value) el.setAttribute(attr, value);
}

/**
 * One cartoon-shaded part, built from clip paths (cheap: masks cost the
 * browser an extra buffer per part per frame, and he moves every frame):
 *   the whole part in its reflex tone (warmed by the fire),
 *   then, cut to the part minus the lit-edge crescent, its shadow tone,
 *   and over that its own colour shifted toward the light, which leaves the
 *   shadow crescent showing on the far side;
 * then `children` (the pupil, a happy eye), the fire's soft glow, the
 * window's rim and the outline.
 */
/**
 * A thick eyebrow, lit like the rest of him so it reads against the dark room:
 * a black rim, a deep blue-grey middle, and a bright reflex on the edge facing
 * the light (warmed by the fire), which the loop slides toward the light.
 */
function Brow({ hiRef }: { hiRef: (el: SVGElement | null) => void }) {
  return (
    <>
      <path d="M-12 3 Q0 -6 12 3" fill="none" stroke={C.outline} strokeWidth={9.5} strokeLinecap="round" />
      <path d="M-12 3 Q0 -6 12 3" fill="none" stroke="#3b4470" strokeWidth={5.5} strokeLinecap="round" />
      <g ref={hiRef}>
        <path d="M-9 1 Q0 -5.5 9 1" fill="none" stroke="#c3d1fa" strokeWidth={2} strokeLinecap="round" opacity={0.95} />
        <path d="M-9 1 Q0 -5.5 9 1" fill="none" strokeWidth={2} strokeLinecap="round" className="pp-warm-reflex" style={{ stroke: `var(--pp-key, ${WARM})` }} />
      </g>
    </>
  );
}

function Cel({ k, fill, tone, children, stroke = OW, reflex = true }: { k: PartKey; fill: string; tone: { sh: string; hi: string }; children?: ReactNode; stroke?: number; reflex?: boolean }) {
  const href = `#pp-s-${k}`;
  return (
    <>
      <g clipPath={`url(#pp-c-${k})`}>
        <use href={href} fill={reflex ? tone.hi : fill} />
        {reflex && <use href={href} className="pp-warm-reflex" style={{ fill: `var(--pp-key, ${WARM})` }} />}
        <g clipPath={reflex ? `url(#pp-c-${k}-hi)` : undefined}>
          <use href={href} fill={tone.sh} />
          <use href={`#pp-lit-${k}`} fill={fill} />
        </g>
      </g>
      {children}
      <use href={href} fill="url(#pp-key)" />
      <use href={href} fill="url(#pp-rim)" />
      {stroke > 0 && <use href={href} fill="none" stroke={C.outline} strokeWidth={stroke} strokeLinejoin="round" />}
    </>
  );
}

export default function PenguinPuppet({ action, face, replay, live, still = false, onActionEnd, className, style }: Props) {
  const r = useRef<Record<string, SVGElement | null>>({});
  const ref = (k: string) => (el: SVGElement | null) => {
    r.current[k] = el;
  };
  const state = useRef({ action, face, start: performance.now(), ended: false, blinkAt: 2, lookX: 0, lookY: 0, lookAt: 3, lean: 0, last: performance.now(), turnKick: 0, sitBlend: 0, perch: 0, bend: 0, bendV: 0, bentAt: NaN, recline: 0, sitFor: 0, view: 'front' as 'front' | 'side' | 'back', sd: 1 });
  const endRef = useRef(onActionEnd);
  endRef.current = onActionEnd;

  useEffect(() => {
    const s = state.current;
    s.action = action;
    s.face = face;
    s.start = performance.now();
    s.ended = false;
  }, [action, replay, face]);

  useEffect(() => {
    let raf = 0;
    const p = r.current;
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const s = state.current;
      const T = now / 1000;
      const dt = Math.min(0.05, (now - s.last) / 1000);
      s.last = now;
      const t = (now - s.start) / 1000; // time in the current action
      const a = s.action;
      const dur = DURATION[a];
      if (dur && t >= dur && !s.ended) {
        s.ended = true;
        endRef.current?.(a);
      }
      const k = dur ? clamp01(t / dur) : 0;
      const L = live.current ?? LIVE_DEFAULT;
      const m = still ? 0 : 1;

      // ── which way we see him: front (or three-quarters), profile, or back ──
      // from where he is heading; sitting he always faces us. A margin keeps the view from
      // flickering at the edges; a squash marks each change.
      {
        const hx = L.hx ?? 0;
        const hz = L.hz ?? 0;
        const deg = Math.hypot(hx, hz) > 0.3 ? Math.abs((Math.atan2(hx, hz) * 180) / Math.PI) : 0;
        let v = s.view;
        if (s.action === 'sit') v = 'front';
        else if (v === 'front' && deg > 58) v = deg > 128 ? 'back' : 'side';
        else if (v === 'side' && (deg < 50 || deg > 134)) v = deg < 50 ? 'front' : 'back';
        else if (v === 'back' && deg < 120) v = deg < 52 ? 'front' : 'side';
        const sd = hx >= 0 ? 1 : -1;
        if (v !== s.view || (v === 'side' && sd !== s.sd)) s.turnKick = 1;
        s.view = v;
        if (v === 'side') s.sd = sd;
      }
      const view = s.view;
      const sd = s.sd;
      // the profile's and the back's own feet and flippers (set by the walk below, or standing)
      const sideFeet = { near: { x: 7, y: 0, r: 0 }, far: { x: -5, y: 0, r: 0 } };
      let sideFlip = 6;
      const heels = { L: { y: 0, lift: 0 }, R: { y: 0, lift: 0 } };

      // ── the whole body: bob, squash, tilt ──
      let y = 0;
      let sx = 1;
      let sy = 1 + 0.012 * Math.sin(T * 2.3) * m; // breathing
      let rot = 0;
      let flipL = 32; // degrees out from hanging straight down
      let flipR = 32;
      let bx = 0; // the body's sway over the standing foot
      let footL = { x: 0, y: 0, r: 0, s: 1, sy: 1 };
      let footR = { x: 0, y: 0, r: 0, s: 1, sy: 1 };
      let sitting = false;
      let recl = 0; // 0..1: how far he has settled back into a chair
      let glass = 0; // the glass of milk shows (0..1 milk left)
      let glassUp = 0;
      let bendT = 3 * Math.sin(T * 1.1) * m; // how far his head swings over his bottom (a gentle sway standing)

      if (a === 'walk' && view === 'side') {
        // striding across: the feet pass one in front of the other. Each foot lifts off toe last
        // (heel up, toe down), swings forward and lands heel first (toe up), then rolls flat and
        // slides back under him while the other swings; the flippers swing against the feet and he
        // leans a little into the walk, bobbing up as the feet pass
        const ph = T * 7 * m;
        const step = (q: number) => {
          const lift = Math.pow(Math.max(0, Math.sin(q)), 0.8);
          return { x: -24 * Math.cos(q), y: -lift * 13, r: 14 * Math.cos(q) };
        };
        sideFeet.near = step(ph);
        sideFeet.far = step(ph + Math.PI);
        sideFeet.far.x -= 6;
        y = -Math.abs(Math.sin(ph)) * 6;
        sy *= 1 - 0.04 * (1 - Math.abs(Math.sin(ph)));
        rot = 4;
        sideFlip = -26 * Math.cos(ph);
        bendT = 6 + 3 * Math.sin(2 * ph); // leaning into the walk, the head nodding with each step
      } else if (a === 'walk' && view === 'back') {
        // walking away: the weight rocks side to side; each heel peels up, showing its sole,
        // and sets down again; the flippers swing out a little
        const ph = T * 7 * m;
        for (const [side, q] of [['L', ph], ['R', ph + Math.PI]] as const) {
          const lift = Math.pow(Math.max(0, Math.sin(q)), 0.8);
          heels[side] = { y: -lift * 9, lift };
        }
        y = -Math.abs(Math.sin(ph)) * 5;
        bx = Math.sin(ph) * 6;
        rot = Math.sin(ph) * 4;
        // each flipper swings out as the opposite heel lifts
        flipL = 36 - Math.sin(ph) * 12;
        flipR = 36 + Math.sin(ph) * 12;
        bendT = Math.sin(ph - 0.7) * 8; // the head follows the rocking a beat late
      } else if (a === 'walk') {
        // a real step cycle: one foot swings (up, and forward the way he walks) while the other
        // stays planted; his weight rocks over the planted foot; he rises as the feet pass and
        // squashes a little on each footfall; the flippers swing against the feet
        const ph = T * 7 * m;
        const dir = Math.max(-1, Math.min(1, L.lean)); // which way is forward on screen
        const toward = 1 - Math.abs(dir); // walking at us: forward shows as nearer (bigger, lower)
        const air = Math.abs(Math.sin(ph));
        y = -air * 7;
        sy *= 1 - 0.05 * (1 - air);
        sx *= 1 + 0.035 * (1 - air);
        bx = Math.sin(ph) * 6;
        rot = Math.sin(ph) * 5;
        // the flippers swing with the opposite feet: as the right foot comes forward and lands
        // the left flipper swings up and out, and the other way round
        flipL = 34 + Math.cos(ph) * 18;
        flipR = 34 - Math.cos(ph) * 18;
        // the feet are behind the body, so a step shows less as height and more as the foot
        // itself: it peels off heel first (toe tips down, sole shows), swings through, lands toe
        // up and slaps flat (a little squash) before rolling back under him
        const step = (q: number) => {
          const sn = Math.sin(q);
          const lift = Math.pow(Math.max(0, sn), 0.8); // in the air for half the cycle
          const fwd = -Math.cos(q); // back to front while in the air, front to back while planted
          const peel = Math.max(0, Math.sin(q * 2)) * (sn > 0 ? 1 : 0); // early in the swing
          const slap = Math.max(0, -Math.sin(q * 2)) * (sn < 0 ? 1 : 0) * Math.max(0, -Math.cos(q)); // just after landing
          return {
            x: dir * 18 * fwd,
            y: -lift * 10 + toward * 3 * fwd,
            r: -dir * (lift * 16 + peel * 10) + dir * slap * 6,
            s: (1 + toward * 0.12 * fwd) * (1 + 0.07 * slap),
            sy: 1 + 0.28 * lift * (0.4 + toward) - 0.1 * slap,
          };
        };
        footL = step(ph);
        footR = step(ph + Math.PI);
        bendT = Math.sin(ph - 0.7) * 8 + dir * 4; // the head follows the rocking a beat late
      } else if (a === 'jump') {
        if (t < 0.15) {
          const q = ease(t / 0.15);
          sy *= 1 - 0.12 * q;
          sx *= 1 + 0.08 * q;
        } else if (t < 0.65) {
          const q = (t - 0.15) / 0.5;
          y = -Math.sin(q * Math.PI) * 55;
          sy *= 1 + 0.08 * Math.sin(q * Math.PI);
          sx *= 1 - 0.05 * Math.sin(q * Math.PI);
          flipL = flipR = 32 + 70 * Math.sin(q * Math.PI);
        } else {
          const q = clamp01((t - 0.65) / 0.25);
          const sq = Math.sin(q * Math.PI);
          sy *= 1 - 0.1 * sq;
          sx *= 1 + 0.07 * sq;
        }
      } else if (a === 'wave') {
        const up = ease(clamp01(t / 0.25)) * (1 - ease(clamp01((t - dur! + 0.3) / 0.3)));
        flipR = 32 + up * (130 + 22 * Math.sin(t * 14));
        rot = -up * 3;
        bendT = -up * (7 + 2 * Math.sin(t * 14)); // leaning away from the waving flipper
      } else if (a === 'sit') {
        sitting = true;
        y = 4;
        sy *= 0.93;
        sx *= 1.04;
        flipL = flipR = 48;
        // up in a chair, a moment after he sits he settles back into it: the body tips back
        // toward the chair's back (and looks shorter, leaning away from us), sinks into the
        // cushion, the flippers rest out on the arms, the feet come up, the eyes go sleepy,
        // and he breathes slowly
        s.sitFor = (L.perched ?? 0) > 0.5 ? s.sitFor + dt : 0;
        s.recline += ((s.sitFor > 0.9 ? 1 : 0) - s.recline) * Math.min(1, dt * (m ? 1.4 : 100));
        recl = ease(clamp01(s.recline));
        const back = L.lean < -0.05 ? 1 : L.lean > 0.05 ? -1 : 0; // the chair's back is away from where he faces
        rot += back * 10 * recl;
        sy *= 1 - 0.07 * recl + 0.014 * Math.sin(T * 1.6) * recl * m;
        sx *= 1 + 0.02 * recl;
        y += 7 * recl;
        bendT = -back * 5 * recl;
        flipL = flipR = 48 + 16 * recl;
      } else if (a === 'drink') {
        // lift the glass, sip (the milk goes down), lower it
        const up = ease(clamp01(t / 0.45)) * (1 - ease(clamp01((t - 2.1) / 0.45)));
        glassUp = up;
        glass = 1 - 0.6 * clamp01((t - 0.5) / 1.5);
        flipR = 32 + up * 105;
        rot = up * 4;
        bendT = up * 6; // the head goes to the glass
      } else if (a === 'sad') {
        sy *= 0.97;
        y = 2;
        flipL = flipR = 12;
      } else if (a === 'look') {
        rot = Math.sin(k * Math.PI * 2) * 4;
        bendT = Math.sin(k * Math.PI * 2) * 9;
      }

      if (!sitting) {
        s.recline = 0;
        s.sitFor = 0;
      }
      // ── turning: three-quarters toward where he walks; a squash at each change of direction ──
      const tn = Math.max(-1, Math.min(1, L.lean));
      const turnSpeed = Math.abs(tn - s.lean) / Math.max(dt, 0.001);
      s.lean = tn;
      s.turnKick = Math.max(s.turnKick - dt * 4, Math.min(1, turnSpeed * 0.25) * m);
      const kick = Math.sin(s.turnKick * Math.PI);
      // the bend follows its target on a spring, so the head lags, overshoots and settles; a turn
      // throws it back the other way
      bendT -= kick * Math.sign(tn || 1) * 9;
      if (m) {
        const acc = 140 * (bendT - s.bend) - 10 * s.bendV;
        s.bendV += acc * dt;
        s.bend += s.bendV * dt;
      } else s.bend = 0;
      const bend = s.bend;
      if (!(Math.abs(bend - s.bentAt) < 0.05)) {
        s.bentAt = bend;
        const bd = bendOutline(BENT.body, bend);
        set(p['path-body'], 'd', bd);
        set(p.bodyClipPath, 'd', bd);
        set(p.outsideBodyPath, 'd', `M-400 -500 H400 V200 H-400 Z ${bd}`);
        set(p['path-belly'], 'd', bendOutline(BENT.belly, bend));
        const sb = bendOutline(BENT.sideBody, bend);
        set(p['path-sideBody'], 'd', sb);
        set(p.outsideSideBodyPath, 'd', `M-400 -500 H400 V200 H-400 Z ${sb}`);
        set(p['path-sideBelly'], 'd', bendOutline(BENT.sideBelly, bend));
      }
      const bFace = bendAt(bend, -192);
      const bShoulder = bendAt(bend, SHOULDER);
      y -= kick * 5;
      sy *= 1 - 0.05 * kick;
      sx *= (1 + 0.04 * kick) * (1 - 0.06 * Math.abs(tn));
      rot += tn * 3; // leans into the turn
      const at = Math.abs(tn);
      const farSide = tn > 0 ? 'R' : 'L'; // the side that turns away from us
      const behind = ease(clamp01((at - 0.15) / 0.5)); // the far flipper goes round the back

      // the body sits right on its big feet (a touch higher standing than sitting)
      const legUp = sitting ? 0 : LEG;
      set(p.root, 'transform', `translate(${bx.toFixed(2)} ${y.toFixed(2)})`);
      const bodyTr = `translate(0 ${-legUp}) rotate(${rot.toFixed(2)} 0 -10) scale(${sx.toFixed(3)} ${sy.toFixed(3)})`;
      set(p.body, 'transform', bodyTr);
      set(p.back, 'transform', bodyTr);
      const fx = 9 * tn;
      for (const side of ['L', 'R'] as const) {
        const sg = side === 'L' ? -1 : 1;
        const far = side === farSide && at > 0.02;
        // the flipper is part of the body: no line between them (its outline is drawn only where
        // it sticks out past the body, and its fill covers the body's outline at the join)
        const x = sg * 50 * (far ? 1 - 0.22 * behind : 1) + fx + bShoulder;
        const ang = side === 'L' ? flipL : -flipR;
        const tr = `translate(${x.toFixed(1)} ${SHOULDER}) rotate(${ang.toFixed(1)})`;
        const front = far ? 1 - behind : 1;
        set(p[`flip${side}`], 'transform', tr);
        set(p[`flipLine${side}`], 'transform', tr);
        set(p[`flipLow${side}`], 'transform', tr);
        set(p[`flipLow${side}`], 'opacity', front.toFixed(3));
        set(p[`flipBack${side}`], 'transform', tr);
        set(p[`flip${side}`], 'opacity', front.toFixed(3));
        set(p[`flipLine${side}`], 'opacity', front.toFixed(3));
        set(p[`flipBack${side}`], 'opacity', (1 - front).toFixed(3));
      }
      // feet stay on the floor (outside the body's bob and sway), lifted when stepping, pointing where
      // he goes. Sitting down they swing up and round to show their soles, then dangle; standing up
      // they swing back down (the blend eases between the two).
      s.sitBlend += ((sitting ? 1 : 0) - s.sitBlend) * Math.min(1, dt * 6 * (m || 100));
      const b = s.sitBlend;
      const swing = Math.sin(b * Math.PI); // mid-way through sitting or standing
      // up in a chair the feet go out in front, the way he faces (clear of the chair's arm)
      const feetX = 7 * tn * (1 - b) + 30 * tn * b * clamp01(L.perched ?? 0);
      set(p.feet, 'transform', `translate(${(feetX - bx).toFixed(2)} ${(-y).toFixed(2)})`);
      const lerp = (u: number, v: number) => u + (v - u) * b;
      s.perch += (clamp01(L.perched ?? 0) - s.perch) * Math.min(1, dt * 5);
      const perch = s.perch;
      const placed: Record<'L' | 'R', { x: number; y: number }> = { L: { x: 0, y: 0 }, R: { x: 0, y: 0 } };
      for (const [side, f] of [['L', footL], ['R', footR]] as const) {
        const sg = side === 'L' ? -1 : 1;
        // up on a chair the feet hang over the edge and kick in turn; on the floor they only sway
        const dangle = Math.sin(T * (2.6 + 1.2 * perch - 1.6 * recl) + (side === 'L' ? 0 : Math.PI * (0.7 + 0.3 * perch))) * m * b * (1 - 0.6 * recl);
        const x = lerp(sg * FOOT_X + f.x, sg * (50 - 20 * perch));
        // up in a chair they hang below him, over the cushion's front, so they show; settled
        // back, they stretch out in front and splay, soles toward us
        const yy = lerp(f.y, 2 + perch * 22 + dangle * (2 + 6 * perch) + 4 * recl) - swing * 8;
        const r = lerp(f.r + sg * 4 + 10 * tn, sg * (4 - 8 * perch + 16 * recl) + dangle * (6 + 14 * perch));
        const fsx = lerp(f.s, 1);
        const fsy = lerp(f.s * f.sy, 1);
        placed[side] = { x, y: yy };
        // the flat foot turns into the sole as he sits (crossfaded mid-swing)
        const solo = clamp01((b - 0.3) / 0.4);
        set(p[`footFlat${side}`], 'opacity', (1 - solo).toFixed(3));
        set(p[`footSole${side}`], 'opacity', solo.toFixed(3));
        set(p[`foot${side}`], 'transform', `translate(${x.toFixed(2)} ${yy.toFixed(2)}) rotate(${r.toFixed(1)}) scale(${fsx.toFixed(3)} ${fsy.toFixed(3)})`);
      }
      // grounding: a dark contact shadow under him and a small one under each foot, all on the
      // floor; they shrink and fade as he (or a foot) leaves it
      const off = Math.min(1, -y / 70);
      // the light is low and to one side, so the shade under him slips a little away from it
      const away = -L.lx;
      set(p.shadow, 'transform', `translate(${(feetX + away * 9).toFixed(1)} 0) scale(${(1 - 0.4 * off).toFixed(3)})`);
      set(p.shadow, 'opacity', (1 - 0.6 * off).toFixed(2));
      for (const side of ['L', 'R'] as const) {
        const f = placed[side];
        const up = clamp01(-f.y / 18);
        set(p[`footShadow${side}`], 'transform', `translate(${(feetX + f.x + away * (4 + 10 * up)).toFixed(2)} 0) scale(${(1 - 0.35 * up).toFixed(3)})`);
        set(p[`footShadow${side}`], 'opacity', (0.85 * (1 - 0.7 * up) * (1 - b)).toFixed(3));
      }

      // ── the profile and the back ──
      set(p.viewFront, 'display', view === 'front' ? 'inline' : 'none');
      set(p.viewSide, 'display', view === 'side' ? 'inline' : 'none');
      set(p.viewBack, 'display', view === 'back' ? 'inline' : 'none');
      if (view === 'side') {
        set(p.viewSide, 'transform', `translate(${(-bx).toFixed(2)} 0) scale(${sd} 1)`);
        set(p.sideFeet, 'transform', `translate(0 ${(-y).toFixed(2)})`);
        for (const [key, f, dy] of [['sideFootNear', sideFeet.near, 0], ['sideFootFar', sideFeet.far, -3]] as const) {
          // turning about the heel when the toe is up, about the toe when the heel is up
          const pivot = f.r < 0 ? -16 : 40;
          set(p[key], 'transform', `translate(${f.x.toFixed(2)} ${(f.y + dy).toFixed(2)}) rotate(${(-f.r).toFixed(1)} ${pivot} 0)`);
        }
        const sTr = `translate(0 ${-LEG}) rotate(${rot.toFixed(2)} 0 -10) scale(${sx.toFixed(3)} ${sy.toFixed(3)})`;
        set(p.sideBodyG, 'transform', sTr);
        set(p.sideFlipFarG, 'transform', sTr);
        const flTr = (ang: number) => `translate(${(-4 + bendAt(bend, -140)).toFixed(2)} -140) rotate(${ang.toFixed(1)})`;
        set(p.sideFace, 'transform', `translate(${bFace.toFixed(2)} 0)`);
        set(p.sideFaceFar, 'transform', `translate(${bFace.toFixed(2)} 0)`);
        set(p.sideFlip, 'transform', flTr(sideFlip));
        set(p.sideFlipLine, 'transform', flTr(sideFlip));
        set(p.sideFlipLow, 'transform', flTr(sideFlip));
        set(p.sideFlipFar, 'transform', `translate(${(6 + bendAt(bend, -142)).toFixed(2)} -142) rotate(${(-sideFlip).toFixed(1)})`);
        for (const [side, f] of [['L', sideFeet.near], ['R', sideFeet.far]] as const) {
          const up = clamp01(-f.y / 18);
          set(p[`footShadow${side}`], 'transform', `translate(${(sd * (f.x + 10) - L.lx * (4 + 10 * up)).toFixed(2)} 0) scale(${(1 - 0.35 * up).toFixed(3)})`);
          set(p[`footShadow${side}`], 'opacity', (0.85 * (1 - 0.7 * up)).toFixed(3));
        }
      } else if (view === 'back') {
        set(p.backFeet, 'transform', `translate(${(-bx).toFixed(2)} ${(-y).toFixed(2)})`);
        for (const side of ['L', 'R'] as const) {
          const h = heels[side];
          const sg = side === 'L' ? -1 : 1;
          set(p[`backHeel${side}`], 'transform', `translate(${sg * 26} ${h.y.toFixed(2)}) scale(1 ${(1 + 0.45 * h.lift).toFixed(3)})`);
          set(p[`backSole${side}`], 'opacity', h.lift.toFixed(3));
          const up = clamp01(h.lift);
          set(p[`footShadow${side}`], 'transform', `translate(${(sg * 26 - L.lx * (4 + 10 * up)).toFixed(2)} 0) scale(${(1 - 0.35 * up).toFixed(3)})`);
          set(p[`footShadow${side}`], 'opacity', (0.85 * (1 - 0.7 * up)).toFixed(3));
        }
        set(p.backBodyG, 'transform', bodyTr);
        set(p.backEyes, 'transform', `${bodyTr} translate(${bendAt(bend, -207).toFixed(2)} 0)`);
        for (const side of ['L', 'R'] as const) {
          const sg = side === 'L' ? -1 : 1;
          const tr = `translate(${(sg * 50 + bShoulder).toFixed(2)} ${SHOULDER}) rotate(${side === 'L' ? flipL : -flipR})`;
          set(p[`backFlip${side}`], 'transform', tr);
          set(p[`backFlipLine${side}`], 'transform', tr);
          set(p[`backFlipLow${side}`], 'transform', tr);
        }
      }

      // the glass of milk in his right flipper (the viewer's right)
      set(p.glass, 'opacity', glassUp > 0.02 || a === 'drink' ? '1' : '0');
      set(p.milk, 'transform', `translate(0 ${(26 * (1 - glass)).toFixed(1)})`);

      // ── the light: cartoon shading, laid the way the fire's light falls ──
      // the fire seen from him, turned the way he faces
      const turn = tn * 0.9;
      const lat = L.lx * Math.cos(turn) - L.lz * Math.sin(turn);
      const fwd = L.lx * Math.sin(turn) + L.lz * Math.cos(turn);
      const up = L.ly;
      const lit = (fwd + 1) / 2; // 0: behind him, 1: in front
      const warm = clamp01(L.warm);
      // on screen the light comes from the fire's side, and, as in a cartoon, from above:
      // the reflex is on his head and lit edge, the shadows fall below and away
      let kx = lat;
      let ky = -Math.max(0, up) - 0.9;
      const kl = Math.hypot(kx, ky) || 1;
      kx /= kl;
      ky /= kl;
      const ox = kx; // the eyes' glints sit toward the light
      const oy = ky;
      const shadowW = 0.1 + 0.2 * (1 - lit); // how much of each part is in shadow
      const reflexW = 0.05 + 0.05 * lit;
      const angles: Partial<Record<PartKey, number>> = { flipL: flipL, flipR: -flipR, sideFlip };
      for (const key of PART_KEYS) {
        const { w } = PARTS[key];
        const th = ((angles[key] ?? 0) * Math.PI) / 180;
        const c = Math.cos(-th);
        const sn = Math.sin(-th);
        const kxp = key.startsWith('side') ? kx * sd : kx; // the profile is mirrored to face left
        const lx = kxp * c - ky * sn; // the light, in the part's own turned frame
        const ly = kxp * sn + ky * c;
        const shTr = `translate(${(lx * w * shadowW).toFixed(2)} ${(ly * w * shadowW).toFixed(2)})`;
        set(p[`sh-${key}`], 'transform', shTr);
        if (key === 'body') set(p.shcBody, 'transform', shTr); // the belly's share of the body's shadow
        if (key === 'sideBody') set(p.shcSide, 'transform', shTr);
        set(p[`hi-${key}`], 'transform', `translate(${(-lx * w * reflexW).toFixed(2)} ${(-ly * w * reflexW).toFixed(2)})`);
      }
      // shadows cast on his body: by the beak and eyes (they turn with the face) and by the flippers
      const cast = (d: number) => `translate(${(-kx * d).toFixed(2)} ${(-ky * d).toFixed(2)})`;
      set(p.faceCast, 'transform', `translate(${(18 * tn + bFace).toFixed(2)} 0) ${cast(7)}`);
      set(p.beakCast, 'transform', `translate(${(7 * tn).toFixed(2)} 0) scale(${(1 - 0.18 * at).toFixed(3)} 1)`);
      for (const side of ['L', 'R'] as const) {
        const fl = p[`flip${side}`];
        set(p[`flipCast${side}`], 'transform', `${cast(6)} ${fl?.getAttribute('transform') ?? ''}`);
        set(p[`flipCast${side}`], 'opacity', fl?.getAttribute('opacity') ?? '1');
      }
      // the fire's warmth: on the reflexes, and a soft glow on the side facing it
      const fwdish = lit;
      const lx2 = Math.hypot(lat, up) || 1;
      const reach = (fwd >= 0 ? lx2 : 1) * 0.92;
      const gx = (0.5 + 0.5 * (lat / lx2) * reach).toFixed(3);
      const gy = (0.5 + 0.5 * (-up / lx2) * reach).toFixed(3);
      set(p.key, 'cx', gx);
      set(p.key, 'cy', gy);
      set(p.key, 'fx', gx);
      set(p.key, 'fy', gy);
      set(p.key, 'r', (0.34 + 0.5 * fwdish).toFixed(3));
      set(p.keyIn, 'stop-opacity', (0.05 + 0.35 * warm).toFixed(3));
      set(p.keyMid, 'stop-opacity', ((0.05 + 0.35 * warm) * 0.4).toFixed(3));
      // the light's colour: the fire's orange at night, the window's white in the morning
      const day = clamp01(L.day ?? 0);
      const key = mix(WARM, DAYLIGHT, day);
      for (const stop of ['keyIn', 'keyMid', 'keyOut'] as const) set(p[stop], 'stop-color', key);
      set(p.root, 'style', `cursor:pointer;--pp-warm:${(0.15 + 0.6 * warm).toFixed(3)};--pp-key:${key}`);
      // the moon's cool rim, on the window's side
      const cool = clamp01(L.cool);
      set(p.rim, 'x1', L.coolSide > 0 ? '0' : '1');
      set(p.rim, 'x2', L.coolSide > 0 ? '1' : '0');
      set(p.rimOut, 'stop-opacity', (0.05 + 0.5 * cool).toFixed(3));
      const rimColor = mix(MOON, DAY_RIM, day);
      set(p.rimIn, 'stop-color', rimColor);
      set(p.rimOut, 'stop-color', rimColor);

      // ── the face: turned with him, blinks, looks about ──
      if (T > s.lookAt) {
        s.lookAt = T + 2 + Math.random() * 3;
        s.lookX = (Math.random() - 0.5) * 6;
        s.lookY = (Math.random() - 0.5) * 3;
      }
      // a blink: the upper lid drops over the eye and lifts again (the eye itself keeps its size)
      const BLINK = 0.2;
      if (T > s.blinkAt + BLINK) s.blinkAt = T + 2.2 + Math.random() * 3;
      const bu = clamp01((T - s.blinkAt) / BLINK);
      const lid = Math.max(m && T > s.blinkAt ? Math.pow(Math.sin(bu * Math.PI), 0.6) : 0, 0.38 * recl); // settled back: sleepy
      const fc = s.face === 'neutral' && a === 'drink' ? 'happy' : s.face;
      set(p.face, 'transform', `translate(${(18 * tn + bFace).toFixed(2)} 0)`);
      const bellyTr = `translate(${(15 * tn).toFixed(2)} 0) scale(${(1 - 0.1 * at).toFixed(3)} 1)`;
      set(p.bellyA, 'transform', bellyTr);
      set(p.bellyB, 'transform', bellyTr);
      set(p.bellyC, 'transform', bellyTr);
      set(p.beak, 'transform', `translate(${(7 * tn).toFixed(2)} 0) scale(${(1 - 0.18 * at).toFixed(3)} 1)`);
      const sadEyes = fc === 'sad' ? 2.5 : 0;
      const px = tn * 5 + s.lookX * m;
      const py = (fc === 'sad' ? 5 : s.lookY * m) + (a === 'look' ? -3 : 0);
      for (const side of ['L', 'R'] as const) {
        const sg = side === 'L' ? -1 : 1;
        const far = side === farSide;
        const open = fc !== 'happy';
        const ex = sg * 23 - (far ? sg * 5 * at : 0);
        const esx = far ? 1 - 0.3 * at : 1;
        set(p[`eyeOpen${side}`], 'opacity', open ? '1' : '0');
        set(p[`eyeHappy${side}`], 'opacity', open ? '0' : '1');
        set(p[`eye${side}`], 'transform', `translate(${ex.toFixed(2)} -207) scale(${esx.toFixed(3)} 1)`);
        const lidY = -24 + 49 * (open ? lid : 0) + (fc === 'sad' ? 6 : 0); // sad: a little lowered
        set(p[`lid${side}`], 'transform', `translate(0 ${lidY.toFixed(2)})`);
        const ps = fc === 'surprised' ? 0.75 : 1;
        set(p[`pupil${side}`], 'transform', `translate(${(px + (side === 'L' ? 3 : -3)).toFixed(2)} ${(py + 2).toFixed(2)}) scale(${ps})`);
        // the glint in each eye sits toward the light
        set(p[`glint${side}`], 'cx', (ox * 4.5).toFixed(2));
        set(p[`glint${side}`], 'cy', (oy * 4.5 - 1).toFixed(2));
        const tilt = fc === 'sad' ? (side === 'L' ? -16 : 16) : fc === 'surprised' ? (side === 'L' ? 6 : -6) : 0;
        const raise = fc === 'surprised' ? -7 : fc === 'happy' ? -3 : sadEyes;
        set(p[`brow${side}`], 'transform', `translate(${(ex + sg * 2).toFixed(2)} ${-238 + raise}) rotate(${tilt}) scale(${esx.toFixed(3)} 1)`);
        {
          const th = (-tilt * Math.PI) / 180;
          const hx = ox * Math.cos(th) - oy * Math.sin(th);
          const hy = ox * Math.sin(th) + oy * Math.cos(th);
          set(p[`browHi${side}`], 'transform', `translate(${(hx * 1.8).toFixed(2)} ${(hy * 1.8).toFixed(2)})`);
        }
        set(p[`cheek${side}`], 'opacity', far ? (1 - 0.8 * at).toFixed(3) : '1');
      }
      if (view === 'side') {
        const open = fc !== 'happy';
        set(p.sideLid, 'transform', `translate(0 ${(-24 + 49 * (open ? lid : 0) + (fc === 'sad' ? 6 : 0)).toFixed(2)})`);
        set(p.sidePupil, 'transform', `translate(${(7 + s.lookX * 0.4 * m).toFixed(2)} ${(py + 2).toFixed(2)})`);
        set(p.sideGlint, 'cx', (6 + kx * sd * 3).toFixed(2));
        set(p.sideGlint, 'cy', (oy * 4.5 - 1).toFixed(2));
        {
          const th = 0;
          const hx = ox * sd * Math.cos(th) - oy * Math.sin(th);
          const hy = ox * sd * Math.sin(th) + oy * Math.cos(th);
          set(p.sideBrowHi, 'transform', `translate(${(hx * 1.8).toFixed(2)} ${(hy * 1.8).toFixed(2)})`);
        }
        set(p.sideBrow, 'transform', `translate(10 ${-247 + (fc === 'surprised' ? -7 : fc === 'happy' ? -3 : sadEyes)}) scale(0.8 1)`);
      }
      const mouthOpen = fc === 'happy' || fc === 'surprised' || (a === 'jump' && t < 0.7);
      set(p.beakClosed, 'opacity', mouthOpen ? '0' : '1');
      set(p.beakOpen, 'opacity', mouthOpen ? '1' : '0');
      set(p.smile, 'd', fc === 'sad' ? 'M-12 -183 Q0 -187 12 -183' : 'M-13 -184 Q0 -180 13 -184');
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [live, still]);

  const eye = (side: 'L' | 'R') => (
    <g ref={ref(`eye${side}`)}>
      <g ref={ref(`eyeOpen${side}`)}>
        <Cel k="eye" fill={C.eye} tone={TONE.eye} />
        {/* the pupil over the eye's shading, so the shadow never reads as a drooping lid */}
        <g ref={ref(`pupil${side}`)}>
          <circle r={9.5} fill={C.pupil} />
        </g>
        <circle ref={ref(`glint${side}`)} r={3} fill="#fff" opacity={0.95} />
        {/* the upper eyelid: the head's blue, coming down from the top, with a dark rim */}
        <g clipPath="url(#pp-c-eye)">
          <g ref={ref(`lid${side}`)} transform="translate(0 -24)">
            <rect x={-24} y={-52} width={48} height={52} fill={C.body} />
            <rect x={-24} y={-14} width={48} height={14} fill={TONE.body.sh} opacity={0.6} />
            <path d="M-24 -3 Q0 4 24 -3" fill="none" stroke={C.outline} strokeWidth={OW} strokeLinecap="round" />
          </g>
        </g>
        <use href="#pp-s-eye" fill="none" stroke={C.outline} strokeWidth={OW} />
      </g>
      <g ref={ref(`eyeHappy${side}`)} opacity={0}>
        <Cel k="eye" fill={C.eye} tone={TONE.eye}>
          <path d="M-10 4 Q0 -9 10 4" fill="none" stroke={C.pupil} strokeWidth={4.2} strokeLinecap="round" />
        </Cel>
      </g>
    </g>
  );

  const flipperShape = (side: 'L' | 'R', outline = true) => <Cel k={side === 'L' ? 'flipL' : 'flipR'} fill={C.body} tone={TONE.body} stroke={outline ? OW : 0} />;

  const foot = (side: 'L' | 'R') => (
    <g ref={ref(`foot${side}`)}>
      <g ref={ref(`footFlat${side}`)}>
        <Cel k={side === 'L' ? 'footL' : 'footR'} fill={C.foot} tone={TONE.foot} stroke={OW * 0.9}>
          <path d={side === 'L' ? FOOT_EDGE_L : FOOT_EDGE_R} fill={TONE.foot.edge} fillOpacity={0.55} />
        </Cel>
      </g>
      <g ref={ref(`footSole${side}`)} opacity={0}>
        <Cel k={side === 'L' ? 'soleL' : 'soleR'} fill={C.foot} tone={TONE.foot} stroke={OW * 0.9}>
          <path d={side === 'L' ? SOLE_EDGE_L : SOLE_EDGE_R} fill={TONE.foot.edge} fillOpacity={0.55} />
        </Cel>
      </g>
    </g>
  );

  /**
   * For each part: its shape; a clip to the part; a clip to the part shifted away
   * from the light (what it leaves out is the reflex); and the part shifted
   * toward the light (its colour, leaving the shadow crescent). The loop moves
   * the two shifted copies.
   */
  const shapesAndClips = PART_KEYS.map((key) => (
    <g key={key}>
      <path id={`pp-s-${key}`} d={PARTS[key].d} ref={ref(`path-${key}`)} />
      <clipPath id={`pp-c-${key}`}>
        <use href={`#pp-s-${key}`} />
      </clipPath>
      <clipPath id={`pp-c-${key}-hi`}>
        <use href={`#pp-s-${key}`} ref={ref(`hi-${key}`)} />
      </clipPath>
      <g id={`pp-lit-${key}`}>
        <use href={`#pp-s-${key}`} ref={ref(`sh-${key}`)} />
      </g>
    </g>
  ));
  // the body shifted toward the light, as a clip: the white front is lit inside it, shadowed outside
  const bodyLitClip = (
    <clipPath id="pp-c-body-lit">
      <use href="#pp-s-body" ref={ref('shcBody')} />
    </clipPath>
  );

  // a white front cut by the body's own light and shadow (as on the front view)
  const frontOf = (bodyKey: 'sideBody', bellyKey: 'sideBelly') => (
    <g clipPath={`url(#pp-c-${bodyKey})`}>
      <use href={`#pp-s-${bellyKey}`} fill={TONE.belly.hi} />
      <g clipPath={`url(#pp-c-${bodyKey}-hi)`}>
        <use href={`#pp-s-${bellyKey}`} fill={TONE.belly.sh} />
        <g clipPath={`url(#pp-c-${bodyKey}-lit)`}>
          <use href={`#pp-s-${bellyKey}`} fill={C.belly} />
        </g>
      </g>
    </g>
  );
  const sideFootShape = (dark: boolean) => (
    <Cel k="sideFoot" fill={C.foot} tone={TONE.foot} stroke={OW * 0.9}>
      <path d={SIDE_FOOT_EDGE} fill={TONE.foot.edge} fillOpacity={0.6} />
      {dark && <use href="#pp-s-sideFoot" fill={CAST} opacity={0.32} />}
    </Cel>
  );
  // in profile, drawn facing right (the loop mirrors it): back to front, the far foot, the far
  // flipper, the near foot (all behind the body), the body with its white front, the near
  // flipper (part of the body: outlined only outside it), the far eye, the near eye, the beak
  const sideView = (
    <g ref={ref('viewSide')} display="none">
      <g ref={ref('sideFeet')}>
        <g ref={ref('sideFootFar')}>{sideFootShape(true)}</g>
        <g ref={ref('sideFootNear')}>{sideFootShape(false)}</g>
      </g>
      <g ref={ref('sideFlipFarG')}>
        <g ref={ref('sideFlipFar')}>
          <Cel k="sideFlip" fill={C.body} tone={TONE.body}>
            <use href="#pp-s-sideFlip" fill={CAST} opacity={0.3} />
          </Cel>
        </g>
      </g>
      <g ref={ref('sideBodyG')}>
        <g ref={ref('sideFaceFar')}>
          <g transform="translate(24 -209) scale(0.62 1)">
            <Cel k="eye" fill={C.eye} tone={TONE.eye}>
              <circle cx={9} cy={2} r={8.5} fill={C.pupil} />
            </Cel>
          </g>
        </g>
        <Cel k="sideBody" fill={C.body} tone={TONE.body} stroke={0} />
        {frontOf('sideBody', 'sideBelly')}
        <use href="#pp-s-sideBody" fill="none" stroke={C.outline} strokeWidth={OW} strokeLinejoin="round" />
        <g ref={ref('sideFlip')}>
          <Cel k="sideFlip" fill={C.body} tone={TONE.body} stroke={0} />
        </g>
        <g clipPath="url(#pp-outside-sidebody)">
          <g ref={ref('sideFlipLine')}>
            <use href="#pp-s-sideFlip" fill="none" stroke={C.outline} strokeWidth={OW} strokeLinejoin="round" />
          </g>
        </g>
        {/* in profile the flipper lies on his side: bordered all round, like his body */}
        <g ref={ref('sideFlipLow')}>
          <use href="#pp-s-sideFlip" fill="none" stroke={C.outline} strokeWidth={OW} strokeLinejoin="round" />
        </g>
        <g ref={ref('sideFace')}>
        <g transform="translate(10 -207) scale(0.8 1)">
          <Cel k="eye" fill={C.eye} tone={TONE.eye}>
            <g ref={ref('sidePupil')}>
              <circle r={9.5} fill={C.pupil} />
            </g>
            <circle ref={ref('sideGlint')} r={3} fill="#fff" opacity={0.95} />
          </Cel>
          <g clipPath="url(#pp-c-eye)">
            <g ref={ref('sideLid')} transform="translate(0 -24)">
              <rect x={-24} y={-52} width={48} height={52} fill={C.body} />
              <rect x={-24} y={-14} width={48} height={14} fill={TONE.body.sh} opacity={0.6} />
              <path d="M-24 -3 Q0 4 24 -3" fill="none" stroke={C.outline} strokeWidth={OW} strokeLinecap="round" />
            </g>
          </g>
          <use href="#pp-s-eye" fill="none" stroke={C.outline} strokeWidth={OW} />
        </g>
        <g ref={ref('sideBrow')}>
          <Brow hiRef={ref('sideBrowHi')} />
        </g>
        <circle cx={30} cy={-178} r={6.5} fill={C.cheek} />
        <Cel k="sideBeak" fill={C.beak} tone={TONE.beak} stroke={OW * 0.8}>
          <path d="M34 -184 Q44 -183 53 -185" fill="none" stroke={C.outline} strokeWidth={2} strokeLinecap="round" />
        </Cel>
        </g>
      </g>
    </g>
  );
  // from behind: the heels and the tail under him, the tops of his eyes over his head, the body
  // all blue, the flippers (part of the body) at his sides
  const backView = (
    <g ref={ref('viewBack')} display="none">
      <g ref={ref('backFeet')}>
        {(['L', 'R'] as const).map((side) => (
          <g key={side} ref={ref(`backHeel${side}`)}>
            <Cel k="backHeel" fill={C.foot} tone={TONE.foot} stroke={OW * 0.9}>
              <path ref={ref(`backSole${side}`)} d={BACK_SOLE} fill={TONE.foot.sh} opacity={0} />
            </Cel>
          </g>
        ))}
      </g>
      <g ref={ref('backEyes')}>
        {[-23, 23].map((x) => (
          <g key={x} transform={`translate(${x} -207)`}>
            <Cel k="eye" fill={C.eye} tone={TONE.eye} />
          </g>
        ))}
      </g>
      <g ref={ref('backBodyG')}>
        <path d={BACK_TAIL} fill={TONE.body.sh} stroke={C.outline} strokeWidth={OW} strokeLinejoin="round" />
        <Cel k="body" fill={C.body} tone={TONE.body} />
        {(['L', 'R'] as const).map((side) => (
          <g key={side} ref={ref(`backFlip${side}`)}>
            <Cel k={side === 'L' ? 'flipL' : 'flipR'} fill={C.body} tone={TONE.body} stroke={0} />
          </g>
        ))}
        <g clipPath="url(#pp-outside-body)">
          {(['L', 'R'] as const).map((side) => (
            <g key={side} ref={ref(`backFlipLine${side}`)}>
              <use href={`#pp-s-flip${side}`} fill="none" stroke={C.outline} strokeWidth={OW} strokeLinejoin="round" />
            </g>
          ))}
        </g>
        {(['L', 'R'] as const).map((side) => (
          <g key={side} ref={ref(`backFlipLow${side}`)}>
            <g clipPath="url(#pp-flip-low)">
              <use href={`#pp-s-flip${side}`} fill="none" stroke={C.outline} strokeWidth={OW * 0.8} strokeLinejoin="round" />
            </g>
          </g>
        ))}
      </g>
    </g>
  );

  return (
    <svg viewBox="-110 -268 220 280" className={className} style={{ overflow: 'visible', ...style }} aria-hidden="true">
      <style>{'.pp-warm-reflex { opacity: var(--pp-warm, 0.3) }'}</style>
      <defs>
        {shapesAndClips}
        {bodyLitClip}
        {/* a flipper's lower part, in its own space: its inner edge is drawn there, not at the root */}
        <clipPath id="pp-flip-low">
          <rect x={-60} y={26} width={120} height={120} />
        </clipPath>
        <clipPath id="pp-c-sideBody-lit">
          <use href="#pp-s-sideBody" ref={ref('shcSide')} />
        </clipPath>
        <clipPath id="pp-outside-sidebody">
          <path ref={ref('outsideSideBodyPath')} d={`M-400 -500 H400 V200 H-400 Z ${SIDE_BODY}`} clipRule="evenodd" />
        </clipPath>
        {/* everything except the body (for the flippers' outlines) */}
        <clipPath id="pp-outside-body">
          <path ref={ref('outsideBodyPath')} d={`M-400 -500 H400 V200 H-400 Z ${BODY_PATH}`} clipRule="evenodd" />
        </clipPath>
        {/* the fire's soft warm glow on the side facing it (each part in its own box) */}
        <radialGradient id="pp-key" ref={ref('key')} cx="0.2" cy="0.5" r="0.6">
          <stop offset="0" stopColor={WARM} ref={ref('keyIn')} stopOpacity={0.3} />
          <stop offset="0.55" stopColor={WARM} ref={ref('keyMid')} stopOpacity={0.1} />
          <stop offset="1" stopColor={WARM} ref={ref('keyOut')} stopOpacity={0} />
        </radialGradient>
        {/* the moon's cool rim, on the window's side */}
        <linearGradient id="pp-rim" ref={ref('rim')} x1="0" x2="1" y1="0" y2="0">
          <stop offset="0.82" stopColor={MOON} ref={ref('rimIn')} stopOpacity={0} />
          <stop offset="1" stopColor={MOON} ref={ref('rimOut')} stopOpacity={0.1} />
        </linearGradient>
        <radialGradient id="pp-shadow">
          <stop offset="0" stopColor="#080408" stopOpacity={0.92} />
          <stop offset="0.6" stopColor="#080408" stopOpacity={0.45} />
          <stop offset="1" stopColor="#080408" stopOpacity={0} />
        </radialGradient>
        <clipPath id="pp-body-clip">
          <path ref={ref('bodyClipPath')} d={BODY_PATH} />
        </clipPath>
      </defs>
      {/* on the floor: the soft shade of his body, a dark core right under him, one under each foot */}
      <g ref={ref('shadow')}>
        <ellipse cy={3} rx={104} ry={20} fill="url(#pp-shadow)" opacity={0.7} />
        <ellipse cy={4} rx={70} ry={11} fill="url(#pp-shadow)" opacity={1} />
      </g>
      {/* placed by the loop under each foot (no offset of their own) */}
      <ellipse ref={ref('footShadowL')} cy={8} rx={36} ry={7} fill="url(#pp-shadow)" />
      <ellipse ref={ref('footShadowR')} cy={8} rx={36} ry={7} fill="url(#pp-shadow)" />
      <g ref={ref('root')} pointerEvents="visiblePainted">
        <g ref={ref('viewFront')}>
        {/* the feet come out from under him: drawn behind the body, never over it */}
        <g ref={ref('feet')}>
          {foot('L')}
          {foot('R')}
        </g>
        {/* the far flipper, once he has turned and it has gone round the back */}
        <g ref={ref('back')}>
          <g ref={ref('flipBackL')} opacity={0}>
            {flipperShape('L')}
          </g>
          <g ref={ref('flipBackR')} opacity={0}>
            {flipperShape('R')}
          </g>
        </g>
        <g ref={ref('body')}>
          <Cel k="body" fill={C.body} tone={TONE.body} stroke={0} />
          {/* the white front, shaded by the body's own light and shadow (not a second, separate
              shading): its reflex, shadow and lit parts are cut by the body's clips */}
          <g clipPath="url(#pp-body-clip)">
            <g ref={ref('bellyA')}>
              <use href="#pp-s-belly" fill={TONE.belly.hi} />
            </g>
            <g clipPath="url(#pp-c-body-hi)">
              <g ref={ref('bellyB')}>
                <use href="#pp-s-belly" fill={TONE.belly.sh} />
              </g>
              <g clipPath="url(#pp-c-body-lit)">
                <g ref={ref('bellyC')}>
                  <use href="#pp-s-belly" fill={C.belly} />
                </g>
              </g>
            </g>
          </g>
          {/* shadows cast on his body: under the beak and the eyes, beside the flippers */}
          <g clipPath="url(#pp-body-clip)" opacity={0.3}>
            <g ref={ref('faceCast')}>
              <g ref={ref('beakCast')}>
                <path d={BEAK} fill={CAST} />
              </g>
              <path d={ell(-23, -207, 20, 23)} fill={CAST} />
              <path d={ell(23, -207, 20, 23)} fill={CAST} />
            </g>
            <g ref={ref('flipCastL')}>
              <path d={FLIPPER_PATH} fill={CAST} />
            </g>
            <g ref={ref('flipCastR')}>
              <path d={FLIPPER_PATH_R} fill={CAST} />
            </g>
          </g>
          <use href="#pp-s-body" fill="none" stroke={C.outline} strokeWidth={OW} strokeLinejoin="round" />
          <g ref={ref('flipL')}>{flipperShape('L', false)}</g>
          <g ref={ref('flipR')}>
            {flipperShape('R', false)}
            {/* the glass of milk, held at the flipper's tip */}
            <g ref={ref('glass')} opacity={0} transform="translate(-6 58) rotate(-20)">
              <clipPath id="pp-glass-clip">
                <path d="M-10 -30 L10 -30 L8 0 L-8 0 Z" />
              </clipPath>
              <g clipPath="url(#pp-glass-clip)">
                <rect x={-12} y={-30} width={24} height={32} fill={C.glass} />
                <rect ref={ref('milk')} x={-12} y={-24} width={24} height={26} fill={C.milk} />
              </g>
              <path d="M-10 -30 L10 -30 L8 0 L-8 0 Z" fill="none" stroke={C.outline} strokeWidth={2.2} strokeLinejoin="round" />
            </g>
          </g>
          {/* the flippers' outlines, only outside the body */}
          <g clipPath="url(#pp-outside-body)">
            <g ref={ref('flipLineL')}>
              <use href="#pp-s-flipL" fill="none" stroke={C.outline} strokeWidth={OW} strokeLinejoin="round" />
            </g>
            <g ref={ref('flipLineR')}>
              <use href="#pp-s-flipR" fill="none" stroke={C.outline} strokeWidth={OW} strokeLinejoin="round" />
            </g>
          </g>
          {(['L', 'R'] as const).map((side) => (
            <g key={side} ref={ref(`flipLow${side}`)}>
              <g clipPath="url(#pp-flip-low)">
                <use href={`#pp-s-flip${side}`} fill="none" stroke={C.outline} strokeWidth={OW * 0.8} strokeLinejoin="round" />
              </g>
            </g>
          ))}
          <g ref={ref('face')}>
            {eye('L')}
            {eye('R')}
            {(['L', 'R'] as const).map((s) => (
              <g key={s} ref={ref(`brow${s}`)}>
                <Brow hiRef={ref(`browHi${s}`)} />
              </g>
            ))}
            <circle ref={ref('cheekL')} cx={-32} cy={-179} r={7.5} fill={C.cheek} opacity={1} />
            <circle ref={ref('cheekR')} cx={32} cy={-179} r={7.5} fill={C.cheek} opacity={1} />
            <g ref={ref('beak')}>
              <g ref={ref('beakClosed')}>
                <Cel k="beak" fill={C.beak} tone={TONE.beak} stroke={OW * 0.8} />
                <path ref={ref('smile')} d="M-13 -184 Q0 -180 13 -184" fill="none" stroke={C.outline} strokeWidth={2.2} strokeLinecap="round" />
              </g>
              <g ref={ref('beakOpen')} opacity={0}>
                <path d="M-13 -184 Q0 -182 13 -184 Q12 -169 0 -165 Q-12 -169 -13 -184 Z" fill={C.mouth} stroke={C.outline} strokeWidth={OW * 0.8} strokeLinejoin="round" />
                <ellipse cx={0} cy={-169} rx={7} ry={3.5} fill={C.tongue} />
                <Cel k="beakTop" fill={C.beak} tone={TONE.beak} stroke={OW * 0.8} />
              </g>
            </g>
          </g>
        </g>
        </g>
        {sideView}
        {backView}
      </g>
    </svg>
  );
}
