// pages/Home.tsx: the signed-in hub (/home), behind HUB_ENABLED.
//
// One question per card, in the order a student needs them: where was I
// (Continue, a compact row), the penguin on his stage (the biggest thing on
// the page: he greets them, and his house and wardrobe are a tap away),
// which level, then how am I doing this week, what is half-finished, my words. Everything else a student owns (rank, achievements,
// character, account) stays on the profile page behind the avatar.
//
// No new endpoint: progress is the dashboard's request and cache, the
// continue target is decided by modules/hub/hubData.ts from that and the
// device's last-played record, and the house card makes one GET.

import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { PHONE_TOPBAR } from '../config/features';
import WalletChips from '../components/Navbar/WalletChips';
import { useAuth } from '../context/AuthContext';
import { useProfile } from '../context/ProfileContext';
import { loadLastPlayed } from '../services/lastPlayed';
import { readLastLevel } from '../services/lastLevel';
import { pickContinue, startedStories, partsCompletedSince, partsPerDaySince, startOfWeek } from '../modules/hub/hubData';
import { moscowDay, partsByDay } from '../modules/profile/profileModel';
import { usePrefs } from '../modules/settings/preferences';
import { difficultyForLevel, isEnglishLevel } from '../modules/onboarding/onboardingOptions';
import { useHubProgress, useHubStreak } from '../components/Home/useHubData';
import { ContinueCard, LevelsCard, ReviewDueCard, StartedCard } from '../components/Home/HubCards';
import { KopilkaHubCard, TestingHubCard, WeekCard } from '../components/Home/HubMonoCards';
import { useVocabDue } from '../modules/vocab/useVocabDue';
import PenguinHouseCard from '../components/Home/PenguinHouseCard';
import { useGuide } from '../components/PenguinGuide/useGuide';
import GuideButton from '../components/PenguinGuide/GuideButton';
import HomeGuide from '../components/PenguinGuide/HomeGuide';

const Home = () => {
  const { t, i18n } = useTranslation();
  const { user } = useAuth();
  const { profile } = useProfile();
  const { overview, detailed, loading } = useHubProgress();
  // The penguin's tour, once per device, when the cards are there to point at.
  const guide = useGuide('home', !loading);
  const review = useVocabDue(!!user);
  const [lastPlayed] = useState(loadLastPlayed);
  const [lastLevel] = useState(readLastLevel);

  const locale = i18n.language.startsWith('en') ? 'en' : 'ru';
  const suggested = isEnglishLevel(user?.englishLevel) ? difficultyForLevel(user.englishLevel) : null;

  const target = useMemo(
    () => pickContinue({ lastPlayed, overview, detailed, locale, suggestedLevel: suggested }),
    [lastPlayed, overview, detailed, locale, suggested],
  );
  const started = useMemo(
    () =>
      startedStories({
        overview,
        detailed,
        locale,
        exclude: target ? { difficulty: target.difficulty, storyId: target.storyId } : null,
      }),
    [overview, detailed, locale, target],
  );
  const weekStart = useMemo(() => startOfWeek(new Date()), []);
  const weekParts = useMemo(() => partsCompletedSince(detailed, weekStart), [detailed, weekStart]);
  const weekPerDay = useMemo(() => partsPerDaySince(detailed, weekStart), [detailed, weekStart]);

  // The day streak and the daily goal, counted as the profile page counts them.
  const streak = useHubStreak();
  const { dailyGoalParts } = usePrefs();
  const partsToday = useMemo(() => partsByDay(detailed).get(moscowDay(new Date())) ?? 0, [detailed]);

  const name = profile?.nickname?.trim();

  return (
    <div className="min-h-dvh bg-room pt-(--page-top) pb-12 px-4 sm:px-8 lg:px-14">
      <div className="max-w-6xl mx-auto">
        <div className="mb-4 flex items-center justify-between gap-3 animate-fade-in">
          <h1 className="m-0 min-w-0 text-[26px] sm:text-[30px] lg:text-4xl font-extrabold tracking-[-0.03em] leading-tight text-ink">
            {name ? t('hub.greeting', { name }) : t('hub.greetingPlain')}
          </h1>
          <div className="flex flex-none items-center gap-2">
            {/* the milk and the cream: on a computer they are in the navbar */}
            {!PHONE_TOPBAR && (
              <Link
                to="/house"
                aria-label={t('navbar.house')}
                className="flex h-11 items-center gap-1 rounded-full no-underline focus-visible:outline-2 focus-visible:outline-signal lg:hidden"
              >
                <WalletChips variant="bare" />
              </Link>
            )}
            {(!guide.seen || guide.open) && <GuideButton onClick={guide.show} label={t('guide.home.again')} />}
          </div>
        </div>

        {/* The order is the student's: where was I (Continue, one dark row), then
            the penguin's stage, big, which level; then the rest: the week, what
            is half-finished, the word jar. Desktop: Continue across the top, the
            stage spans two rows on the left with the levels and the week
            stacked beside it. Phones keep the source order. */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 lg:gap-4 items-stretch">
          <div data-guide="continue" className="lg:col-span-3 animate-fade-in-delay-1">
            <ContinueCard target={target} loading={loading} />
          </div>
          <div data-guide="house" className="lg:col-span-2 lg:row-span-2 animate-fade-in-delay-1">
            <PenguinHouseCard />
          </div>
          <div data-guide="levels" className="animate-fade-in-delay-2">
            <LevelsCard overview={overview} current={target?.difficulty ?? lastLevel} />
          </div>
          <div data-guide="week" className="animate-fade-in-delay-2">
            <WeekCard parts={weekParts} perDay={weekPerDay} weekStart={weekStart} habit={{ streak, today: partsToday, goal: dailyGoalParts }} />
          </div>

          {started.length > 0 && (
            <div className={`animate-fade-in-delay-3 ${review && review.due > 0 ? 'lg:col-span-2' : 'lg:col-span-3'}`}>
              <StartedCard stories={started} />
            </div>
          )}
          {review && review.due > 0 && (
            <div className={`animate-fade-in-delay-3 ${started.length > 0 ? '' : 'lg:col-span-3'}`}>
              <ReviewDueCard due={review.due} />
            </div>
          )}
          <div data-guide="kopilka" className="lg:col-span-3 animate-fade-in-delay-3">
            <KopilkaHubCard />
          </div>
          <div data-guide="testing" className="lg:col-span-3 animate-fade-in-delay-3">
            <TestingHubCard />
          </div>
        </div>
      </div>
      {guide.open && <HomeGuide onClose={guide.close} />}
    </div>
  );
};

export default Home;
