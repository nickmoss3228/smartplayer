// components/Kopilka/KopilkaCards.tsx
//
// The копилка page's top: the jar (how many words, the next milestone, what is
// mastered and due) and Today (the spaced review, plus the word game and the
// dictation on a set of words). Black and white like the hub's cards: black
// cards, white type, Leo's comic panel in greyscale.

import { useId } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { IoChevronForward, IoCreateOutline, IoGridOutline } from 'react-icons/io5';
import { MILESTONES, jarProgress, type StageBucket } from '../../modules/vocab/kopilkaModel';
import leoSketch from '../../assets/landing/cast/leo-sketch.webp';

const mono = 'font-mono text-[12px] uppercase tracking-[0.08em]';

/** A stage drawn by shape, not colour: empty, half, full. */
export const StageDot = ({ bucket, className = '' }: { bucket: StageBucket; className?: string }) => (
  <span
    aria-hidden="true"
    className={`inline-block h-[9px] w-[9px] flex-none rounded-full ${
      bucket === 'mastered'
        ? 'bg-current'
        : bucket === 'reviewing'
          ? 'border-[1.5px] border-current bg-[linear-gradient(90deg,currentColor_50%,transparent_50%)]'
          : 'border-[1.5px] border-current'
    } ${className}`}
  />
);

/** The jar, filled to `fill` (0..1), with a few word slips in the milk. */
const Jar = ({ fill, label }: { fill: number; label: string }) => {
  const clip = useId();
  // The inside runs from y=24 to y=112.
  const top = 112 - Math.round(88 * Math.max(0, Math.min(1, fill)));
  return (
    <svg width="92" height="118" viewBox="0 0 92 118" role="img" aria-label={label} className="flex-none">
      <rect x="22" y="4" width="48" height="13" rx="3" fill="none" stroke="#fff" strokeWidth="2.5" />
      <path d="M16 22h60v78a14 14 0 0 1-14 14H30a14 14 0 0 1-14-14z" fill="none" stroke="#fff" strokeWidth="2.5" />
      <clipPath id={clip}>
        <path d="M18 24h56v76a12 12 0 0 1-12 12H30a12 12 0 0 1-12-12z" />
      </clipPath>
      <g clipPath={`url(#${clip})`}>
        <rect x="16" y={top} width="62" height={118 - top} fill="#e9e9e9" className="transition-[y,height] duration-700" />
        {fill > 0.15 && (
          <g fill="#111" opacity="0.18">
            <rect x="24" y={Math.max(top + 6, 68)} width="18" height="9" rx="2" />
            <rect x="46" y={Math.max(top + 10, 72)} width="22" height="9" rx="2" />
            <rect x="28" y={Math.max(top + 22, 86)} width="24" height="9" rx="2" />
            <rect x="34" y="98" width="20" height="9" rx="2" />
          </g>
        )}
      </g>
    </svg>
  );
};

/** Where `count` sits on a bar of equal steps ending at each milestone (0..1). */
const milestoneShare = (count: number) => {
  const steps = MILESTONES.length;
  for (let i = 0; i < steps; i++) {
    const from = i === 0 ? 0 : MILESTONES[i - 1];
    const to = MILESTONES[i];
    if (count < to) return (i + (count - from) / (to - from)) / steps;
  }
  return 1;
};

export const KopilkaHero = ({
  count,
  mastered,
  due,
}: {
  count: number;
  /** null for a guest: the server keeps the stages. */
  mastered: number | null;
  due: number | null;
}) => {
  const { t } = useTranslation();
  const { goal, left, fill, reached } = jarProgress(count);
  const full = left === 0;

  return (
    <section
      aria-label={t('kopilka.title')}
      className="flex flex-col gap-4 rounded-card bg-[radial-gradient(120%_100%_at_0%_0%,#2b2b2b_0%,#141414_55%,#0a0a0a_100%)] p-4 text-white sm:p-5"
    >
      <div className="flex items-center gap-4 sm:gap-5">
        <Jar fill={fill} label={t('kopilka.hero.jar', { percent: Math.round(fill * 100) })} />
        <div className="min-w-0">
          <p className={`m-0 ${mono} text-white/60`}>{t('kopilka.title')}</p>
          <p className="m-0 mt-1 text-[32px] font-extrabold leading-none tracking-[-0.03em] sm:text-4xl">
            {t('kopilka.words', { count })}
          </p>
          <p className="m-0 mt-1.5 text-[13px] text-white/75">
            {full ? t('kopilka.hero.full', { goal }) : t('kopilka.hero.goal', { goal, left })}
          </p>
        </div>
      </div>

      {/* Five equal steps, each filling within its own range, so the bar and
          the numbers under it line up. */}
      <div aria-hidden="true">
        <div className="relative h-1.5 rounded-full bg-white/15">
          <div
            className="absolute inset-y-0 left-0 rounded-full bg-white transition-[width] duration-700"
            style={{ width: `${milestoneShare(count) * 100}%` }}
          />
        </div>
        <div className="mt-1.5 grid grid-cols-5 text-right text-[12px] font-semibold tabular-nums">
          {MILESTONES.map((m) => (
            <span key={m} className={reached.includes(m) ? 'text-white' : 'text-white/50'}>
              {m}
            </span>
          ))}
        </div>
      </div>

      <dl className="m-0 grid grid-cols-3 gap-2">
        {[
          { n: count, label: t('kopilka.hero.collected') },
          { n: mastered, label: t('kopilka.hero.mastered') },
          { n: due, label: t('kopilka.hero.dueToday') },
        ].map(({ n, label }) => (
          <div key={label} className="flex flex-col-reverse rounded-tile bg-white/[0.08] px-3 py-2.5">
            <dt className="mt-0.5 text-[12px] text-white/70">{label}</dt>
            <dd className="m-0 text-xl font-extrabold tabular-nums">{n ?? '–'}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
};

export type PracticeSet = 'due' | 'marks' | 'newest';

/**
 * Today: the words due in the spaced review (the one primary button, it pays
 * milk), and two more ways to practise a set of words: the word game and the
 * dictation. Gap-fill is not here: it needs a part's own audio and timings.
 */
export const TodayCard = ({
  due,
  nextWhen,
  practiceSet,
  practiceCount,
  onGame,
  onDictation,
}: {
  due: number;
  /** «через 3 дня», when nothing is due and something is scheduled. */
  nextWhen: string | null;
  practiceSet: PracticeSet;
  practiceCount: number;
  onGame: () => void;
  onDictation: () => void;
}) => {
  const { t } = useTranslation();
  const chip =
    'inline-flex min-h-10 items-center gap-1.5 rounded-full border border-white/35 bg-white/[0.12] px-3.5 text-[13px] font-semibold text-white transition-colors hover:bg-white/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal disabled:opacity-40';

  return (
    <section aria-label={t('kopilka.today.eyebrow')} className="relative overflow-hidden rounded-card bg-[#0a0a0a] text-white">
      <img
        src={leoSketch}
        alt=""
        aria-hidden="true"
        className="absolute inset-0 h-full w-full object-cover object-[70%_35%] grayscale"
      />
      <span
        aria-hidden="true"
        className="absolute inset-0 bg-[linear-gradient(to_right,rgba(0,0,0,0.9)_0%,rgba(0,0,0,0.62)_55%,rgba(0,0,0,0.25)_100%)]"
      />
      <div className="relative flex flex-col gap-3 p-4 sm:p-5">
        <p className={`m-0 ${mono} text-white/65`}>{t('kopilka.today.eyebrow')}</p>
        <div className="max-w-[300px]">
          <p className="m-0 text-2xl font-extrabold leading-tight tracking-[-0.02em]">
            {due > 0 ? t('kopilka.today.due', { count: due }) : t('kopilka.today.none')}
          </p>
          <p className="m-0 mt-1.5 text-[13px] leading-snug text-white/80">
            {due > 0 ? t('kopilka.today.dueHint') : nextWhen ? t('kopilka.today.next', { when: nextWhen }) : t('kopilka.today.noneHint')}
          </p>
        </div>
        {due > 0 && (
          <Link
            to="/review"
            className="inline-flex min-h-[46px] items-center gap-2 self-start rounded-full bg-white px-5 text-[15px] font-bold text-ink no-underline transition-opacity hover:opacity-90
              focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal"
          >
            {t('kopilka.today.review')}
            <IoChevronForward size={16} aria-hidden="true" />
          </Link>
        )}
        {practiceCount > 0 && (
          <div>
            <p className="m-0 mb-2 text-[12px] text-white/70">{t(`kopilka.today.set.${practiceSet}`)}</p>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={onGame} className={chip}>
                <IoGridOutline size={15} aria-hidden="true" />
                {t('kopilka.today.game')}
              </button>
              <button type="button" onClick={onDictation} className={chip}>
                <IoCreateOutline size={15} aria-hidden="true" />
                {t('kopilka.today.dictation')}
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
