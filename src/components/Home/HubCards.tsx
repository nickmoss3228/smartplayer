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
      <div className={`${card} p-4 sm:p-6 animate-pulse`}>
        <div className="h-3 w-24 bg-gray-200 rounded-[3px]" />
        <div className="mt-3 h-5 w-48 bg-gray-200 rounded-[3px]" />
        <div className="mt-4 h-1.5 bg-gray-200 rounded-full" />
        <div className="mt-5 h-12 bg-gray-200 rounded-[3px]" />
      </div>
    );
  }

  if (!target) {
    return (
      <div className={`${card} p-4 sm:p-6`}>
        <p className={eyebrow}>{t('hub.continue.startEyebrow')}</p>
        <p className="m-0 mt-2 text-[15px] text-dim">{t('hub.continue.empty')}</p>
        <Link to="/levels" className={`${buttonPrimary} mt-5 w-full sm:w-auto sm:px-8`}>
          {t('hub.continue.chooseLevel')}
        </Link>
      </div>
    );
  }

  if (target.skipped.length === 0) return <ContinueHero target={target} />;

  return (
    <div className="flex h-full flex-col gap-3">
      <div className="flex-1">
        <ContinueHero target={target} />
      </div>
      <SkippedParts target={target} />
    </div>
  );
};

/**
 * Under the hero, when the part last opened is passed but earlier ones were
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
 * The part to go back to, over its own comic page; the whole card is the link.
 * The part meter runs along the top, and the title and the play button sit on
 * a dark fade at the bottom, so both read on any picture.
 */
const ContinueHero = ({ target }: { target: ContinueTarget }) => {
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
      className="group relative flex h-full min-h-[240px] sm:min-h-[280px] flex-col overflow-hidden rounded-card bg-ink text-white no-underline
        focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal"
    >
      {comic && (
        <img
          src={comic}
          alt=""
          className="absolute inset-0 h-full w-full object-cover object-[50%_30%] transition-transform duration-700 ease-out group-hover:scale-[1.03]"
        />
      )}
      {/* Dark at the top for the meter and at the bottom for the text, clear in between. */}
      <span
        aria-hidden="true"
        className="absolute inset-0 bg-[linear-gradient(to_bottom,rgba(0,0,0,0.55)_0%,rgba(0,0,0,0.05)_30%,rgba(0,0,0,0.1)_50%,rgba(0,0,0,0.78)_100%)]"
      />

      <span className="relative flex flex-col gap-2.5 p-4 sm:p-5">
        {target.totalParts ? (
          <PartMeter total={target.totalParts} done={target.completedParts} current={target.part} accent="#ffffff" onDark />
        ) : null}
        <span className="flex items-center justify-between gap-3">
          <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-white/80">
            {t(isStart ? 'hub.continue.startEyebrow' : 'hub.continue.eyebrow')}
          </span>
          <span className="flex items-center gap-1.5 rounded-chip bg-black/35 px-2 py-0.5 text-[12px] font-semibold text-white">
            <span aria-hidden="true" className="w-2 h-2 rounded-full" style={{ background: theme.accent }} />
            {t(fat)} · {t(`levels.${target.difficulty}`)}
          </span>
        </span>
      </span>

      <span className="relative mt-auto flex items-end justify-between gap-4 p-4 sm:p-5">
        <span className="min-w-0">
          <span className="block text-xl sm:text-2xl font-extrabold leading-tight tracking-[-0.02em]">{target.title}</span>
          <span className="mt-1 block text-[14px] text-white/80 tabular-nums">{partLine}</span>
        </span>
        <span
          aria-hidden="true"
          className="flex h-12 w-12 sm:h-14 sm:w-14 flex-none items-center justify-center rounded-full bg-white text-ink shadow-lg
            transition-transform duration-200 group-hover:scale-105"
        >
          <IoPlay className="ml-0.5 h-5 w-5 sm:h-6 sm:w-6" />
        </span>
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

export const StartedCard = ({ stories }: { stories: StartedStory[] }) => {
  const { t } = useTranslation();
  if (stories.length === 0) return null;

  return (
    <div className={`${card} p-4 sm:p-6 h-full`}>
      <p className={eyebrow}>{t('hub.started.title')}</p>
      <ul className="m-0 mt-3 p-0 list-none grid grid-cols-1 sm:grid-cols-2 gap-2">
        {stories.slice(0, 4).map((s) => {
          const accent = (themes[s.difficulty] ?? themes.easy).accent;
          return (
            <li key={`${s.difficulty}/${s.storyId}`}>
              <Link
                to={s.href}
                onClick={() => saveLastLevel(s.difficulty)}
                className="flex items-center gap-3 rounded-tile border border-line px-3 py-2.5 hover:border-line-strong transition-colors
                  focus-visible:outline-2 focus-visible:outline-signal"
              >
                <span className="flex-1 min-w-0">
                  <span className="flex items-baseline justify-between gap-2">
                    <span className="truncate text-[14px] font-bold text-ink">{s.title}</span>
                    <span className="flex-shrink-0 text-[12px] text-dim tabular-nums">
                      {t('hub.levels.partsOf', { done: s.done, total: s.total })}
                    </span>
                  </span>
                  <span className="block mt-2">
                    <PartMeter total={s.total} done={Array.from({ length: s.done }, (_, i) => i + 1)} accent={accent} />
                  </span>
                </span>
                <IoChevronForward size={16} aria-hidden="true" className="text-muted flex-shrink-0" />
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
};
