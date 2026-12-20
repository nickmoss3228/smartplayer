// components/Home/HubCards.tsx
//
// The hub's cards. Each one is a way into a section and ends in one action;
// what a student has achieved (rank, achievements, charts) stays on the
// profile page. Only the Continue card gets the filled button: one primary
// action per screen (design manifest §5).

import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { IoChevronForward, IoPlay } from 'react-icons/io5';
import MilkGlass from '../Levels/MilkGlass';
import { themes } from '../../modules/levelprogress/themes.levelprogress';
import { buttonPrimary, buttonSecondary } from '../ui/buttonStyles';
import { saveLastLevel, type LevelId } from '../../services/lastLevel';
import { saveShelfBack } from '../../services/shelfBack';
import type { ContinueTarget, StartedStory } from '../../modules/hub/hubData';
import type { OverviewData } from '../../types/Dashboard';
import { formatPartList } from '../../modules/hub/remainingParts';
import { useContinueComic, usePartTitles } from './useHubData';
import { CHARACTER_COVER } from '../../types/storyGroups';
import { ComicBackdrop } from './ComicBackdrop';
import startedPanel from '../../assets/landing/cast/p-love-life-3-01.webp';

const card = 'bg-white rounded-card border border-line';
const eyebrow = 'm-0 font-mono text-[10px] uppercase tracking-[0.16em] text-dim';

const LEVELS: { id: LevelId; fill: number; fatKey: string }[] = [
  { id: 'easy', fill: 0.28, fatKey: 'levels.fatEasy' },
  { id: 'medium', fill: 0.58, fatKey: 'levels.fatMedium' },
  { id: 'hard', fill: 0.92, fatKey: 'levels.fatHard' },
];

/** Parts as segments, never a percentage (design manifest, Dashboard). */
const PartMeter = ({
  total,
  done,
  current,
  accent,
  onDark = false,
}: {
  total: number;
  done: number[];
  current?: number;
  accent: string;
  /** Over a picture: a translucent white track, so it reads on any comic. */
  onDark?: boolean;
}) => (
  <span className="flex gap-1" aria-hidden="true">
    {Array.from({ length: total }, (_, i) => {
      const n = i + 1;
      const isDone = done.includes(n);
      return (
        // The empty track is the dashboard's (bg-black/[0.06]); only the level
        // accent comes in inline, from themes.levelprogress.
        <span
          key={n}
          className={`flex-1 h-1.5 rounded-full ${isDone || n === current ? '' : onDark ? 'bg-white/30' : 'bg-black/[0.06]'}`}
          style={
            isDone
              ? { background: accent }
              : n === current
                ? { boxShadow: `inset 0 0 0 1.5px ${accent}` }
                : undefined
          }
        />
      );
    })}
  </span>
);

// ── Continue ─────────────────────────────────────────────────────────────────

export const ContinueCard = ({ target, loading }: { target: ContinueTarget | null; loading: boolean }) => {
  const { t } = useTranslation();

  if (loading && !target) {
    return (
      <div className="flex h-[84px] items-center gap-3 rounded-card bg-ink/90 p-2.5 animate-pulse" aria-hidden="true">
        <div className="h-16 w-16 flex-none rounded-[14px] bg-white/15" />
        <div className="flex-1">
          <div className="h-2.5 w-20 rounded-[3px] bg-white/20" />
          <div className="mt-2 h-4 w-40 rounded-[3px] bg-white/25" />
        </div>
      </div>
    );
  }

  if (!target) {
    return (
      <Link
        to="/levels"
        className="group flex min-h-[84px] items-center justify-between gap-3 rounded-card bg-ink px-4 py-3 text-white no-underline
          focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal"
      >
        <span className="min-w-0">
          <span className="block font-mono text-[10px] uppercase tracking-[0.16em] text-white/70">{t('hub.continue.startEyebrow')}</span>
          <span className="mt-1 block text-[15px] font-semibold text-white/90">{t('hub.continue.empty')}</span>
        </span>
        <span className="flex h-11 w-11 flex-none items-center justify-center rounded-full bg-white text-ink transition-transform group-hover:scale-105">
          <IoChevronForward className="h-5 w-5" aria-hidden="true" />
        </span>
      </Link>
    );
  }

  if (target.skipped.length === 0) return <ContinueRow target={target} />;

  return (
    <div className="flex flex-col gap-3">
      <ContinueRow target={target} />
      <SkippedParts target={target} />
    </div>
  );
};

/**
 * Under the Continue row, when the part last opened is passed but earlier ones were
 * left behind: which of them to listen to, plus the normal next part as the
 * one filled button.
 */
const SkippedParts = ({ target }: { target: ContinueTarget }) => {
  const { t, i18n } = useTranslation();
  const titles = usePartTitles(target, true);
  const href = (part: number) => `/levels/${target.difficulty}/${target.storyId}/${part}`;
  // With no part after the passed one, the hero points at the first skipped part.
  const next = target.skipped.includes(target.part) ? null : target.part;

  return (
    <div className={`${card} p-4 sm:p-5`}>
      <p className="m-0 text-[15px] font-semibold text-ink">
        {t('skippedParts.prompt', {
          count: target.skipped.length,
          parts: formatPartList(target.skipped, i18n.language),
        })}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        {next !== null && (
          <Link to={href(next)} onClick={() => saveLastLevel(target.difficulty)} className={`${buttonPrimary} w-full sm:w-auto`}>
            {t('skippedParts.next', { part: next })}
            {titles[next] ? ` · ${titles[next]}` : ''}
            <IoChevronForward className="h-4 w-4" aria-hidden="true" />
          </Link>
        )}
        {target.skipped.map((part) => (
          <Link
            key={part}
            to={href(part)}
            onClick={() => saveLastLevel(target.difficulty)}
            className={`${buttonSecondary} min-w-0 max-w-full`}
          >
            <span className="truncate">
              {t('skippedParts.part', { part })}
              {titles[part] ? ` · ${titles[part]}` : ''}
            </span>
          </Link>
        ))}
      </div>
    </div>
  );
};

/**
 * The part to go back to, as one dark row so the penguin's stage below it gets
 * the screen: its comic page as a thumbnail, the story and the part, the part
 * meter, and the play button. The whole row is the link.
 */
const ContinueRow = ({ target }: { target: ContinueTarget }) => {
  const { t } = useTranslation();
  const comic = useContinueComic(target);
  const theme = themes[target.difficulty] ?? themes.easy;
  const fat = LEVELS.find((l) => l.id === target.difficulty)?.fatKey ?? 'levels.fatEasy';
  const isStart = target.source === 'start';
  const partLine = target.totalParts
    ? t('hub.continue.part', { part: target.part, total: target.totalParts })
    : t('hub.continue.partOnly', { part: target.part });

  return (
    <Link
      to={target.href}
      onClick={() => saveLastLevel(target.difficulty)}
      aria-label={`${t(isStart ? 'hub.continue.start' : 'hub.continue.play')}: ${target.title}, ${partLine}`}
      className="group flex min-h-[84px] items-center gap-3 rounded-card bg-ink p-2.5 pr-3 text-white no-underline sm:gap-4 sm:p-3 sm:pr-4
        focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal"
    >
      <span className="relative h-16 w-16 flex-none overflow-hidden rounded-[14px] bg-white/10 sm:h-20 sm:w-28">
        {comic && (
          <img
            src={comic}
            alt=""
            className="absolute inset-0 h-full w-full object-cover object-[50%_30%] transition-transform duration-500 group-hover:scale-[1.06]"
          />
        )}
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="flex items-center gap-2">
          <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-white/70">
            {t(isStart ? 'hub.continue.startEyebrow' : 'hub.continue.eyebrow')}
          </span>
          <span className="hidden items-center gap-1.5 text-[12px] font-semibold text-white/70 sm:flex">
            <span aria-hidden="true" className="h-2 w-2 rounded-full" style={{ background: theme.accent }} />
            {t(fat)} · {t(`levels.${target.difficulty}`)}
          </span>
        </span>
        <span className="truncate text-[16px] font-extrabold leading-tight tracking-[-0.01em] sm:text-lg">{target.title}</span>
        <span className="flex items-center gap-2.5">
          <span className="flex-none text-[12px] text-white/75 tabular-nums">{partLine}</span>
          {target.totalParts ? (
            <span className="block min-w-0 max-w-[140px] flex-1">
              <PartMeter total={target.totalParts} done={target.completedParts} current={target.part} accent="#ffffff" onDark />
            </span>
          ) : null}
        </span>
      </span>
      <span
        aria-hidden="true"
        className="flex h-11 w-11 flex-none items-center justify-center rounded-full bg-white text-ink transition-transform duration-200 group-hover:scale-105"
      >
        <IoPlay className="ml-0.5 h-4 w-4" />
      </span>
    </Link>
  );
};

// ── Words due for review ─────────────────────────────────────────────────────

export const ReviewDueCard = ({ due }: { due: number }) => {
  const { t } = useTranslation();
  return (
    <Link
      to="/review"
      className={`${card} flex items-center justify-between gap-3 px-4 py-3.5 no-underline hover:border-line-strong transition-colors
        focus-visible:outline-2 focus-visible:outline-signal`}
    >
      <span className="min-w-0">
        <span className={`block ${eyebrow}`}>{t('review.eyebrow')}</span>
        <span className="mt-1 block text-[17px] font-extrabold text-ink">{t('review.entryDue', { count: due })}</span>
      </span>
      <IoChevronForward size={18} aria-hidden="true" className="flex-none text-muted" />
    </Link>
  );
};

// ── Levels ───────────────────────────────────────────────────────────────────

export const LevelsCard = ({ overview, current }: { overview: OverviewData | null; current: LevelId | null }) => {
  const { t } = useTranslation();

  return (
    // Three tiles, one per level, each on its story's cover in greyscale under a
    // comic dot screen (ComicBackdrop): the milk glass in a frosted chip at the
    // top, the fat and the progress at the bottom. The level last used wears
    // its accent as a ring. No "all levels" link: the three levels ARE all of
    // them, and the full-screen picker is the «Уровни» tab.
    <ul aria-label={t('hub.levels.title')} className="m-0 grid h-full list-none grid-cols-3 gap-2 p-0 sm:gap-3">
      {LEVELS.map((level) => {
        const info = overview?.[level.id];
        const on = current === level.id;
        const accent = themes[level.id].accent;
        const share = info && info.total > 0 ? Math.min(1, info.completed / info.total) : 0;
        return (
          <li key={level.id} className="h-full">
            <Link
              to={`/levels/${level.id}`}
              onClick={() => {
                saveLastLevel(level.id);
                saveShelfBack('/home');
              }}
              aria-current={on ? 'true' : undefined}
              className="group relative flex h-full min-h-[190px] flex-col overflow-hidden rounded-card bg-ink text-white no-underline
                transition-transform duration-200 active:scale-[0.98]
                focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal"
              style={on ? { boxShadow: `0 0 0 2px ${accent}, 0 8px 24px -8px ${accent}` } : undefined}
            >
              <ComicBackdrop src={CHARACTER_COVER[level.id]} position="50% 25%" fade="both" />
              <span className="relative p-2">
                <span className="hub-chip-glass inline-flex h-11 w-9 items-center justify-center rounded-tile">
                  <MilkGlass fill={level.fill} selected={on} className="h-auto w-6" style={{ color: accent }} />
                </span>
              </span>

              <span className="relative mt-auto p-2.5 sm:p-3">
                <span className="block text-[18px] font-extrabold leading-none tabular-nums">{t(level.fatKey)}</span>
                <span className="mt-1 block truncate text-[12px] font-semibold text-white/85">{t(`levels.${level.id}`)}</span>
                <span className="mt-2 block h-1 overflow-hidden rounded-full bg-white/25" aria-hidden="true">
                  <span className="block h-full rounded-full" style={{ width: `${share * 100}%`, background: accent }} />
                </span>
                <span className="mt-1 block min-h-[1lh] truncate text-[11px] text-white/75 tabular-nums">
                  {!info
                    ? ''
                    : info.completed === 0
                      ? t('hub.levels.notStarted')
                      : t('hub.levels.partsOf', { done: info.completed, total: info.total })}
                </span>
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
};

// ── Started stories ──────────────────────────────────────────────────────────

/**
 * Stories begun and not finished, besides the one Continue offers. Drawn like
 * the hub's black-and-white cards below it (HubMonoCards): a dark card over a
 * greyscale comic panel, each story a glass row with its parts as segments.
 */
export const StartedCard = ({ stories }: { stories: StartedStory[] }) => {
  const { t } = useTranslation();
  if (stories.length === 0) return null;

  return (
    <div className="relative h-full overflow-hidden rounded-card bg-[radial-gradient(120%_100%_at_0%_0%,#2b2b2b_0%,#141414_55%,#0a0a0a_100%)] p-4 text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.12)] sm:p-5">
      <ComicBackdrop src={startedPanel} position="50% 30%" fade="up" dim={0.55} />
      <p className="relative m-0 font-mono text-[10px] uppercase tracking-[0.16em] text-white/65">{t('hub.started.title')}</p>
      <ul className="relative m-0 mt-3 grid list-none grid-cols-1 gap-2 p-0 sm:grid-cols-2">
        {stories.slice(0, 4).map((s) => (
          <li key={`${s.difficulty}/${s.storyId}`}>
            <Link
              to={s.href}
              onClick={() => saveLastLevel(s.difficulty)}
              className="hub-chip-glass flex items-center gap-3 rounded-tile px-3 py-2.5 text-white no-underline transition-transform active:scale-[0.98]
                focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal"
            >
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline justify-between gap-2">
                  <span className="truncate text-[14px] font-bold">{s.title}</span>
                  <span className="flex-shrink-0 text-[12px] tabular-nums text-white/70">
                    {t('hub.levels.partsOf', { done: s.done, total: s.total })}
                  </span>
                </span>
                <span className="mt-2 block">
                  <PartMeter total={s.total} done={Array.from({ length: s.done }, (_, i) => i + 1)} accent="#ffffff" onDark />
                </span>
              </span>
              <IoChevronForward size={16} aria-hidden="true" className="flex-shrink-0 text-white/70" />
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
};
