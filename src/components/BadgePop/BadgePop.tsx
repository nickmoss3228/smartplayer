// components/BadgePop/BadgePop.tsx
//
// "Новый значок": when a badge has been earned since the last look, the
// penguin presents it, wherever in the app the learner is. Mounted once in
// App. It checks the achievement stats on arrival and after page changes (at
// most every 30 s), and remembers per account and device which badges it has
// already shown. The first check on a device only takes note of what is
// already earned, so nobody is greeted by a pile of old badges.

import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import Mascot from '../Mascot/Mascot';
import { useAuth } from '../../context/AuthContext';
import { useBackLayer } from '../../hooks/useBackNav';
import { usePenguin } from '../../context/PenguinContext';
import { fetchAchievements } from '../../services/achievementServices';
import { getTotalListeningSeconds } from '../../hooks/useListeningTimer';
import { earnedBadges, nextBadge, type Badge, type BadgeValues } from '../../modules/profile/profileModel';

const CHECK_GAP_MS = 30_000;
const seenKey = (userId: string) => `malako.badges.seen.${userId}`;

const readSeen = (userId: string): Set<string> | null => {
  try {
    const raw = localStorage.getItem(seenKey(userId));
    return raw ? new Set(JSON.parse(raw) as string[]) : null;
  } catch {
    return null;
  }
};
const writeSeen = (userId: string, ids: Iterable<string>) => {
  try {
    localStorage.setItem(seenKey(userId), JSON.stringify([...ids]));
  } catch {
    // storage off: the same badge may be presented again, nothing worse
  }
};

const BadgePop = () => {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { look } = usePenguin();
  const { pathname } = useLocation();
  // A badge found while a penguin tour is on screen waits (pending) until the
  // tour closes: two overlays at once would bury both.
  const [pending, setPending] = useState<{ badge: Badge; next: string | null } | null>(null);
  const [shown, setShown] = useState<{ badge: Badge; next: string | null } | null>(null);
  const lastCheck = useRef(0);
  const okRef = useRef<HTMLButtonElement>(null);
  const userId = user?.id ?? '';
  useBackLayer(shown !== null, () => setShown(null));

  const check = useCallback(async () => {
    if (!userId) return;
    const token = localStorage.getItem('token');
    if (!token) return;
    lastCheck.current = Date.now();
    try {
      const { stats } = await fetchAchievements(token);
      const values: BadgeValues = {
        listeningTime: Math.max(getTotalListeningSeconds(), stats.listeningSeconds ?? 0),
        questionsAnswered: stats.questionsAnswered,
        studyStreak: stats.longestStreak,
        storiesListened: stats.uniqueStoriesCount,
        wordsLearned: stats.wordsLearned,
      };
      const earned = earnedBadges(values);
      const seen = readSeen(userId);
      writeSeen(userId, earned.map((b) => b.id));
      if (!seen) return;
      const fresh = earned.filter((b) => !seen.has(b.id));
      if (!fresh.length) return;
      // Several at once: the biggest one, the last in tier order.
      const badge = fresh[fresh.length - 1];
      const nb = nextBadge(values);
      setPending({
        badge,
        next: nb
          ? t(`profile.badges.names.${nb.category.key}`, { tier: t(`profile.badges.tiers.${nb.tier.tier}`) })
          : null,
      });
    } catch {
      // offline or signed out: try again on a later page
    }
  }, [userId, t]);

  useEffect(() => {
    if (!pending) return;
    const tourOpen = () => document.querySelector('[data-penguin-guide]') !== null;
    const reveal = () => {
      setShown(pending);
      setPending(null);
    };
    // Checked once a second, starting a moment late: a page's tour opens by
    // itself once its data is in, which may be just after this check.
    const timer = window.setInterval(() => {
      if (!tourOpen()) {
        window.clearInterval(timer);
        reveal();
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [pending]);

  useEffect(() => {
    if (!userId || shown || pending) return;
    if (Date.now() - lastCheck.current < CHECK_GAP_MS) return;
    void check();
  }, [pathname, userId, check, shown, pending]);

  useEffect(() => {
    if (!shown) return;
    okRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShown(null);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [shown]);

  if (!shown) return null;
  const { badge, next } = shown;
  const Icon = badge.category.icon;
  const name = t(`profile.badges.names.${badge.category.key}`, { tier: t(`profile.badges.tiers.${badge.tier.tier}`) });

  return createPortal(
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-[rgba(10,12,14,0.66)] dialog-backdrop-in" onClick={() => setShown(null)} />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="badge-pop-title"
        className="relative w-full max-w-[360px] rounded-[24px] bg-white border-[3px] border-ink overflow-hidden text-center guide-pop"
      >
        <div className="relative h-[170px] overflow-hidden">
          <span
            aria-hidden="true"
            className="absolute -inset-[120px] opacity-[0.12]"
            style={{ background: 'repeating-conic-gradient(#111 0 8deg, #fff 8deg 16deg)' }}
          />
          <span
            className="absolute left-1/2 top-[25px] -translate-x-1/2 w-[120px] h-[120px] rounded-full bg-ink flex items-center justify-center"
            style={{ boxShadow: 'inset 0 0 0 4px #111, 0 0 0 4px #fff, 0 0 0 7px #111' }}
          >
            <Icon size={48} aria-hidden="true" className="text-white" />
          </span>
        </div>
        <div className="px-[18px] pb-[18px]">
          <p className="m-0 text-[12px] font-extrabold uppercase tracking-[0.14em] text-dim">{t('profile.badgePop.eyebrow')}</p>
          <h2 id="badge-pop-title" className="m-0 mt-1 text-[26px] font-black text-ink leading-tight">
            {name}
          </h2>
          <p className="m-0 mt-2 text-[14px] leading-relaxed text-ink/80">{t('profile.badgePop.body')}</p>
          <div className="mt-3.5 flex items-end gap-2.5 text-left">
            <span className="w-[72px] flex-none">
              <Mascot action="present" expression="happy" look={look} className="w-full" />
            </span>
            {next && (
              <p className="m-0 flex-1 rounded-[14px] border-2 border-ink px-3 py-2.5 text-[13px] font-semibold text-ink">
                {t('profile.badgePop.next', { name: next })}
              </p>
            )}
          </div>
          <div className="mt-4 flex gap-2">
            <Link
              to="/dashboard"
              onClick={() => setShown(null)}
              className="flex-1 h-[50px] rounded-[14px] border-2 border-ink bg-white text-ink text-[15px] font-extrabold flex items-center justify-center no-underline"
            >
              {t('profile.badgePop.all')}
            </Link>
            <button
              ref={okRef}
              type="button"
              onClick={() => setShown(null)}
              className="flex-1 h-[50px] rounded-[14px] border-2 border-ink bg-ink text-white text-[15px] font-extrabold"
            >
              {t('profile.badgePop.ok')}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
};

export default BadgePop;
