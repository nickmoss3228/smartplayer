// auth/Dashboard/BadgesSheet.tsx
//
// Every badge there is, on one page: five ladders of five medals, each with the
// number that earns it. The medals, the thresholds and what is left to the next
// one are all here, so nothing opens on top of this window.

import React, { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { IoClose } from 'react-icons/io5';
import Sheet from '../../components/Sheet/Sheet';
import Medal, { type MedalState } from '../../components/Badges/Medal';
import { formatAmount, formatValue } from '../../config/achievementsConfig';
import { BADGE_TOTAL, type BadgeLadder } from '../../modules/profile/profileModel';
import { badgeName, leftToEarn } from './badgeText';

const MEDAL_STATE: Record<BadgeLadder['rungs'][number]['state'], MedalState> = {
  earned: 'earned',
  current: 'next',
  locked: 'locked',
};

interface Props {
  ladders: BadgeLadder[];
  onClose: () => void;
}

const BadgesSheet: React.FC<Props> = ({ ladders, onClose }) => {
  const { t } = useTranslation();
  const closeRef = useRef<HTMLButtonElement>(null);
  const earned = ladders.reduce((sum, ladder) => sum + ladder.earned, 0);

  // The keyboard starts inside the window and goes back to what opened it.
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    closeRef.current?.focus({ preventScroll: true });
    return () => opener?.focus?.({ preventScroll: true });
  }, []);

  return (
    <Sheet
      onClose={onClose}
      labelledBy="badges-sheet-title"
      widthClass="sm:max-w-2xl"
      panelClass="bg-ink rounded-t-[24px] sm:rounded-[24px] sm:border-[3px] border-ink max-h-[90vh] sm:max-h-[88vh]"
      handleClass="bg-white/40"
    >
      <div className="relative flex-shrink-0 bg-ink px-5 pt-4 pb-[18px] text-white">
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(rgba(255,255,255,.16)_1px,transparent_1.4px)] bg-[length:6px_6px]"
        />
        <div className="relative flex items-center justify-between gap-3">
          <h2 id="badges-sheet-title" className="m-0 text-[19px] font-extrabold">{t('profile.badges.title')}</h2>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label={t('profile.badges.close')}
            className="-my-1.5 -mr-2.5 flex h-11 w-11 flex-none cursor-pointer items-center justify-center rounded-full border-0 bg-transparent text-white hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-white"
          >
            <IoClose size={22} aria-hidden="true" />
          </button>
        </div>
        <p className="relative m-0 mt-1.5 flex items-baseline gap-2">
          <span className="text-[44px] font-extrabold leading-none tabular-nums">{earned}</span>
          <span className="text-[15px] font-semibold">{t('profile.badges.collected', { total: BADGE_TOTAL })}</span>
        </p>
        <span aria-hidden="true" className="relative mt-3 block h-3 overflow-hidden rounded-full border-2 border-white bg-white/15">
          <span className="block h-full bg-white" style={{ width: `${(earned / BADGE_TOTAL) * 100}%` }} />
        </span>
      </div>

      <div className="flex-1 overflow-y-auto bg-white px-5">
        {ladders.map(({ category, value, rungs, next }) => {
          const amount = formatAmount(t, category, value);
          return (
            <section
              key={category.key}
              aria-labelledby={`badges-${category.key}`}
              className="flex flex-col gap-3 border-t border-line py-4 first:border-t-0 sm:flex-row sm:items-center sm:gap-5"
            >
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 sm:block sm:w-[190px] sm:flex-none">
                <h3 id={`badges-${category.key}`} className="m-0 text-[16px] font-extrabold text-ink">
                  {badgeName(t, category)}
                </h3>
                <p className="m-0 text-[13px] font-semibold text-ink tabular-nums sm:mt-0.5">
                  {/* The streak ladder counts the longest streak, not today's. */}
                  {category.key === 'studyStreak' ? t('profile.badges.record', { amount }) : amount}
                </p>
                <p className="m-0 mt-0.5 w-full text-[13px] text-dim tabular-nums">
                  {next
                    ? t('profile.badges.toGo', {
                        tier: t(`profile.badges.tiers.${next.tier.tier}`),
                        left: leftToEarn(t, next),
                      })
                    : t('profile.badges.ladderDone')}
                </p>
              </div>
              <ol className="m-0 grid min-w-0 flex-1 list-none grid-cols-5 gap-1 p-0">
                {rungs.map(({ tier, fill, state }) => (
                  <li
                    key={tier.tier}
                    className={`flex min-w-0 flex-col items-center gap-1 text-[12px] font-bold tabular-nums ${
                      state === 'locked' ? 'text-dim' : 'text-ink'
                    }`}
                  >
                    <Medal
                      category={category}
                      tier={tier.tier}
                      state={MEDAL_STATE[state]}
                      percent={fill}
                      className="w-full max-w-[60px] sm:max-w-[66px]"
                    />
                    {/* The row's heading names the unit; only hours need theirs here. */}
                    <span>{category.unitKey === 'hours' ? formatValue(t, category.key, tier.threshold) : tier.threshold}</span>
                    <span className="sr-only">{t(`profile.badges.state.${state}`)}</span>
                  </li>
                ))}
              </ol>
            </section>
          );
        })}
      </div>
    </Sheet>
  );
};

export default BadgesSheet;
