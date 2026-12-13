import { useId, type ReactNode } from 'react';
import { FURNITURE_BOX, furnitureFilter, type FurnitureKind } from './furnitureBox';

/**
 * Furniture cut-outs for the 2D room, drawn to sit in the painting: soft
 * gradients instead of hard outlines, a little grain, lit by the room's light.
 * The fire's side is warm, the far side falls into shadow, the further from
 * the fire the darker, and each casts a soft shadow on the floor away from it.
 *
 * Units: 100 = one penguin height. The origin is on the floor at the front
 * centre of the piece; up is -y.
 */

export interface FurnitureLight {
  /** Which side the fire is on: -1 left, 1 right. */
  side: number;
  /** 0..1 how much warm firelight reaches it. */
  warm: number;
  /** 0..1 how far it is into the room's shadow. */
  dark: number;
  /** A lamp right above it (a warm light on its top). */
  lamp?: boolean;
}

interface Props {
  kind: FurnitureKind;
  light: FurnitureLight;
  /** 0..1 how dark the room is: the tree's lights glow far more at night. */
  night?: number;
  onTap?: () => void;
  className?: string;
  style?: React.CSSProperties;
}

/** A horizontal gradient for one material: the fire's side lit warm, the far side in shadow. */
function Shade({ id, lit, base, dark, light }: { id: string; lit: string; base: string; dark: string; light: FurnitureLight }) {
  const fromLeft = light.side < 0;
  return (
    <linearGradient id={id} x1={fromLeft ? 0 : 1} x2={fromLeft ? 1 : 0} y1={0} y2={0}>
      <stop offset={0} stopColor={lit} />
      <stop offset={0.45} stopColor={base} />
      <stop offset={1} stopColor={dark} />
    </linearGradient>
  );
}

export default function Furniture({ kind, light, night = 1, onTap, className, style }: Props) {
  const uid = useId().replace(/:/g, '');
  const id = (s: string) => `${uid}-${s}`;
  const url = (s: string) => `url(#${id(s)})`;
  const box = FURNITURE_BOX[kind];
  const shadowX = 0; // the contact shadow sits right under it; the room casts the long one away from the fire
  // the room's darkness and the fire's warmth over the whole piece
  const filter = furnitureFilter(light);
  const defs = (
    <>
      {/* painterly grain */}
      <filter id={id('grain')} x="-5%" y="-5%" width="110%" height="110%">
        <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves={2} seed={kind === 'pouf' ? 3 : 7} result="n" />
        <feColorMatrix in="n" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 0.16 0" result="g" />
        <feComposite in="g" in2="SourceGraphic" operator="in" result="gi" />
        <feMerge>
          <feMergeNode in="SourceGraphic" />
          <feMergeNode in="gi" />
        </feMerge>
      </filter>
      <filter id={id('soft')} x="-30%" y="-100%" width="160%" height="300%">
        <feGaussianBlur stdDeviation={3.5} />
      </filter>
      <linearGradient id={id('ao')} x1={0} x2={0} y1={0} y2={1}>
        <stop offset={0.55} stopColor="#120806" stopOpacity={0} />
        <stop offset={1} stopColor="#120806" stopOpacity={0.45} />
      </linearGradient>
      <radialGradient id={id('lamp')} cx={0.5} cy={0} r={0.8}>
        <stop offset={0} stopColor="#ffcf8a" stopOpacity={light.lamp ? 0.45 : 0} />
        <stop offset={1} stopColor="#ffcf8a" stopOpacity={0} />
      </radialGradient>
    </>
  );

  const floorShadow = (rx: number) => (
    <ellipse cx={shadowX} cy={-1} rx={rx} ry={6} fill="#0b0503" opacity={0.6} filter={url('soft')} />
  );

  return (
    <svg
      viewBox={`${box.x} ${box.y} ${box.w} ${box.h}`}
      className={className}
      style={{ overflow: 'visible', filter, ...style }}
      aria-hidden="true"
    >
      {kind === 'armchair' ? null /* the room draws it through its camera (Armchair.tsx) */ : kind === 'tree' ? (
        <Tree id={id} url={url} defs={defs} light={light} night={night} onTap={onTap} floorShadow={floorShadow(56)} />
      ) : (
        <>
          <defs>
            {defs}
            <Shade id={id('knit')} lit="#e3a752" base="#9c6524" dark="#3c220a" light={light} />
          </defs>
          {floorShadow(48)}
          <g filter={url('grain')} onClick={onTap} style={{ cursor: onTap ? 'pointer' : undefined }} pointerEvents="visiblePainted">
            <path d="M-39 -5 C-44 -18 -42 -33 -35 -38 Q0 -45 35 -38 C42 -33 44 -18 39 -5 Q0 3 -39 -5 Z" fill={url('knit')} />
            <clipPath id={id('poufClip')}>
              <path d="M-39 -5 C-44 -18 -42 -33 -35 -38 Q0 -45 35 -38 C42 -33 44 -18 39 -5 Q0 3 -39 -5 Z" />
            </clipPath>
            <g clipPath={url('poufClip')}>
              {/* knitted ribs, bulging with the body */}
              {[-36, -27, -18, -9, 0, 9, 18, 27, 36].map((x) => (
                <g key={x}>
                  <path d={`M${x * 0.92} -42 Q${x * 1.12} -21 ${x * 0.95} 2`} stroke="#4a2c0c" strokeOpacity={0.35} strokeWidth={2.2} fill="none" />
                  <path
                    d={`M${x * 0.92 + 3.4} -42 Q${x * 1.12 + 3.8} -21 ${x * 0.95 + 3.4} 2`}
                    stroke="#fff0c8"
                    strokeOpacity={0.14}
                    strokeWidth={1.6}
                    strokeDasharray="2.4 2.2"
                    fill="none"
                  />
                </g>
              ))}
              <rect x={-50} y={-48} width={100} height={56} fill={url('ao')} />
            </g>
            {/* the top, almost edge-on from down here */}
            <ellipse cx={0} cy={-39} rx={35} ry={3.6} fill="#c08a3e" />
            <ellipse cx={0} cy={-39} rx={35} ry={3.6} fill={url('knit')} opacity={0.6} />
            <circle cx={0} cy={-39.5} r={2.4} fill="#7a4c18" opacity={0.6} />
          </g>
        </>
      )}
    </svg>
  );
}

// ── the Christmas tree ──

/** A tier of boughs: a soft cone whose lower edge droops in scallops, one per bough. */
function tierPath(top: number, bottom: number, half: number, bumps: number) {
  const w = (2 * half) / bumps;
  let d = `M0 ${top} Q${(-half * 0.35).toFixed(1)} ${(top + (bottom - top) * 0.45).toFixed(1)} ${-half} ${bottom}`;
  for (let i = 0; i < bumps; i++) {
    const x0 = -half + i * w;
    d += ` Q${(x0 + w / 2).toFixed(1)} ${(bottom + 7).toFixed(1)} ${(x0 + w).toFixed(1)} ${(bottom - (i === bumps - 1 ? 0 : 2.5)).toFixed(1)}`;
  }
  d += ` Q${(half * 0.35).toFixed(1)} ${(top + (bottom - top) * 0.45).toFixed(1)} 0 ${top} Z`;
  return d;
}

/** The tiers, top to bottom: where each starts and ends, and its half width at the bottom. */
const TIERS = [
  { top: -186, bottom: -140, half: 25, bumps: 3 },
  { top: -160, bottom: -108, half: 38, bumps: 4 },
  { top: -130, bottom: -72, half: 51, bumps: 5 },
  { top: -98, bottom: -34, half: 64, bumps: 6 },
];

/** Inside the tree's outline at height y (with a margin), for placing lights and baubles. */
function halfAt(y: number) {
  for (const t of [...TIERS].reverse()) if (y > t.top + 8 && y < t.bottom - 3) return ((y - t.top) / (t.bottom - t.top)) * t.half * 0.82;
  return 0;
}

/** A fixed scatter (the same every render): lights along garland-like rows, baubles between. */
function scatter(n: number, seed: number, y0: number, y1: number) {
  let s = seed;
  const rnd = () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
  const out: { x: number; y: number; r: number }[] = [];
  for (let i = 0; out.length < n && i < n * 20; i++) {
    const y = y0 + rnd() * (y1 - y0);
    const h = halfAt(y);
    if (h < 6) continue;
    const x = (rnd() * 2 - 1) * h;
    if (out.some((o) => Math.hypot(o.x - x, o.y - y) < 9)) continue;
    out.push({ x, y, r: rnd() });
  }
  return out;
}

const LIGHTS = scatter(30, 11, -176, -40);
const BAUBLES = scatter(13, 29, -150, -42);
const LIGHT_COLORS = ['#ffd27a', '#ff8a5c', '#9fd0ff', '#ffe9a8', '#ff7aa8'];
const BAUBLE_COLORS = [
  ['#c8343a', '#ff8a7a'],
  ['#d9a63a', '#ffe7a0'],
  ['#3d6fc2', '#a9c8ff'],
  ['#c8343a', '#ff8a7a'],
];

function Tree({
  id,
  url,
  defs,
  light,
  night,
  onTap,
  floorShadow,
}: {
  id: (s: string) => string;
  url: (s: string) => string;
  defs: ReactNode;
  light: FurnitureLight;
  night: number;
  onTap?: () => void;
  floorShadow: ReactNode;
}) {
  const glow = 0.3 + 0.7 * night; // the lights' halo: strong in the dark, faint by day
  return (
    <>
      <defs>
        {defs}
        <Shade id={id('needles')} lit="#4f8a4a" base="#2a5a33" dark="#10291a" light={light} />
        <Shade id={id('tub')} lit="#b8783f" base="#7a4a22" dark="#2e1a0b" light={light} />
        <filter id={id('halo')} x="-200%" y="-200%" width="500%" height="500%">
          <feGaussianBlur stdDeviation={2.6} />
        </filter>
        <radialGradient id={id('star')}>
          <stop offset={0} stopColor="#fff3c4" stopOpacity={0.9 * glow} />
          <stop offset={1} stopColor="#ffcf6a" stopOpacity={0} />
        </radialGradient>
      </defs>
      <style>{`
@keyframes ft-twinkle { 0%,100% { opacity: 1 } 45% { opacity: .35 } 60% { opacity: .9 } }
`}</style>
      {floorShadow}
      <g filter={url('grain')} onClick={onTap} style={{ cursor: onTap ? 'pointer' : undefined }} pointerEvents="visiblePainted">
        {/* the trunk, and the wooden tub it stands in, banded with iron */}
        <rect x={-5} y={-40} width={10} height={16} fill="#3a2412" />
        <path d="M-21 -26 L21 -26 L17 0 Q0 3 -17 0 Z" fill={url('tub')} />
        <path d="M-20.4 -20 L20.4 -20" stroke="#1f1610" strokeOpacity={0.7} strokeWidth={2.2} />
        <path d="M-18 -6 L18 -6" stroke="#1f1610" strokeOpacity={0.7} strokeWidth={2.2} />
        <ellipse cx={0} cy={-26} rx={21} ry={3} fill="#2a180b" />
        {/* the boughs, back tiers first */}
        {[...TIERS].reverse().map((t, i) => (
          <g key={t.top}>
            <path d={tierPath(t.top, t.bottom, t.half, t.bumps)} fill={url('needles')} />
            {/* needles: short dark strokes down each bough, and a lighter tip on the lit side */}
            {Array.from({ length: t.bumps * 2 + 1 }, (_, j) => {
              const x = -t.half + ((j + 0.5) / (t.bumps * 2 + 1)) * 2 * t.half;
              const y = t.bottom - 3;
              return (
                <path
                  key={j}
                  d={`M${(x * 0.45).toFixed(1)} ${(t.top + (t.bottom - t.top) * 0.35).toFixed(1)} Q${(x * 0.8).toFixed(1)} ${(y - 8).toFixed(1)} ${x.toFixed(1)} ${y.toFixed(1)}`}
                  stroke={j % 2 ? '#0c2214' : '#6fa864'}
                  strokeOpacity={j % 2 ? 0.45 : 0.22}
                  strokeWidth={1.4}
                  fill="none"
                />
              );
            })}
            {/* each tier shades the one below it */}
            {i < TIERS.length - 1 && <path d={`M${-t.half * 0.8} ${t.bottom - 34} Q0 ${t.bottom - 24} ${t.half * 0.8} ${t.bottom - 34}`} stroke="#07160c" strokeOpacity={0.3} strokeWidth={5} fill="none" filter={url('soft')} />}
          </g>
        ))}
        {/* a gold garland swagged across each tier */}
        {TIERS.map((t) => {
          const y = t.top + (t.bottom - t.top) * 0.62;
          const h = halfAt(y) * 1.05;
          return (
            <path
              key={`g${t.top}`}
              d={`M${-h} ${y - 6} Q0 ${y + 9} ${h} ${y - 2}`}
              stroke="#e8c25a"
              strokeOpacity={0.85}
              strokeWidth={2}
              strokeDasharray="1.6 1.4"
              fill="none"
            />
          );
        })}
        {/* baubles, with a glint toward the light */}
        {BAUBLES.map((b, i) => {
          const [c, hi] = BAUBLE_COLORS[i % BAUBLE_COLORS.length];
          const rr = 3.6 + b.r * 1.6;
          return (
            <g key={`b${i}`}>
              <circle cx={b.x} cy={b.y} r={rr} fill={c} />
              <circle cx={b.x + light.side * -rr * 0.35} cy={b.y - rr * 0.35} r={rr * 0.35} fill={hi} opacity={0.85} />
            </g>
          );
        })}
        {/* the string of lights: a soft halo each, twinkling out of step */}
        {LIGHTS.map((l, i) => {
          const c = LIGHT_COLORS[i % LIGHT_COLORS.length];
          const anim = { animation: `ft-twinkle ${(2.2 + l.r * 2.4).toFixed(2)}s ease-in-out ${(-l.r * 4).toFixed(2)}s infinite` };
          return (
            <g key={`l${i}`} className="r2-anim" style={anim}>
              <circle cx={l.x} cy={l.y} r={4.2} fill={c} opacity={0.75 * glow} filter={url('halo')} />
              <circle cx={l.x} cy={l.y} r={1.5} fill="#fffbe8" />
            </g>
          );
        })}
        {/* the star on top */}
        <circle cx={0} cy={-190} r={16} fill={url('star')} />
        <path
          d="M0 -199 L2.6 -192.4 L9.5 -192 L4.1 -187.6 L5.9 -180.9 L0 -184.7 L-5.9 -180.9 L-4.1 -187.6 L-9.5 -192 L-2.6 -192.4 Z"
          fill="#f6cf55"
          stroke="#a0731a"
          strokeWidth={0.8}
        />
      </g>
    </>
  );
}
