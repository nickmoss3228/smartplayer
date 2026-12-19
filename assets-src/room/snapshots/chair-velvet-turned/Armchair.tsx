import type { ReactNode } from 'react';
import type { FurnitureLight } from './Furniture';
import { ARMCHAIR_TURN } from './furnitureBox';

/**
 * The armchair, turned three-quarters toward the fire, in the painting's
 * style: built from a few 3D blocks (back, arms, seat, base, feet) projected
 * into the picture, so its angle and its light agree everywhere. Each face is
 * shaded by which way it faces: toward the fire it is warm and lit, toward us
 * it falls into the shade. Soft gradients, grain, a warm rim on the edges the
 * fire catches; tufted back, rolled arms with piping, brass nails, turned feet
 * and a plaid cushion.
 *
 * Units: 100 = one penguin height. The origin is on the floor at the middle
 * of the chair's front edge. The chair's own axes: x to its right, y up, z
 * toward its front; it is turned TURN degrees from facing us toward the
 * viewer's left (where the fire is).
 *
 * `part`: the near arm (and the near feet) come separately, so the room can
 * put them in front of the penguin when he sits in the chair.
 */

const TURN = ARMCHAIR_TURN;
const RX = -Math.cos(TURN); // the chair's right, in the room (x right, z toward us)
const RZ = -Math.sin(TURN);
const FX = -Math.sin(TURN); // the chair's front
const FZ = Math.cos(TURN);
/** How much nearer things sit lower in the picture (we look down a little). */
const DEPTH_K = 0.3;

type V3 = readonly [number, number, number];
const P = ([x, y, z]: V3): [number, number] => {
  const wx = x * RX + z * FX;
  const wz = x * RZ + z * FZ;
  return [wx, -y + wz * DEPTH_K];
};
const poly = (pts: V3[]) => `M${pts.map((p) => P(p).map((n) => n.toFixed(2)).join(' ')).join(' L')} Z`;
const line = (pts: V3[]) => `M${pts.map((p) => P(p).map((n) => n.toFixed(2)).join(' ')).join(' L')}`;

// ── sizes ──
const W = 48; // half the width, arms included
const AI = 34; // the arms' inner faces
const ARM_H = 60;
const SEAT_Y = 45;
const BACK_Z = -60;

// ── the velvet, the wood, the brass ──
const hex = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const mix = (a: string, b: string, t: number) => {
  const A = hex(a);
  const B = hex(b);
  return `rgb(${A.map((v, i) => Math.round(v + (B[i] - v) * Math.max(0, Math.min(1, t)))).join(',')})`;
};
const tone3 = (dark: string, base: string, lit: string, l: number) => (l < 0.5 ? mix(dark, base, l * 2) : mix(base, lit, (l - 0.5) * 2));
const VELVET = ['#1c0609', '#6c1f26', '#d77a52'] as const;
const WOOD = ['#22130a', '#5a3218', '#a8693a'] as const;

interface Props {
  light: FurnitureLight;
  part: 'main' | 'front';
  onTap?: () => void;
}

export default function Armchair({ light, part, onTap }: Props) {
  // how much a face catches the fire, from the way it faces (its normal in the chair's axes)
  const fire = (nx: number, nz: number, up = 0) => {
    const wx = nx * RX + nz * FX;
    const lam = Math.max(0, wx * light.side); // facing the fire's side (side -1: it is on the left)
    return Math.min(1, 0.16 + 0.78 * lam * (0.55 + 0.45 * light.warm) + 0.3 * up);
  };
  const velvet = (l: number) => tone3(VELVET[0], VELVET[1], VELVET[2], l);
  const wood = (l: number) => tone3(WOOD[0], WOOD[1], WOOD[2], l);
  const RIM = '#ffb36b';

  const grads: ReactNode[] = [];
  let gi = 0;
  /** A soft, plush face: its fill, and a stroke of the same fill that rounds its corners. */
  const soft = (key: string, d: string, f: string, round = 3) => <path key={key} d={d} fill={f} stroke={f} strokeWidth={round} strokeLinejoin="round" />;
  /** A face's fill: lighter at its top, darker at its foot (the room's soft light, and the floor's dark). */
  const fill = (l: number, palette: (l: number) => string = velvet, spread = 0.18) => {
    const id = `ac-${part}-${gi++}`;
    grads.push(
      <linearGradient key={id} id={id} x1={0} x2={0} y1={0} y2={1}>
        <stop offset={0} stopColor={palette(l + spread)} />
        <stop offset={1} stopColor={palette(l - spread)} />
      </linearGradient>,
    );
    return `url(#${id})`;
  };

  // ── the near feet and arm (in front of a sitting penguin) ──
  const foot = (x: number, z: number, l: number) => {
    const [cx, cy] = P([x, 0, z]);
    return (
      <g key={`${x},${z}`}>
        <path d={`M${cx - 5} ${cy - 7} Q${cx - 6} ${cy - 1} ${cx - 3} ${cy} L${cx + 3} ${cy} Q${cx + 6} ${cy - 1} ${cx + 5} ${cy - 7} Z`} fill={fill(l, wood, 0.22)} />
        <ellipse cx={cx} cy={cy - 7} rx={5.5} ry={1.6} fill={wood(l + 0.25)} />
        <ellipse cx={cx - 1.5} cy={cy - 4} rx={1.2} ry={2} fill="#ffd9a0" opacity={0.25 * l} />
      </g>
    );
  };

  // an arm: its outer or inner side, its rolled top and its front scroll
  const arm = (near: boolean) => {
    const xo = near ? -W : W; // outer face
    const xi = near ? -AI : AI; // inner face
    const zB = -70;
    const roll = 9; // the roll at the top bulges out past the side
    const sideX = near ? xo : xi; // the side we see: the near arm's outer, the far arm's inner
    const sideN = near ? -1 : -1; // both face the chair's left (toward us)
    const lSide = fire(sideN, 0);
    const out: ReactNode[] = [];
    // the side panel, with the roll's curve on top
    const sidePts: V3[] = [];
    sidePts.push([sideX, 6, 0], [sideX, 6, zB]);
    for (let i = 0; i <= 8; i++) {
      const a = (i / 8) * Math.PI;
      sidePts.push([sideX, ARM_H - 4 + Math.sin(a) * 2, zB + (i / 8) * (0 - zB)]);
    }
    out.push(soft('side', poly(sidePts), fill(lSide)));
    if (near) {
      // brass nails along the bottom and up the front edge of the near side
      for (let z = -4; z > zB + 2; z -= 6) {
        const [nx, ny] = P([xo, 11, z]);
        out.push(<circle key={`n${z}`} cx={nx} cy={ny} r={1.25} fill="#c9954f" />, <circle key={`h${z}`} cx={nx - 0.4} cy={ny - 0.4} r={0.5} fill="#ffe2a8" opacity={0.8} />);
      }
      // the fold where the roll turns over
      out.push(<path key="fold" d={line([[xo, ARM_H - 10, -2], [xo, ARM_H - 10, zB + 2]])} stroke="#1a0507" strokeOpacity={0.35} strokeWidth={1.4} fill="none" />);
    }
    // the rolled top: a strip from the outer to the inner edge, lit from above
    const topPts: V3[] = [
      [xo - (near ? roll * 0.3 : -roll * 0.3), ARM_H, 0],
      [xi, ARM_H, 0],
      [xi, ARM_H, zB],
      [xo - (near ? roll * 0.3 : -roll * 0.3), ARM_H, zB],
    ];
    out.push(soft('top', poly(topPts), fill(fire(0, 0, 1) + 0.1, velvet, 0.08), 4));
    out.push(<path key="topHi" d={line([[(xo + xi) / 2, ARM_H + 0.5, -3], [(xo + xi) / 2, ARM_H + 0.5, zB + 4]])} stroke={velvet(0.95)} strokeOpacity={0.45} strokeWidth={2} strokeLinecap="round" fill="none" />);
    // the front: a panel down to the floor, and the scroll of the roll
    const lFront = fire(0, 1);
    const frontPts: V3[] = [
      [xo, 6, 0],
      [xi, 6, 0],
      [xi, ARM_H - 6, 0],
      [xo, ARM_H - 6, 0],
    ];
    out.push(soft('front', poly(frontPts), fill(lFront)));
    const cx = (xo + xi) / 2;
    const scroll: V3[] = [];
    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * Math.PI * 2;
      scroll.push([cx + Math.cos(a) * (W - AI) * 0.62, ARM_H - 5 + Math.sin(a) * 9, 0.5]);
    }
    out.push(<path key="scroll" d={poly(scroll)} fill={fill(lFront + 0.08, velvet, 0.12)} />);
    // the scroll's spiral, and piping round the front
    const spiral: V3[] = [];
    for (let i = 0; i <= 26; i++) {
      const a = (i / 26) * Math.PI * 3.2;
      const r = 6.5 * (1 - i / 32);
      spiral.push([cx + Math.cos(a) * r * 0.9, ARM_H - 5 + Math.sin(a) * r, 0.8]);
    }
    out.push(<path key="spiral" d={line(spiral)} stroke="#1c0508" strokeOpacity={0.45} strokeWidth={1.2} fill="none" />);
    out.push(
      <path key="pipe" d={line([[xo, 7, 0.6], [xo, ARM_H - 8, 0.6]])} stroke={velvet(lFront + 0.35)} strokeOpacity={0.6} strokeWidth={1.2} fill="none" />,
      <path key="pipe2" d={line([[xi, 7, 0.6], [xi, ARM_H - 8, 0.6]])} stroke={velvet(lFront + 0.35)} strokeOpacity={0.6} strokeWidth={1.2} fill="none" />,
    );
    // the fire's rim on the edge it catches
    out.push(<path key="rim" d={line([[near ? xi : xo, 8, 0.8], [near ? xi : xo, ARM_H - 6, 0.8]])} stroke={RIM} strokeOpacity={0.35 + 0.35 * light.warm} strokeWidth={1.3} fill="none" />);
    // soft dark at its foot
    out.push(<path key="ao" d={poly([[sideX, 6, 0], [sideX, 6, zB], [sideX, 16, zB], [sideX, 16, 0]])} fill="#120406" opacity={0.35} />);
    return out;
  };

  if (part === 'front') {
    return (
      <g onClick={onTap} style={{ cursor: onTap ? 'pointer' : undefined }} pointerEvents="visiblePainted">
        <defs>{grads}</defs>
        {foot(-44, -72, fire(-1, 0))}
        {arm(true)}
        {foot(-44, -3, fire(0, 1))}
      </g>
    );
  }

  // ── the rest, back to front ──
  const back: ReactNode[] = [];
  {
    // the back: its front face (tufted), its curved top and its near side; leaning back a little
    const N = 14;
    const topY = (x: number) => 96 + 10 * Math.cos(((x / (W - 2)) * Math.PI) / 2);
    const lean = (y: number) => BACK_Z - ((y - 32) / 74) * 8;
    const face: V3[] = [[-(W - 2), 32, lean(32)]];
    for (let i = 0; i <= N; i++) {
      const x = -(W - 2) + (i / N) * 2 * (W - 2);
      face.push([x, topY(x), lean(topY(x))]);
    }
    face.push([W - 2, 32, lean(32)]);
    const thick = 15;
    const topStrip: V3[] = [];
    for (let i = 0; i <= N; i++) {
      const x = -(W - 2) + (i / N) * 2 * (W - 2);
      topStrip.push([x, topY(x), lean(topY(x))]);
    }
    for (let i = N; i >= 0; i--) {
      const x = -(W - 2) + (i / N) * 2 * (W - 2);
      topStrip.push([x, topY(x) - 2, lean(topY(x)) - thick]);
    }
    const nearSide: V3[] = [
      [-(W - 2), 32, lean(32)],
      [-(W - 2), topY(-(W - 2)), lean(topY(-(W - 2)))],
      [-(W - 2), topY(-(W - 2)) - 2, lean(topY(-(W - 2))) - thick],
      [-(W - 2), 32, lean(32) - thick],
    ];
    back.push(soft('bs', poly(nearSide), fill(fire(-1, 0) - 0.05)));
    back.push(soft('bt', poly(topStrip), fill(fire(0, 0, 1), velvet, 0.06), 4));
    back.push(soft('bf', poly(face), fill(fire(0, 1) + 0.05, velvet, 0.25), 3));
    // the lamp above warms its top
    if (light.lamp) back.push(<path key="bl" d={poly(face)} fill="url(#ac-lampglow)" />);
    // tufting: buttons in a diamond grid over the whole back, the soft creases between them
    // (a dark fold, and a lighter puff just above it), each button a small dimple
    const rows = [46, 58, 70, 82];
    const btn: [number, number][] = [];
    rows.forEach((y, r) => {
      const xs = r % 2 ? [-30, -15, 0, 15, 30] : [-37.5, -22.5, -7.5, 7.5, 22.5, 37.5];
      xs.forEach((x) => btn.push([x, y]));
    });
    btn.forEach(([x, y]) => {
      btn.forEach(([x2, y2]) => {
        if (Math.abs(x2 - x) === 7.5 && y2 - y === 12) {
          back.push(<path key={`c${x},${y},${x2}`} d={line([[x, y, lean(y) + 0.3], [x2, y2, lean(y2) + 0.3]])} stroke="#16040a" strokeOpacity={0.22} strokeWidth={1.3} strokeLinecap="round" fill="none" />);
          back.push(<path key={`d${x},${y},${x2}`} d={line([[x, y - 1.6, lean(y) + 0.4], [x2, y2 - 1.6, lean(y2) + 0.4]])} stroke={velvet(0.95)} strokeOpacity={0.13} strokeWidth={1.6} strokeLinecap="round" fill="none" />);
        }
      });
    });
    btn.forEach(([x, y]) => {
      const [bx, by] = P([x, y, lean(y) + 0.5]);
      back.push(
        <ellipse key={`s${x},${y}`} cx={bx} cy={by + 0.6} rx={2.4} ry={1.6} fill="#16040a" opacity={0.25} />,
        <circle key={`b${x},${y}`} cx={bx} cy={by} r={1.15} fill="#3a0d12" />,
        <circle key={`g${x},${y}`} cx={bx - 0.4} cy={by - 0.4} r={0.5} fill="#ffc2a2" opacity={0.5} />,
      );
    });
    // a soft sheen where the fire falls on the velvet
    back.push(<path key="sheen" d={poly(face)} fill="url(#ac-sheen)" />);
    // piping along the top edge, the fire's rim on its left
    const edge: V3[] = [];
    for (let i = 0; i <= N; i++) {
      const x = -(W - 2) + (i / N) * 2 * (W - 2);
      edge.push([x, topY(x), lean(topY(x)) + 0.3]);
    }
    back.push(<path key="bp" d={line(edge)} stroke={velvet(0.92)} strokeOpacity={0.5} strokeWidth={1.4} fill="none" />);
    back.push(<path key="br" d={line([[W - 2, 34, lean(34) + 0.3], [W - 2, topY(W - 2), lean(topY(W - 2)) + 0.3]])} stroke={RIM} strokeOpacity={0.3 + 0.4 * light.warm} strokeWidth={1.5} fill="none" />);
  }

  // the base under the seat, the seat cushion on it
  const lF = fire(0, 1);
  const base = poly([[-AI, 8, -2], [AI, 8, -2], [AI, 33, -2], [-AI, 33, -2]]);
  // the cushion's front bows out a little in the middle (plump)
  const bow = (x: number) => 3 * Math.cos((x / AI) * (Math.PI / 2));
  const seatFrontPts: V3[] = [[-AI, 32, 0]];
  for (let i = 0; i <= 10; i++) seatFrontPts.push([-AI + (i / 10) * 2 * AI, 32, bow(-AI + (i / 10) * 2 * AI)]);
  seatFrontPts.push([AI, SEAT_Y - 1, 0]);
  for (let i = 10; i >= 0; i--) seatFrontPts.push([-AI + (i / 10) * 2 * AI, SEAT_Y - 1, bow(-AI + (i / 10) * 2 * AI)]);
  const seatFront = poly(seatFrontPts);
  const seatTop: V3[] = [
    [-AI, SEAT_Y - 1, 0],
    [AI, SEAT_Y - 1, 0],
    [AI, SEAT_Y + 1, BACK_Z + 2],
    [-AI, SEAT_Y + 1, BACK_Z + 2],
  ];

  // a plaid cushion leaning in the near back corner
  const cush = (u: number, v: number): V3 => [-30 + u * 26, 46 + v * 26, BACK_Z + 4 + v * 3 - u * 2];
  const cushion = (
    <g>
      <path d={poly([cush(0, 0), cush(1, 0.05), cush(1, 1), cush(0.02, 0.95)])} fill={fill(0.55, (l) => tone3('#5e4c36', '#c9b28c', '#f6e6c6', l), 0.2)} />
      {[0.25, 0.5, 0.75].map((u) => (
        <path key={`u${u}`} d={line([cush(u, 0.04), cush(u, 0.96)])} stroke="#9c2a33" strokeOpacity={0.55} strokeWidth={2} fill="none" />
      ))}
      {[0.33, 0.66].map((v) => (
        <path key={`v${v}`} d={line([cush(0.02, v), cush(0.98, v)])} stroke="#9c2a33" strokeOpacity={0.45} strokeWidth={1.8} fill="none" />
      ))}
      <path d={line([cush(0.02, 0.95), cush(0, 0), cush(1, 0.05)])} stroke={RIM} strokeOpacity={0.35} strokeWidth={1.2} fill="none" />
    </g>
  );

  return (
    <g onClick={onTap} style={{ cursor: onTap ? 'pointer' : undefined }} pointerEvents="visiblePainted">
      <defs>
        {grads}
        <radialGradient id="ac-sheen" cx={0.15} cy={0.3} r={0.75}>
          <stop offset={0} stopColor="#ffb27a" stopOpacity={0.12 + 0.18 * light.warm} />
          <stop offset={1} stopColor="#ffb27a" stopOpacity={0} />
        </radialGradient>
        <radialGradient id="ac-lampglow" cx={0.75} cy={0} r={0.9}>
          <stop offset={0} stopColor="#ffcf8a" stopOpacity={0.4} />
          <stop offset={1} stopColor="#ffcf8a" stopOpacity={0} />
        </radialGradient>
      </defs>
      {foot(44, -72, fire(1, 0))}
      {foot(44, -3, fire(0, 1))}
      {back}
      {arm(false)}
      <path d={base} fill={fill(lF - 0.15)} />
      <path d={line([[-AI, 31, -1.5], [AI, 31, -1.5]])} stroke={velvet(lF + 0.3)} strokeOpacity={0.5} strokeWidth={1.2} fill="none" />
      {soft('st', poly(seatTop), fill(fire(0, 0, 1) + 0.08, velvet, 0.1), 4)}
      {soft('sf', seatFront, fill(lF + 0.05, velvet, 0.12), 3)}
      <ellipse cx={P([6, SEAT_Y, -22])[0]} cy={P([6, SEAT_Y, -22])[1]} rx={18} ry={4} fill={velvet(0.9)} opacity={0.18} />
      <path d={line([[-AI + 1, SEAT_Y - 1, 0.4], [AI - 1, SEAT_Y - 1, 0.4]])} stroke={velvet(lF + 0.4)} strokeOpacity={0.6} strokeWidth={1.3} fill="none" />
      <path d={line([[AI - 1, 33, 0.5], [AI - 1, SEAT_Y - 2, 0.5]])} stroke={RIM} strokeOpacity={0.3 + 0.4 * light.warm} strokeWidth={1.3} fill="none" />
      {cushion}
    </g>
  );
}
