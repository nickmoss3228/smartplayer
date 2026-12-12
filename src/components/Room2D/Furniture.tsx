import { useId } from 'react';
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

export default function Furniture({ kind, light, onTap, className, style }: Props) {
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
      {kind === 'armchair' ? null /* the room draws it through its camera (Armchair.tsx) */ : (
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
