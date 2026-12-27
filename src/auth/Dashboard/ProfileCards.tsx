// auth/Dashboard/ProfileCards.tsx
//
// The cards of the Profile page (/dashboard), in the black-and-white comic
// look of the home hub: ink panels with halftone dots, white cards with a
// heavy ink border. The numbers come from modules/profile/profileModel.

import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { IoChevronForward, IoFlameOutline } from 'react-icons/io5';
import Mascot from '../../components/Mascot/Mascot';
import type { PenguinLook } from '../../config/wardrobeCatalog';
import { WARDROBE_ITEMS } from '../../config/wardrobeCatalog';
import {
  BADGE_TOTAL,
  type Badge,
  type NextBadge,
  type WeekDay,
} from '../../modules/profile/profileModel';
import FeedbackModal from '../../components/Feedback/FeedbackModal';
import Sheet from '../../components/Sheet/Sheet';
import { useExperience } from '../../context/ExperienceContext';
import { useLevelName } from '../../modules/experience/useLevelName';
import { useUnlockNames } from '../../modules/experience/unlocks';
import { levelThresholds, XP_SOURCES } from '../../modules/experience/math';
import { levelPortraitUrl } from '../../components/Penguin/portraits';

const inkPanel = 'relative overflow-hidden rounded-[22px] bg-ink text-white';
const whiteCard = 'rounded-[22px] bg-white border-2 border-ink';
const dots = (
  <span
    aria-hidden="true"
    className="absolute inset-0 pointer-events-none opacity-70"
    style={{
      backgroundImage: 'radial-gradient(rgba(255,255,255,.16) 1px, transparent 1.4px)',
      backgroundSize: '6px 6px',
    }}
  />
);

// ── Hero: the penguin, his level and the XP bar ────────────────────────────

interface HeroProps {
  name: string;
  look: PenguinLook;
  onOpenXp: () => void;
}

export const ProfileHero: React.FC<HeroProps> = ({ name, look, onOpenXp }) => {
  const { t, i18n } = useTranslation();
  const { xp, info } = useExperience();
  const levelName = useLevelName();
  const number = (n: number) => n.toLocaleString(i18n.language);
  return (
    <button
      type="button"
      onClick={onOpenXp}
      aria-haspopup="dialog"
      data-guide="level"
      className={`${inkPanel} block w-full text-left p-[18px] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal`}
      style={{ backgroundImage: 'repeating-linear-gradient(-35deg, rgba(255,255,255,.07) 0 2px, transparent 2px 9px)' }}
    >
      {dots}
      <span className="relative flex items-end gap-4">
        <span className="w-[112px] flex-none">
          <Mascot action="idle" expression="smiling" look={look} className="w-full" />
        </span>
        <span className="min-w-0 flex-1 pb-1">
          <span className="block text-[12px] font-bold uppercase tracking-[0.12em] text-white/75">
            {t('profile.hero.level')}
          </span>
          <span className="block mt-0.5 text-[64px] leading-none font-black tabular-nums">
            {xp === null ? '…' : info.level}
          </span>
          <span className="block mt-1.5 text-[15px] font-semibold">{levelName(info.level)}</span>
          <span className="block text-[13px] text-white/70 truncate">{name}</span>
        </span>
      </span>
      <span className="relative block mt-4">
        <span className="flex justify-between text-[13px] font-semibold tabular-nums">
          {info.isMax ? (
            <span>{t('profile.hero.last')}</span>
          ) : (
            <>
              <span>{t('profile.hero.xpOf', { xp: number(info.into), span: number(info.needed) })}</span>
              <span className="text-white/75">
                {t('profile.hero.toNext', { xp: number(info.needed - info.into), level: info.level + 1 })}
              </span>
            </>
          )}
        </span>
        <span className="block mt-1.5 h-3 rounded-full border-2 border-white bg-white/15 overflow-hidden">
          <span
            className="block h-full bg-white transition-[width] duration-700 ease-out"
            style={{ width: `${info.progress * 100}%` }}
          />
        </span>
        <span className="block mt-2.5 text-[13px] text-white/80">
          {t('profile.hero.total', { xp: number(xp ?? 0) })}
        </span>
      </span>
    </button>
  );
};

// ── XP sheet: where XP comes from ───────────────────────────────────────────

export const XpSheet: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const { t, i18n } = useTranslation();
  const { economy, xp, info, sources } = useExperience();
  const levelName = useLevelName();
  const unlockName = useUnlockNames();
  const number = (n: number) => n.toLocaleString(i18n.language);
  const steps = levelThresholds(economy);
  const { short, long } = economy.sentenceXp;
  const pays: Record<(typeof XP_SOURCES)[number], string> = {
    listening: t('profile.xp.rules.listening', { short, long, seconds: economy.longSentenceSeconds }),
    words: t('profile.xp.rules.words', { xp: economy.wordXp }),
    quizzes: t('profile.xp.rules.quizzes', { xp: economy.quizXp.audio }),
    recording: t('profile.xp.rules.recording', { times: number(economy.recording.xpMultiplier) }),
  };
  return (
    <Sheet onClose={onClose} labelledBy="xp-sheet-title">
      <div className="p-5 overflow-y-auto">
        <h2 id="xp-sheet-title" className="m-0 text-[19px] font-black text-ink">{t('profile.xp.title')}</h2>
        <p className="m-0 mt-1 text-[14px] text-dim">
          {t('profile.xp.levelLine', { level: info.level, xp: number(xp ?? 0) })}
        </p>
        <ul className="m-0 mt-4 p-0 list-none flex flex-col gap-2">
          {XP_SOURCES.map((key) => (
            <li key={key} className="flex items-center gap-3 rounded-[14px] border-2 border-ink px-3 py-2.5">
              <span className="flex-1 min-w-0">
                <span className="block text-[15px] font-bold text-ink">{t(`profile.xp.source.${key}`)}</span>
                <span className="block text-[13px] text-dim">{pays[key]}</span>
              </span>
              <span className="shrink-0 text-[16px] font-black text-ink tabular-nums">{number(sources[key])} XP</span>
            </li>
          ))}
        </ul>
        <p className="m-0 mt-3 text-[13px] text-dim">
          {t('profile.xp.difficulty', {
            medium: number(economy.multiplier.medium),
            hard: number(economy.multiplier.hard),
          })}
        </p>

        <h3 className="m-0 mt-6 text-[17px] font-black text-ink">{t('profile.xp.levels')}</h3>
        <ol className="m-0 mt-3 p-0 list-none flex flex-col">
          {economy.levels.map((level, i) => {
            const reached = info.level >= i + 1;
            return (
              <li key={i} className="flex items-center gap-3 border-t border-ink/15 py-2.5">
                <img
                  src={levelPortraitUrl(i + 1)}
                  alt=""
                  loading="lazy"
                  className={`h-11 w-11 shrink-0 rounded-full border-2 border-ink bg-[#d8ebf6] object-cover ${reached ? '' : 'opacity-45 grayscale'}`}
                />
                <span className="flex-1 min-w-0">
                  <span className="block text-[15px] font-bold text-ink">
                    {i + 1}. {levelName(i + 1)}
                  </span>
                  {level.unlocks.length > 0 && (
                    <span className="block text-[13px] text-dim">{level.unlocks.map((id) => unlockName(id).name).join(', ')}</span>
                  )}
                </span>
                <span className="shrink-0 text-right text-[13px] font-semibold tabular-nums text-ink">
                  {reached ? t('profile.xp.reached') : `${number(steps[i])} XP`}
                </span>
              </li>
            );
          })}
        </ol>
        <p className="m-0 mt-3 text-[13px] text-dim">{t('profile.xp.neverDrops')}</p>
      </div>
    </Sheet>
  );
};

// ── Streak ──────────────────────────────────────────────────────────────────

interface StreakProps {
  current: number;
  longest: number;
  week: WeekDay[];
  goal: number;
}

export const StreakCard: React.FC<StreakProps> = ({ current, longest, week, goal }) => {
  const { t } = useTranslation();
  const today = week.find((d) => d.isToday);
  const doneToday = today?.parts ?? 0;
  return (
    <section data-guide="streak" className={`${whiteCard} p-4`} aria-labelledby="streak-title">
      <div className="flex items-center gap-3.5">
        <div className="w-16 h-16 flex-none rounded-2xl bg-ink text-white flex flex-col items-center justify-center">
          <IoFlameOutline size={22} aria-hidden="true" />
          <span className="text-[20px] font-black leading-none tabular-nums">{current}</span>
        </div>
        <div className="min-w-0 flex-1">
          <h2 id="streak-title" className="m-0 text-[18px] font-extrabold text-ink">
            {current > 0 ? t('profile.streak.days', { count: current }) : t('profile.streak.none')}
          </h2>
          <p className="m-0 mt-0.5 text-[13px] leading-snug text-dim">
            {doneToday >= goal
              ? t('profile.streak.goalDone', { done: doneToday, count: goal })
              : t('profile.streak.goalLeft', { done: doneToday, count: goal })}{' '}
            {longest > 0 && t('profile.streak.best', { count: longest })}
          </p>
        </div>
      </div>
      <ol className="m-0 mt-3.5 p-0 list-none grid grid-cols-7 gap-1.5 text-center">
        {week.map((d) => {
          const on = d.parts > 0;
          return (
            <li key={d.day} className="text-[12px] font-bold text-dim">
              <span
                className={`block h-[34px] rounded-[10px] ${
                  on ? 'bg-ink' : d.isFuture ? 'border-2 border-dashed border-line-strong' : 'border-2 border-line-strong bg-room'
                } ${d.isToday ? 'outline-[3px] outline outline-ink outline-offset-2' : ''}`}
                aria-label={t(on ? 'profile.streak.dayOn' : 'profile.streak.dayOff', {
                  day: t(`profile.streak.weekdays.${d.weekday}`),
                })}
              />
              <span aria-hidden="true">{t(`profile.streak.weekdays.${d.weekday}`)}</span>
            </li>
          );
        })}
      </ol>
      <p className="m-0 mt-2.5 text-[12px] text-dim">{t('profile.streak.cream')}</p>
    </section>
  );
};

// ── Badges ──────────────────────────────────────────────────────────────────

// Four to a row at any phone width: the cells share the card, so the shelf never
// runs past its edge. From sm up each badge has a fixed place of its own.
const badgeCell = 'min-w-0 text-center sm:w-[76px] sm:flex-none';
const badgeName = 'block mt-1.5 text-[11px] sm:text-[12px] font-bold leading-tight [overflow-wrap:anywhere]';

const BadgeMedal: React.FC<{ badge: Badge }> = ({ badge }) => {
  const { t } = useTranslation();
  const Icon = badge.category.icon;
  return (
    <li className={badgeCell}>
      <span
        className="relative mx-auto w-12 h-12 sm:w-16 sm:h-16 rounded-full bg-ink flex items-center justify-center overflow-hidden"
        style={{ boxShadow: 'inset 0 0 0 3px #fff, 0 0 0 2px #111' }}
      >
        {dots}
        <Icon aria-hidden="true" className="relative w-5 h-5 sm:w-[26px] sm:h-[26px] text-white" />
      </span>
      <span className={`${badgeName} text-ink`}>
        {t(`profile.badges.names.${badge.category.key}`, { tier: t(`profile.badges.tiers.${badge.tier.tier}`) })}
      </span>
    </li>
  );
};

interface ShelfProps {
  earned: Badge[];
  next: NextBadge | null;
  onOpenAll: () => void;
}

export const BadgeShelf: React.FC<ShelfProps> = ({ earned, next, onOpenAll }) => {
  const { t } = useTranslation();
  // The newest badges of each kind read best: highest tier last per category.
  const shown = [...earned].reverse().slice(0, 3);
  return (
    <section data-guide="badges" className={`${whiteCard} p-4`} aria-labelledby="badges-title">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="badges-title" className="m-0 text-[18px] font-extrabold text-ink">{t('profile.badges.title')}</h2>
        <button
          type="button"
          onClick={onOpenAll}
          aria-haspopup="dialog"
          className="min-h-[44px] -my-2.5 px-1 text-[13px] font-bold text-ink underline underline-offset-2"
        >
          {t('profile.badges.all', { count: earned.length, total: BADGE_TOTAL })}
        </button>
      </div>
      <ul className="m-0 mt-3 p-0 list-none grid grid-cols-4 gap-1.5 sm:flex sm:gap-2.5">
        {shown.map((b) => (
          <BadgeMedal key={b.id} badge={b} />
        ))}
        {next && (
          <li className={badgeCell}>
            <span
              className="mx-auto w-12 h-12 sm:w-16 sm:h-16 rounded-full flex items-center justify-center"
              style={{ background: `conic-gradient(#111 0 ${next.percent}%, #e4e1da ${next.percent}% 100%)` }}
              role="img"
              aria-label={t('profile.badges.nextAria', { percent: next.percent })}
            >
              <span className="w-[38px] h-[38px] sm:w-[50px] sm:h-[50px] rounded-full bg-white flex items-center justify-center text-[11px] sm:text-[13px] font-black text-ink">
                {next.percent}%
              </span>
            </span>
            <span className={`${badgeName} text-dim`}>
              {t(`profile.badges.names.${next.category.key}`, { tier: t(`profile.badges.tiers.${next.tier.tier}`) })}
            </span>
          </li>
        )}
      </ul>
      {earned.length === 0 && <p className="m-0 mt-2 text-[13px] text-dim">{t('profile.badges.empty')}</p>}
    </section>
  );
};

// ── Wardrobe ────────────────────────────────────────────────────────────────

const COLOURS = WARDROBE_ITEMS.filter((i) => i.slot === 'color');

export const WardrobeCard: React.FC<{ look: PenguinLook; onOpen: () => void }> = ({ look, onOpen }) => {
  const { t } = useTranslation();
  return (
    <section data-guide="wardrobe" className={`${inkPanel} p-4`} aria-labelledby="wardrobe-title">
      {dots}
      <div className="relative flex items-center gap-3.5">
        <div className="min-w-0 flex-1">
          <h2 id="wardrobe-title" className="m-0 text-[18px] font-extrabold">{t('profile.wardrobe.title')}</h2>
          <p className="m-0 mt-1 text-[13px] leading-snug text-white/80">{t('profile.wardrobe.text')}</p>
          <div className="mt-2.5 flex gap-1.5" aria-hidden="true">
            {COLOURS.map((c) => (
              <span
                key={c.id}
                className={`w-[22px] h-[22px] rounded-full border-2 ${look.color === c.id ? 'border-white outline-2 outline outline-white outline-offset-2' : 'border-white/80'}`}
                style={{ background: c.hex }}
              />
            ))}
          </div>
        </div>
        <span className="w-[92px] flex-none">
          <Mascot action="wave" expression="happy" look={look} className="w-full" />
        </span>
      </div>
      <button
        type="button"
        onClick={onOpen}
        aria-haspopup="dialog"
        className="relative mt-3.5 w-full h-12 rounded-[14px] bg-white text-ink text-[15px] font-extrabold hover:bg-white/90 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
      >
        {t('profile.wardrobe.open')}
      </button>
    </section>
  );
};

// ── Small totals and the links out ──────────────────────────────────────────

export const QuickStats: React.FC<{ hours: number; answers: number; stories: number }> = ({ hours, answers, stories }) => {
  const { t } = useTranslation();
  const tiles = [
    { value: t('profile.stats.hoursValue', { count: hours }), label: t('profile.stats.hours') },
    { value: String(answers), label: t('profile.stats.answers') },
    { value: String(stories), label: t('profile.stats.stories') },
  ];
  return (
    <ul className="m-0 p-0 list-none grid grid-cols-3 gap-2">
      {tiles.map((tile) => (
        <li key={tile.label} className="rounded-2xl bg-white border-2 border-ink p-3">
          <span className="block text-[22px] font-black text-ink tabular-nums leading-tight">{tile.value}</span>
          <span className="block mt-0.5 text-[12px] text-dim">{tile.label}</span>
        </li>
      ))}
    </ul>
  );
};

export const SettingsLinks: React.FC = () => {
  const { t } = useTranslation();
  const rows = [
    { to: '/settings', title: t('profile.links.settings'), hint: t('profile.links.settingsHint') },
    { to: '/settings#account', title: t('profile.links.account'), hint: t('profile.links.accountHint') },
  ];
  return (
    <nav data-guide="settings" className={`${whiteCard} overflow-hidden`} aria-label={t('profile.links.label')}>
      {rows.map((r, i) => (
        <Link
          key={r.to}
          to={r.to}
          className={`flex items-center gap-3 px-4 py-3 min-h-[56px] text-ink no-underline hover:bg-room transition-colors ${
            i > 0 ? 'border-t border-line' : ''
          }`}
        >
          <span className="flex-1 min-w-0">
            <span className="block text-[15px] font-bold">{r.title}</span>
            <span className="block text-[13px] text-dim">{r.hint}</span>
          </span>
          <IoChevronForward size={16} aria-hidden="true" className="text-muted" />
        </Link>
      ))}
    </nav>
  );
};

/** The guide and a word to us: they were in the navbar's menu, which a phone no longer has. */
export const HelpLinks: React.FC = () => {
  const { t } = useTranslation();
  const [feedback, setFeedback] = useState(false);
  const row =
    'flex w-full cursor-pointer items-center gap-3 border-0 bg-transparent px-4 min-h-[56px] text-left text-[15px] font-bold text-ink no-underline transition-colors hover:bg-room';
  return (
    <>
      <nav className={`${whiteCard} overflow-hidden`} aria-label={t('profile.links.help')}>
        <Link to="/how-to-use" className={row}>
          <span className="flex-1">{t('navbar.guide')}</span>
          <IoChevronForward size={16} aria-hidden="true" className="text-muted" />
        </Link>
        <button type="button" onClick={() => setFeedback(true)} aria-haspopup="dialog" className={`${row} border-t border-line`}>
          <span className="flex-1">{t('navbar.feedback')}</span>
          <IoChevronForward size={16} aria-hidden="true" className="text-muted" />
        </button>
      </nav>
      {feedback && <FeedbackModal onClose={() => setFeedback(false)} />}
    </>
  );
};
