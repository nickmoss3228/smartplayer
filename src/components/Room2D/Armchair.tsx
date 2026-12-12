import type { MouseEvent, ReactNode } from 'react';
import type { FurnitureLight } from './Furniture';

/**
 * The armchair: a leather wingback (after the user's reference) turned
 * three-quarters toward the fire, painted in the room's style.
 *
 * Every point goes through the room's own camera (`proj`: chair units to
 * stage pixels), so its lines converge like the painting's. Each face is
 * shaded by which way it faces: toward the fire warm and lit, away from it in
 * the shade. Glossy streaks on the rolls and wings, deep diamond tufting with
 * creases round each button, brass nails round the scrolls and along the
 * wings, curved dark wooden legs.
 *
 * The chair's own axes: x to its right, y up, z toward its front; 100 units
 * are a penguin height before ARMCHAIR_SCALE. The origin is on the floor at
 * the middle of its front edge.
 *
 * `part`: the near wing, arm and legs come separately, so the room can put
 * them in front of the penguin when he sits in the chair.
 */

export type V3 = readonly [number, number, number];
export type ChairProjection = (p: V3) => [number, number];

interface Props {
  light: FurnitureLight;
  part: 'main' | 'front';
  proj: ChairProjection;
  /** The chair's turn in the room (radians toward the viewer's left), for its light. */
  turn: number;
  width: number;
  height: number;
  onTap?: (e: MouseEvent) => void;
}

// ── sizes (chair units) ──
const AO = 47; // the arms' outer faces
const AI = 32; // the arms' inner faces (and the seat's sides)
const ARM_Y = 52; // the arms' roll: its centre height, and its radius
const ROLL = 8;
const ARM_Z0 = -2;
const ARM_Z1 = -60;
const SEAT_Y = 47;
const BACK_Z = -56;
const BACK_TOP = (x: number) => 104 + 7 * Math.cos(((x / AI) * Math.PI) / 2); // a gentle camel hump
const BACK_LEAN = (y: number) => BACK_Z - ((y - 40) / 70) * 8;
/** Where the seat is, for the scene: its height in chair units. */
export const ARMCHAIR_SEAT_Y = SEAT_Y + 1;

// ── leather and wood ──
const hex = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const mix = (a: string, b: string, t: number) => {
  const A = hex(a);
  const B = hex(b);
  const k = Math.max(0, Math.min(1, t));
  return `rgb(${A.map((v, i) => Math.round(v + (B[i] - v) * k)).join(',')})`;
};
const tone3 = (c: readonly [string, string, string], l: number) => (l < 0.5 ? mix(c[0], c[1], l * 2) : mix(c[1], c[2], (l - 0.5) * 2));
const LEATHER = ['#1d0c05', '#653014', '#c98447'] as const;
const WOOD = ['#110703', '#341a0b', '#7c4822'] as const;
const BRASS = '#b0844a';
const RIM = '#ffb36b';

function hull(pts: [number, number][]) {
  const p = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o: number[], a: number[], b: number[]) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (src: [number, number][]) => {
    const h: [number, number][] = [];
    for (const q of src) {
      while (h.length >= 2 && cross(h[h.length - 2], h[h.length - 1], q) <= 0) h.pop();
      h.push(q);
    }
    return h;
  };
  const lower = half(p);
  const upper = half([...p].reverse());
  return [...lower.slice(0, -1), ...upper.slice(0, -1)];
}

export default function Armchair({ light, part, proj, turn, width, height, onTap }: Props) {
  // px per chair unit near the chair (for line widths and small details)
  const o = proj([0, 0, -30]);
  const U = Math.abs(proj([0, 100, -30])[1] - o[1]) / 100;
  const sw = (n: number) => Math.max(0.5, n * U);
  const pts2 = (ps: readonly V3[]) => ps.map((p) => proj(p).map((n) => n.toFixed(1)).join(' '));
  const poly = (ps: readonly V3[]) => `M${pts2(ps).join(' L')} Z`;
  const line = (ps: readonly V3[]) => `M${pts2(ps).join(' L')}`;
  const poly2 = (ps: [number, number][]) => `M${ps.map((p) => p.map((n) => n.toFixed(1)).join(' ')).join(' L')} Z`;

  // how much a face catches the fire, from the way it faces (its normal in the chair's axes)
  const RX = -Math.cos(turn);
  const FX = -Math.sin(turn);
  const fire = (nx: number, nz: number, up = 0) => {
    const lam = Math.max(0, (nx * RX + nz * FX) * light.side);
    return Math.min(1, 0.2 + 0.7 * lam * (0.55 + 0.45 * light.warm) + 0.28 * up);
  };
  const leather = (l: number) => tone3(LEATHER, l);
  const wood = (l: number) => tone3(WOOD, l);

  const defs: ReactNode[] = [];
  let gi = 0;
  /** A face's fill: lighter at its top, darker at its foot. */
  const grad = (l: number, pal: (l: number) => string = leather, spread = 0.18) => {
    const id = `wb-${part}-${gi++}`;
    defs.push(
      <linearGradient key={id} id={id} x1={0} x2={0} y1={0} y2={1}>
        <stop offset={0} stopColor={pal(l + spread)} />
        <stop offset={1} stopColor={pal(l - spread)} />
      </linearGradient>,
    );
    return `url(#${id})`;
  };
  /** A soft, plump face: a stroke of its own fill rounds its corners. */
  const face = (key: string, d: string, f: string, round = 2.5) => <path key={key} d={d} fill={f} stroke={f} strokeWidth={sw(round)} strokeLinejoin="round" />;
  const nails = (key: string, ps: V3[]) =>
    ps.map((p, i) => {
      const [x, y] = proj(p);
      return (
        <g key={`${key}${i}`}>
          <circle cx={x} cy={y} r={sw(0.9)} fill={BRASS} />
          <circle cx={x - sw(0.3)} cy={y - sw(0.3)} r={sw(0.38)} fill="#ffe3a6" opacity={0.7} />
        </g>
      );
    });
  const streak = (key: string, ps: V3[], w = 1.6, a = 0.3) => (
    <path key={key} d={line(ps)} stroke="#fff0da" strokeOpacity={a} strokeWidth={sw(w)} strokeLinecap="round" fill="none" filter="url(#wb-blur)" />
  );

  // ── a cabriole leg: a knee swelling out, a slim ankle, a little foot ──
  const leg = (x: number, z: number) => {
    const T = proj([x, 12, z]);
    const B = proj([x, 0, z]);
    // "out": the way the knee bulges, the chair's front in the picture
    const F = proj([x, 6, z + 10]);
    const C0 = proj([x, 6, z]);
    let fx = F[0] - C0[0];
    let fy = F[1] - C0[1];
    const fl = Math.hypot(fx, fy) || 1;
    fx /= fl;
    fy /= fl;
    const w = 4.2 * U;
    const at = (a: number, b: number): [number, number] => [T[0] + (B[0] - T[0]) * b + fx * a * w, T[1] + (B[1] - T[1]) * b + fy * a * w];
    const outline = [at(0.6, 0), at(1.15, 0.3), at(0.5, 0.6), at(0.1, 0.82), at(0.85, 0.96), at(0.95, 1.02), at(-0.4, 1.02), at(-0.45, 0.85), at(-0.45, 0.5), at(-0.7, 0.2), at(-0.6, 0)];
    const l = 0.35 + 0.3 * light.warm;
    return (
      <g key={`leg${x},${z}`}>
        <path d={poly2(outline)} fill={grad(l, wood, 0.25)} stroke={wood(l - 0.15)} strokeWidth={sw(0.6)} strokeLinejoin="round" />
        <path d={`M${at(0.75, 0.08).join(' ')} Q${at(1.05, 0.3).join(' ')} ${at(0.45, 0.55).join(' ')}`} stroke="#d99c62" strokeOpacity={0.4 * (0.4 + light.warm)} strokeWidth={sw(0.9)} fill="none" />
      </g>
    );
  };

  // ── an arm: the side we see, the rolled top, the front with its scroll ──
  const arm = (near: boolean) => {
    const sg = near ? -1 : 1; // the chair's left (near us) or right (far)
    const xo = sg * AO;
    const xi = sg * AI;
    const side = near ? xo : xi; // the near arm shows its outer side, the far one its inner side
    const out: ReactNode[] = [];
    out.push(face('side', poly([[side, 12, ARM_Z0], [side, 12, ARM_Z1], [side, ARM_Y, ARM_Z1], [side, ARM_Y, ARM_Z0]]), grad(fire(-1, 0))));
    // the roll: a cylinder along the arm, swelling out past the side
    const cx = sg * (AO - 4);
    const ring = (z: number) =>
      Array.from({ length: 20 }, (_, i) => {
        const a = (i / 20) * Math.PI * 2;
        return proj([cx + Math.cos(a) * ROLL * 1.1, ARM_Y + Math.sin(a) * ROLL, z]);
      });
    out.push(face('roll', poly2(hull([...ring(ARM_Z0), ...ring(ARM_Z1)])), grad(fire(-1, 0, 0.9) + 0.06, leather, 0.22), 1.5));
    out.push(streak('rollHi', [[cx, ARM_Y + ROLL * 0.8, ARM_Z0 - 4], [cx, ARM_Y + ROLL * 0.8, ARM_Z1 + 5]], 2, 0.3));
    // the front: a panel, and the scroll at the top of it
    const lF = fire(0, 1);
    out.push(face('front', poly([[xo, 12, ARM_Z0], [xi, 12, ARM_Z0], [xi, ARM_Y, ARM_Z0], [xo, ARM_Y, ARM_Z0]]), grad(lF)));
    const scroll: V3[] = Array.from({ length: 24 }, (_, i) => {
      const a = (i / 24) * Math.PI * 2;
      return [cx + Math.cos(a) * ROLL * 1.1, ARM_Y + Math.sin(a) * ROLL, ARM_Z0 + 0.4];
    });
    out.push(face('scroll', poly(scroll), grad(lF + 0.1, leather, 0.16), 1));
    // its pleats, gathered to the middle
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + 0.3;
      out.push(
        <path
          key={`pl${i}`}
          d={line([[cx + Math.cos(a) * 2, ARM_Y + Math.sin(a) * 2, ARM_Z0 + 0.6], [cx + Math.cos(a) * 7.4, ARM_Y + Math.sin(a) * 6.6, ARM_Z0 + 0.6]])}
          stroke="#1a0904"
          strokeOpacity={0.32}
          strokeWidth={sw(0.55)}
          fill="none"
        />,
      );
    }
    // brass nails round the scroll's outer half, then down the front's outer edge
    const nailPts: V3[] = [];
    for (let i = 0; i <= 10; i++) {
      const a = Math.PI / 2 - sg * (i / 10) * Math.PI;
      nailPts.push([cx + Math.cos(a) * ROLL * 0.95, ARM_Y + Math.sin(a) * ROLL * 0.85, ARM_Z0 + 0.7]);
    }
    for (let y = ARM_Y - ROLL - 3; y > 14; y -= 3.3) nailPts.push([xo - sg * 2.5, y, ARM_Z0 + 0.7]);
    out.push(...nails('n', nailPts));
    // the fire's rim on the inner edge, soft dark at its foot
    out.push(<path key="rim" d={line([[xi, 14, ARM_Z0 + 0.6], [xi, ARM_Y - 2, ARM_Z0 + 0.6]])} stroke={RIM} strokeOpacity={0.22 + 0.35 * light.warm} strokeWidth={sw(0.9)} fill="none" />);
    out.push(<path key="ao" d={poly([[side, 12, ARM_Z0], [side, 12, ARM_Z1], [side, 20, ARM_Z1], [side, 20, ARM_Z0]])} fill="#100502" opacity={0.3} />);
    return out;
  };

  // ── a wing: from the back's side, curling forward over the arm ──
  const wing = (near: boolean) => {
    const x = near ? -(AO - 2) : AI + 1; // the near wing's outer face, the far wing's inner face
    // its outline: a smooth curve from behind the back, over a rounded top, down a
    // front edge that swells forward and tucks back to the arm
    const zb = BACK_LEAN(100) - 12;
    const outline: V3[] = [];
    for (let i = 0; i <= 24; i++) {
      const t = i / 24;
      const a = t * Math.PI; // 0: the top at the back, pi: down at the arm
      const y = ARM_Y + ROLL - 1 + (110 - (ARM_Y + ROLL - 1)) * (0.5 + 0.5 * Math.cos(a * 0.92));
      const z = zb + (-36 - zb) * Math.sin(Math.min(Math.PI / 2, a * 1.25)) + 6 * Math.sin(a) * (t > 0.5 ? -1 : 0) - 8 * Math.max(0, t - 0.75) * 4;
      outline.push([x, y, z]);
    }
    outline.push([x, ARM_Y + ROLL - 1, zb + 4], [x, BACK_TOP(AI) - 6, zb]);
    const l = fire(-1, 0) + 0.16 + (near ? 0 : 0.06);
    const out: ReactNode[] = [face('wing', poly(outline), grad(l, leather, 0.3), 3)];
    // its front edge rolls outward: a lighter band with nails, and glossy streaks
    const edge: V3[] = outline.slice(4, 22);
    out.push(<path key="curl" d={line(edge)} stroke={leather(l + 0.3)} strokeOpacity={0.6} strokeWidth={sw(3.2)} strokeLinecap="round" fill="none" />);
    out.push(<path key="curlDk" d={line(edge.map(([px, py, pz]): V3 => [px, py, pz - 4.5]))} stroke="#160803" strokeOpacity={0.3} strokeWidth={sw(1)} fill="none" />);
    out.push(streak('wingHi', outline.slice(3, 14).map(([px, py, pz]): V3 => [px, py - 4, pz - 9]), 3, 0.24));
    out.push(streak('wingHi2', outline.slice(15, 21).map(([px, py, pz]): V3 => [px, py, pz - 7]), 1.6, 0.18));
    const wn: V3[] = edge.filter((_, i) => i % 2 === 0).map(([px, py, pz]): V3 => [px, py, pz - 2.4]);
    out.push(...nails('wn', wn));
    return out;
  };

  const svgStyle = { overflow: 'visible', position: 'absolute', inset: 0, pointerEvents: 'none' } as const;
  const tap = { onClick: onTap, style: { cursor: onTap ? 'pointer' : undefined }, pointerEvents: 'visiblePainted' } as const;

  if (part === 'front') {
    return (
      <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={svgStyle} aria-hidden="true">
        <g {...tap}>
          {leg(-41, -58)}
          {wing(true)}
          {arm(true)}
          {leg(-41, -5)}
        </g>
        <defs>{defs}</defs>
      </svg>
    );
  }

  // ── the back: the tufted face between the wings ──
  const back: ReactNode[] = [];
  const N = 12;
  const facePts: V3[] = [[-AI, 40, BACK_LEAN(40)]];
  for (let i = 0; i <= N; i++) {
    const x = -AI + (i / N) * 2 * AI;
    facePts.push([x, BACK_TOP(x), BACK_LEAN(BACK_TOP(x))]);
  }
  facePts.push([AI, 40, BACK_LEAN(40)]);
  back.push(face('bf', poly(facePts), grad(fire(0, 1) + 0.04, leather, 0.26), 2));
  // deep diamond tufting: buttons, the folds between them, creases round each
  const btn: [number, number][] = [];
  [57, 69, 81, 93].forEach((y, r) => (r % 2 ? [-16, 0, 16] : [-24, -8, 8, 24]).forEach((x) => btn.push([x, y])));
  const at = (x: number, y: number, dz = 0.4): V3 => [x, y, BACK_LEAN(y) + dz];
  for (const [x, y] of btn) {
    for (const [x2, y2] of btn) {
      if (Math.abs(x2 - x) === 8 && y2 - y === 12) {
        back.push(
          <path key={`f${x},${y},${x2}`} d={line([at(x, y), at(x2, y2)])} stroke="#170802" strokeOpacity={0.42} strokeWidth={sw(0.85)} fill="none" />,
          <path key={`h${x},${y},${x2}`} d={line([at(x, y - 1.4), at(x2, y2 - 1.4)])} stroke={leather(0.95)} strokeOpacity={0.2} strokeWidth={sw(1.1)} fill="none" />,
        );
      }
    }
    // the leather puffs up between the buttons: a soft gloss on each diamond
    back.push(streak(`p${x},${y}`, [at(x - 3, y + 6), at(x + 3, y + 6)], 1.7, 0.16));
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      back.push(<path key={`s${x},${y},${i}`} d={line([at(x, y), at(x + Math.cos(a) * 3.2, y + Math.sin(a) * 2.8)])} stroke="#170802" strokeOpacity={0.3} strokeWidth={sw(0.45)} fill="none" />);
    }
    const [bx, by] = proj(at(x, y, 0.5));
    back.push(<circle key={`b${x},${y}`} cx={bx} cy={by} r={sw(0.95)} fill="#2a1206" />, <circle key={`g${x},${y}`} cx={bx - sw(0.3)} cy={by - sw(0.3)} r={sw(0.38)} fill="#ffcf9c" opacity={0.5} />);
  }
  // straight pleats from the lowest buttons down to the seat
  for (const x of [-16, 0, 16]) back.push(<path key={`d${x}`} d={line([at(x, 57), at(x, SEAT_Y + 1)])} stroke="#170802" strokeOpacity={0.25} strokeWidth={sw(0.65)} fill="none" />);
  back.push(<path key="sheen" d={poly(facePts)} fill="url(#wb-sheen)" />);
  back.push(<path key="rim" d={line([at(AI, 42), at(AI, BACK_TOP(AI))])} stroke={RIM} strokeOpacity={0.22 + 0.35 * light.warm} strokeWidth={sw(1.1)} fill="none" />);

  // the base under the seat, the thick seat cushion
  const lF = fire(0, 1);
  const bow = (x: number) => 2.5 * Math.cos(((x / AI) * Math.PI) / 2);
  const xs = Array.from({ length: 11 }, (_, i) => -AI + (i / 10) * 2 * AI);
  const seatFront: V3[] = [...xs.map((x): V3 => [x, 36, bow(x)]), ...[...xs].reverse().map((x): V3 => [x, SEAT_Y, bow(x)])];
  const seatTop: V3[] = [...xs.map((x): V3 => [x, SEAT_Y, bow(x)]), [AI, SEAT_Y + 1, BACK_Z + 2], [-AI, SEAT_Y + 1, BACK_Z + 2]];
  const footprint = hull([proj([-AO - 5, 0, 3]), proj([AO + 5, 0, 3]), proj([AO + 3, 0, -74]), proj([-AO - 3, 0, -74])]);

  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={svgStyle} aria-hidden="true">
      <defs>
        <filter id="wb-blur" x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation={Math.max(0.4, U * 0.7)} />
        </filter>
        <filter id="wb-soft" x="-30%" y="-80%" width="160%" height="260%">
          <feGaussianBlur stdDeviation={U * 3} />
        </filter>
        <filter id="wb-grain" x="-5%" y="-5%" width="110%" height="110%">
          <feTurbulence type="fractalNoise" baseFrequency={0.85} numOctaves={2} seed={5} result="n" />
          <feColorMatrix in="n" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 0.16 0" result="g" />
          <feComposite in="g" in2="SourceGraphic" operator="in" result="gi" />
          <feMerge>
            <feMergeNode in="SourceGraphic" />
            <feMergeNode in="gi" />
          </feMerge>
        </filter>
        <radialGradient id="wb-sheen" cx={0.85} cy={0.3} r={0.8}>
          <stop offset={0} stopColor="#ffb27a" stopOpacity={0.08 + 0.2 * light.warm} />
          <stop offset={1} stopColor="#ffb27a" stopOpacity={0} />
        </radialGradient>
        {defs}
      </defs>
      {/* its contact shadow on the floor */}
      <path d={poly2(footprint)} fill="#0b0503" opacity={0.6} filter="url(#wb-soft)" />
      <g {...tap} filter="url(#wb-grain)">
        {leg(41, -58)}
        {leg(41, -5)}
        {back}
        {wing(false)}
        {arm(false)}
        {face('base', poly([[-AI, 12, -1], [AI, 12, -1], [AI, 37, -1], [-AI, 37, -1]]), grad(lF - 0.16))}
        {nails('bn', Array.from({ length: 15 }, (_, i): V3 => [-AI + 2 + (i / 14) * (2 * AI - 4), 15, -0.5]))}
        {face('st', poly(seatTop), grad(fire(0, 0, 1) + 0.1, leather, 0.12), 3)}
        {face('sf', poly(seatFront), grad(lF + 0.06, leather, 0.16), 3)}
        <path d={line(xs.map((x): V3 => [x, SEAT_Y, bow(x) + 0.4]))} stroke={leather(lF + 0.42)} strokeOpacity={0.55} strokeWidth={sw(1)} fill="none" />
        {streak('seatHi', [[-18, SEAT_Y + 0.5, -12], [14, SEAT_Y + 0.6, -16]], 3, 0.16)}
        {streak('seatFrontHi', [[-20, SEAT_Y - 3, 3], [18, SEAT_Y - 3, 3]], 1.4, 0.18)}
        <path d={line([[AI - 1, 37, 0.6], [AI - 1, SEAT_Y - 1, 0.6]])} stroke={RIM} strokeOpacity={0.22 + 0.35 * light.warm} strokeWidth={sw(1)} fill="none" />
      </g>
    </svg>
  );
}
