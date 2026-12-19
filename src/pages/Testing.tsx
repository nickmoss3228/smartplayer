// pages/Testing.tsx: the Testing page (/testing), a tab of the hub.
//
// Explains the listening certificate, A1 to C1: what it is, the three rules
// every test shares, and the level line. A tap on a level opens its rules
// and the button that starts the test (components/Testing/TestRulesSheet).
// The levels and their numbers live in modules/testing/testLevels.ts. When
// tests are open, the student's standing (open test, attempts, best result)
// comes from the server; if that fails the page simply goes without it.

import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import type { IconType } from 'react-icons';
import { IoEarOutline, IoSparklesOutline, IoRibbonOutline, IoTimeOutline } from 'react-icons/io5';
import LevelLine from '../components/Testing/LevelLine';
import TestRulesSheet from '../components/Testing/TestRulesSheet';
import { TESTS_OPEN, isTestLevelOpen, type CefrLevel } from '../modules/testing/testLevels';
import { fetchTestingLevels, type LevelsOverview } from '../services/testingServices';
import { buttonPrimary } from '../components/ui/buttonStyles';
import { useGuide } from '../components/PenguinGuide/useGuide';
import GuideButton from '../components/PenguinGuide/GuideButton';
import TestingGuide from '../components/PenguinGuide/TestingGuide';

const card = 'bg-white rounded-card border border-line';
const eyebrow = 'm-0 font-mono text-[10px] uppercase tracking-[0.16em] text-dim';

const POINTS: { key: string; Icon: IconType }[] = [
  { key: 'ears', Icon: IoEarOutline },
  { key: 'fresh', Icon: IoSparklesOutline },
  { key: 'certificate', Icon: IoRibbonOutline },
];

const Testing = () => {
  const { t } = useTranslation();
  // ?level=B1 (from the hub card) opens that level's rules on arrival.
  const [params, setParams] = useSearchParams();
  const fromUrl = params.get('level') as CefrLevel | null;
  const [picked, setPicked] = useState<CefrLevel | null>(
    fromUrl && isTestLevelOpen(fromUrl) ? fromUrl : null,
  );
  const [overview, setOverview] = useState<LevelsOverview | null>(null);
  // The penguin's tour, once per device. The explanation is static, so it is ready
  // at once, unless a level's rules were opened on arrival (?level=B1).
  const guide = useGuide('testing', picked === null);

  useEffect(() => {
    if (!TESTS_OPEN) return;
    let cancelled = false;
    const load = async () => {
      try {
        const data = await fetchTestingLevels(localStorage.getItem('token') ?? '');
        if (!cancelled) setOverview(data);
      } catch {
        // The extras are optional: without them the page is just the explanation.
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  const close = () => {
    setPicked(null);
    if (params.has('level')) setParams({}, { replace: true });
  };

  return (
    <div className="min-h-dvh bg-room pt-20 pb-12 px-4 sm:px-8 lg:px-14">
      <div className="max-w-4xl mx-auto">
        {overview?.openAttempt && (
          <div className={`${card} mb-5 p-4 flex flex-col sm:flex-row sm:items-center gap-3 animate-fade-in`}>
            <IoTimeOutline size={22} aria-hidden="true" className="flex-none text-ink" />
            <p className="m-0 flex-1 text-[15px] font-semibold text-ink">
              {t('testing.start.banner', { level: overview.openAttempt.level })}
            </p>
            <Link to={`/testing/${overview.openAttempt.id}`} className={buttonPrimary}>
              {t('testing.start.continue')}
            </Link>
          </div>
        )}
        <p className={`${eyebrow} animate-fade-in`}>{t('testing.eyebrow')}</p>
        <div className="mt-2 flex items-start justify-between gap-3 animate-fade-in">
          <h1 className="m-0 min-w-0 text-[26px] sm:text-[30px] lg:text-4xl font-extrabold tracking-[-0.03em] leading-tight text-ink">
            {t('testing.title')}
          </h1>
          <GuideButton onClick={guide.show} label={t('guide.testing.again')} />
        </div>
        <p className="m-0 mt-3 max-w-2xl text-[15px] leading-relaxed text-ink animate-fade-in-delay-1">
          {t('testing.intro')}
        </p>

        <ul data-guide="rules" className="m-0 mt-6 p-0 list-none grid grid-cols-1 sm:grid-cols-3 gap-3 animate-fade-in-delay-1">
          {POINTS.map(({ key, Icon }) => (
            <li key={key} className={`${card} p-4`}>
              <Icon size={22} aria-hidden="true" className="text-ink" />
              <p className="m-0 mt-2 text-[15px] font-bold text-ink">{t(`testing.points.${key}.title`)}</p>
              <p className="m-0 mt-1 text-sm leading-relaxed text-dim">{t(`testing.points.${key}.body`)}</p>
            </li>
          ))}
        </ul>

        <section data-guide="levels" className={`${card} mt-4 p-4 sm:p-8 animate-fade-in-delay-2`} aria-labelledby="testing-levels">
          <h2 id="testing-levels" className="m-0 text-xl sm:text-2xl font-extrabold tracking-tight text-ink">
            {t('testing.pick.title')}
          </h2>
          <p className="m-0 mt-1 mb-5 text-sm text-dim">{t('testing.pick.hint')}</p>
          <LevelLine
            onPick={setPicked}
            certified={overview?.levels.filter((l) => l.certificate?.valid).map((l) => l.id)}
          />
          <p className="m-0 mt-5 text-[13px] leading-relaxed text-dim">{t('testing.pick.later')}</p>
        </section>
      </div>

      {guide.open && <TestingGuide onClose={guide.close} />}
      {picked && (
        <TestRulesSheet
          level={picked}
          onClose={close}
          standing={overview?.levels.find((l) => l.id === picked)}
        />
      )}
    </div>
  );
};

export default Testing;
