// pages/Home.tsx: the signed-in hub (/home), behind HUB_ENABLED.
//
// One question per card, in the order a student needs them: where was I
// (Continue), the penguin (he greets them, and his house is a tap away),
// which level, then how am I doing this week, what is half-finished, my words. Everything else a student owns (rank, achievements,
// character, account) stays on the profile page behind the avatar.
//
// No new endpoint: progress is the dashboard's request and cache, the
// continue target is decided by modules/hub/hubData.ts from that and the
// device's last-played record, and the house card makes one GET.

import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../context/AuthContext';
import { useProfile } from '../context/ProfileContext';
import { loadLastPlayed } from '../services/lastPlayed';
import { readLastLevel } from '../services/lastLevel';
import { pickContinue, startedStories, partsCompletedSince, startOfWeek } from '../modules/hub/hubData';
import { difficultyForLevel, isEnglishLevel } from '../modules/onboarding/onboardingOptions';
import KopilkaCard from '../auth/Dashboard/KopilkaCard';
import { useHubProgress } from '../components/Home/useHubData';
import { ContinueCard, LevelsCard, ReviewDueCard, StartedCard, WeekCard } from '../components/Home/HubCards';
import { useVocabDue } from '../modules/vocab/useVocabDue';
import PenguinHouseCard from '../components/Home/PenguinHouseCard';
import TestingCard from '../components/Testing/TestingCard';

const Home = () => {
  const { t, i18n } = useTranslation();
  const { user } = useAuth();
  const { profile } = useProfile();
  const { overview, detailed, loading } = useHubProgress();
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
        exclude: target ? { difficulty: target.difficulty, storyId: target.storyId } : null,
      }),
    [overview, detailed, target],
  );
  const weekParts = useMemo(() => partsCompletedSince(detailed, startOfWeek(new Date())), [detailed]);

  const name = profile?.nickname?.trim();

  return (
    <div className="min-h-dvh bg-room pt-20 pb-12 px-4 sm:px-8 lg:px-14">
      <div className="max-w-6xl mx-auto">
        <h1 className="m-0 mb-4 text-[26px] sm:text-[30px] lg:text-4xl font-extrabold tracking-[-0.03em] leading-tight text-ink animate-fade-in">
          {name ? t('hub.greeting', { name }) : t('hub.greetingPlain')}
        </h1>

        {/* The order is the student's: where was I (Continue), the penguin who
            greets them, which level; then the rest: the week, what is
            half-finished, the word jar. Desktop: Continue spans two rows on the
            left with the penguin and the levels stacked beside it. Phones keep
            the source order. */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 lg:gap-4 items-stretch">
          <div className="lg:col-span-2 lg:row-span-2 animate-fade-in-delay-1">
            <ContinueCard target={target} loading={loading} />
          </div>
          <div className="animate-fade-in-delay-1">
            <PenguinHouseCard />
          </div>
          <div className="animate-fade-in-delay-2">
            <LevelsCard overview={overview} current={target?.difficulty ?? lastLevel} />
          </div>

          <div className="animate-fade-in-delay-2">
            <WeekCard parts={weekParts} />
          </div>
          {started.length > 0 && (
            <div className="lg:col-span-2 animate-fade-in-delay-3">
              <StartedCard stories={started} />
            </div>
          )}
          {review && review.due > 0 && (
            <div className="animate-fade-in-delay-3">
              <ReviewDueCard due={review.due} />
            </div>
          )}
          <div className={`animate-fade-in-delay-3 ${started.length > 0 ? 'lg:col-span-3' : 'lg:col-span-2'}`}>
            <KopilkaCard quiet />
          </div>
          <div className="lg:col-span-3 animate-fade-in-delay-3">
            <TestingCard />
          </div>
        </div>
      </div>
    </div>
  );
};

export default Home;
