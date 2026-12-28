// components/Badges/Medal.tsx
//
// One badge, drawn: the profile's shelf, the window with all 25 and the "new
// badge" card all show this medal. The tier is read from its edge, which gets
// more ornate step by step (a plain disc, then scallops, then a comic burst),
// and from the numeral on its plate, so no tier depends on a colour.
//
// Three states: earned is solid ink; next fills with ink from below, like the
// level glasses; locked is a dashed outline, like the days still to come in the
// streak card. Decorative: the words beside it say the same thing.

import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import type { AchievementCategory, TierKey } from '../../config/achievementsConfig';

export type MedalState = 'earned' | 'next' | 'locked';

const C = 32;
const round = (n: number) => Math.round(n * 100) / 100;
const point = (radius: number, angle: number) =>
  `${round(C + radius * Math.sin(angle))} ${round(C - radius * Math.cos(angle))}`;

const disc = (r: number) => `M${point(r, 0)}A${r} ${r} 0 1 1 ${point(r, Math.PI)}A${r} ${r} 0 1 1 ${point(r, 0)}Z`;

/** `count` round bumps standing on a circle of `radius`. */
const scallops = (count: number, radius: number, bump: number) => {
  const arc = round(2 * radius * Math.sin(Math.PI / count) * bump);
  let d = `M${point(radius, -Math.PI / count)}`;
  for (let i = 0; i < count; i++) d += `A${arc} ${arc} 0 0 1 ${point(radius, ((2 * i + 1) * Math.PI) / count)}`;
  return `${d}Z`;
};

const burst = (count: number, outer: number, inner: number) => {
  let d = '';
  for (let i = 0; i < 2 * count; i++) d += (i ? 'L' : 'M') + point(i % 2 ? inner : outer, (i * Math.PI) / count);
  return `${d}Z`;
};

/** The medal's edge and the width its numeral needs. */
const TIERS: Record<TierKey, { edge: string; plate: number }> = {
  bronze: { edge: disc(27), plate: 18 },
  silver: { edge: scallops(6, 24.5, 0.56), plate: 21 },
  gold: { edge: scallops(10, 26, 0.56), plate: 25 },
  platinum: { edge: scallops(16, 27.5, 0.6), plate: 26 },
  crown: { edge: burst(16, 31, 25.5), plate: 21 },
};

// The surface of the ink inside the next medal: 3 is the medal's top, 61 its
// bottom. It never reaches the top, so only an earned medal looks full.
const levelY = (percent: number) => round(61 - (58 * Math.min(94, Math.max(0, percent))) / 100);

interface Props {
  category: AchievementCategory;
  tier: TierKey;
  state: MedalState;
  /** How far along the next medal is, 0-100. */
  percent?: number;
  className?: string;
}

const Medal = ({ category, tier, state, percent = 0, className = 'w-16' }: Props) => {
  const { t } = useTranslation();
  // React's ids can hold characters that url(#…) does not accept.
  const id = `medal-${useId().replace(/[^\w-]/g, '')}`;
  const { edge, plate } = TIERS[tier];
  const Icon = category.icon;
  const icon = (colour: string) => <Icon x={19} y={16} size={26} className={colour} />;
  const locked = state === 'locked';
  const y = levelY(percent);
  const wave = `M0 ${y}q8 -3 16 0t16 0t16 0t16 0V66H0Z`;

  return (
    <svg viewBox="-1 -1 66 71" aria-hidden="true" className={`block h-auto ${className}`} data-medal={state}>
      {state === 'earned' && (
        <>
          <defs>
            <pattern id={`${id}-dots`} width="5" height="5" patternUnits="userSpaceOnUse">
              <circle cx="2.5" cy="2.5" r="0.8" fill="#fff" fillOpacity="0.2" />
            </pattern>
          </defs>
          <path d={edge} className="fill-ink" />
          <path d={edge} fill={`url(#${id}-dots)`} />
          <circle cx={C} cy="31" r="21.5" fill="none" className="stroke-white" strokeWidth="1.6" />
          {icon('text-white')}
        </>
      )}
      {state === 'next' && (
        <>
          <defs>
            <clipPath id={`${id}-edge`}>
              <path d={edge} />
            </clipPath>
            <clipPath id={`${id}-ink`}>
              <path d={wave} />
            </clipPath>
          </defs>
          <path d={edge} className="fill-white" />
          {icon('text-ink')}
          {percent > 0 && (
            <g clipPath={`url(#${id}-edge)`}>
              <path d={wave} className="fill-ink" />
              {/* The part of the icon under the surface, in white. */}
              <g clipPath={`url(#${id}-ink)`}>{icon('text-white')}</g>
            </g>
          )}
          <path d={edge} fill="none" className="stroke-ink" strokeWidth="2" strokeLinejoin="round" />
        </>
      )}
      {locked && (
        <>
          <path d={edge} className="fill-room stroke-line-strong" strokeWidth="2" strokeDasharray="4 3.2" strokeLinejoin="round" />
          {icon('text-muted')}
        </>
      )}
      <rect
        x={C - plate / 2}
        y="50"
        width={plate}
        height="18"
        rx="9"
        className={`fill-white ${locked ? 'stroke-line-strong' : 'stroke-ink'}`}
        strokeWidth="2"
      />
      <text x={C} y="63.4" textAnchor="middle" fontSize="12" className={`font-extrabold ${locked ? 'fill-dim' : 'fill-ink'}`}>
        {t(`profile.badges.tiers.${tier}`)}
      </text>
    </svg>
  );
};

export default Medal;
