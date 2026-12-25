// pages/Testing.tsx: the Testing page (/testing), a tab of the hub.
//
// Black-and-white comic look, like the home hub and the profile:
// - a hero with the certificate itself (the best one earned, or a blank one
//   for the level the penguin suggests);
// - the penguin's advice: the first level not passed yet, with its numbers;
// - the level ladder, one tile per level (certificate earned, suggested next,
//   or simply open); a tap opens that level's sheet (TestRulesSheet);
// - how a test works, in three icons.
// The levels and their numbers live in modules/testing/testLevels.ts. When
// tests are open, the student's standing (open test, attempts, best result)
// comes from the server; if that fails the page simply goes without it.

import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import type { IconType } from 'react-icons';
import { IoChevronForward, IoEarOutline, IoRefreshOutline, IoRibbonOutline, IoTimeOutline } from 'react-icons/io5';
import TestRulesSheet from '../components/Testing/TestRulesSheet';
import { TEST_LEVELS, TESTS_OPEN, isTestLevelOpen, type CefrLevel } from '../modules/testing/testLevels';
import { fetchTestingLevels, type LevelStanding, type LevelsOverview } from '../services/testingServices';
import { useGuide } from '../components/PenguinGuide/useGuide';
import GuideButton from '../components/PenguinGuide/GuideButton';
import TestingGuide from '../components/PenguinGuide/TestingGuide';
import Mascot from '../components/Mascot/Mascot';
import { usePenguin } from '../context/PenguinContext';

const DOTS_LIGHT = 'bg-[radial-gradient(rgba(255,255,255,.16)_1px,transparent_1.4px)] bg-[length:6px_6px]';
const BURST = 'bg-[repeating-conic-gradient(rgba(255,255,255,.08)_0_7deg,transparent_7deg_14deg)]';

const POINTS: { key: string; Icon: IconType }[] = [
  { key: 'ears', Icon: IoEarOutline },
  { key: 'fresh', Icon: IoRefreshOutline },
  { key: 'certificate', Icon: IoRibbonOutline },
];

/** The first level, in order, the student has not passed; null once all are. */
const suggestedLevel = (standings: LevelStanding[] | undefined): CefrLevel | null => {
  for (const l of TEST_LEVELS) {
    const s = standings?.find((x) => x.id === l.id);
    if (!s?.passed) return l.id;
  }
  return null;
};

const Testing = () => {
  const { t } = useTranslation();
  const { look } = usePenguin();
  // ?level=B1 (from the hub card, or "next level" on a result) opens that level's sheet on arrival.
  const [params, setParams] = useSearchParams();
  const fromUrl = params.get('level') as CefrLevel | null;
  const [picked, setPicked] = useState<CefrLevel | null>(
    fromUrl && isTestLevelOpen(fromUrl) ? fromUrl : null,
  );
  const [overview, setOverview] = useState<LevelsOverview | null>(null);
  // The penguin's tour, once per device; not over a sheet opened on arrival.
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

  const standings = overview?.levels;
  const standingOf = (id: CefrLevel) => standings?.find((s) => s.id === id);
  const next = suggestedLevel(standings);
  const nextLevel = TEST_LEVELS.find((l) => l.id === next);
  const nextStanding = next ? standingOf(next) : undefined;

  // The hero's certificate: the highest one earned, else a blank for the suggested level.
  const best = [...TEST_LEVELS].reverse().map((l) => standingOf(l.id)?.certificate).find((c) => c?.valid) ?? null;
  const heroLevel = best?.level ?? next ?? 'C1';
  const heroName = best?.holderName || t('testing.main.yourName');

  return (
    <div className="min-h-dvh bg-[#f1efea] px-4 pb-28 pt-(--page-top) text-ink sm:px-8 lg:px-14">
      <div className="mx-auto flex max-w-4xl flex-col gap-3.5">
        <div className="flex items-center justify-between gap-3">
          <h1 className="m-0 text-[28px] font-black tracking-[-0.02em] sm:text-[34px]">{t('testing.main.title')}</h1>
          {(!guide.seen || guide.open) && <GuideButton onClick={guide.show} label={t('guide.testing.again')} />}
        </div>

        {overview?.openAttempt && (
          <div className="flex flex-col gap-3 rounded-[22px] border-2 border-ink bg-white p-4 sm:flex-row sm:items-center">
            <IoTimeOutline size={22} aria-hidden="true" className="flex-none" />
            <p className="m-0 flex-1 text-[15px] font-semibold">
              {t('testing.start.banner', { level: overview.openAttempt.level })}
            </p>
            <Link
              to={`/testing/${overview.openAttempt.id}`}
              className="flex h-11 items-center justify-center rounded-[12px] bg-ink px-5 text-[14px] font-extrabold text-white no-underline"
            >
              {t('testing.start.continue')}
            </Link>
          </div>
        )}

        <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-[1.1fr_1fr]">
          {/* the hero: the certificate itself */}
          <section className="relative overflow-hidden rounded-[22px] bg-ink px-[18px] pb-5 pt-[18px] text-white">
            <div className={`pointer-events-none absolute -inset-[200px] ${BURST}`} aria-hidden="true" />
            <div className={`pointer-events-none absolute inset-0 opacity-60 ${DOTS_LIGHT}`} aria-hidden="true" />
            <div
              className="relative mx-auto mt-1.5 w-[250px] max-w-full -rotate-3 rounded-[10px] border-[3px] border-white bg-white px-4 py-3.5 text-center text-ink outline-2 -outline-offset-8 outline-ink"
              aria-hidden={!best}
            >
              <p className="m-0 text-[12px] font-extrabold uppercase tracking-[0.08em]">{t('testing.main.certificate')}</p>
              <p className="m-0 mt-1.5 text-[52px] font-black leading-none">{heroLevel}</p>
              <p className="m-0 mt-1 truncate text-[13px] font-bold">{heroName}</p>
              <p className="m-0 mt-1.5 text-[12px] text-[#555]">{t('testing.main.check')}</p>
            </div>
            <h2 className="relative m-0 mt-[18px] text-[22px] font-black leading-tight">{t('testing.main.heroTitle')}</h2>
            <p className="relative m-0 mt-1.5 text-[14px] leading-snug text-white/80">{t('testing.main.heroText')}</p>
            {best && (
              <Link
                to={`/certificate/${best.code}`}
                className="relative mt-3 inline-flex items-center gap-1.5 text-[14px] font-bold text-white underline"
              >
                <IoRibbonOutline size={17} aria-hidden="true" />
                {t('testing.main.openCertificate', { level: best.level })}
              </Link>
            )}
          </section>

          <div className="flex flex-col gap-3.5">
            {/* the penguin's advice */}
            {nextLevel ? (
              <section className="flex items-end gap-3 rounded-[22px] border-2 border-ink bg-white p-4">
                <span className="w-[76px] flex-none" aria-hidden="true">
                  <Mascot action="point" expression="happy" look={look} className="w-full" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="m-0 text-[12px] font-extrabold uppercase tracking-[0.12em] text-[#555]">
                    {t('testing.main.adviceEyebrow')}
                  </p>
                  <p className="m-0 mt-0.5 text-[16px] font-extrabold">{t('testing.main.adviceTitle', { level: nextLevel.id })}</p>
                  <p className="m-0 mt-0.5 text-[13px] leading-snug text-[#444]">
                    {nextStanding && nextStanding.attempts > 0 && nextStanding.bestPercent !== null
                      ? t('testing.main.adviceRetry', { best: nextStanding.bestPercent, need: nextLevel.passPercent })
                      : t('testing.main.adviceFirst', { minutes: nextLevel.totalMinutes })}
                  </p>
                  <button
                    type="button"
                    onClick={() => setPicked(nextLevel.id)}
                    className="mt-2.5 flex h-11 w-full cursor-pointer items-center justify-center rounded-[12px] border-0 bg-ink text-[14px] font-extrabold text-white"
                  >
                    {t('testing.main.adviceButton')}
                  </button>
                </div>
              </section>
            ) : (
              <section className="flex items-end gap-3 rounded-[22px] border-2 border-ink bg-white p-4">
                <span className="w-[76px] flex-none" aria-hidden="true">
                  <Mascot action="happy" expression="happy" look={look} className="w-full" />
                </span>
                <p className="m-0 flex-1 text-[15px] font-bold">{t('testing.main.allDone')}</p>
              </section>
            )}

            {/* how a test works */}
            <section data-guide="rules" className="rounded-[22px] border-2 border-ink bg-white px-4 py-3.5">
              <h2 className="m-0 mb-2.5 text-[16px] font-black">{t('testing.main.howTitle')}</h2>
              <ul className="m-0 grid list-none grid-cols-3 gap-2 p-0 text-center text-[12px] font-bold leading-tight">
                {POINTS.map(({ key, Icon }) => (
                  <li key={key}>
                    <span className="mx-auto mb-1.5 flex h-11 w-11 items-center justify-center rounded-full bg-ink text-white">
                      <Icon size={21} aria-hidden="true" />
                    </span>
                    {t(`testing.main.how.${key}`)}
                  </li>
                ))}
              </ul>
            </section>
          </div>
        </div>

        {/* the level ladder */}
        <section data-guide="levels" aria-labelledby="testing-levels">
          <h2 id="testing-levels" className="m-0 mx-1 mb-2 mt-1 text-[18px] font-black">
            {t('testing.main.levels')}
          </h2>
          <ul className="m-0 grid list-none grid-cols-1 gap-2 p-0 sm:grid-cols-2 lg:grid-cols-3">
            {TEST_LEVELS.map((l) => {
              const s = standingOf(l.id);
              const certified = !!s?.certificate?.valid;
              const suggested = !certified && l.id === next;
              const line = certified
                ? t('testing.main.tileCertified', { percent: s!.certificate!.percent })
                : s && s.attempts > 0
                  ? t('testing.main.tileTried', { count: s.attempts, best: s.bestPercent ?? 0, need: l.passPercent })
                  : t(l.plays === 1 ? 'testing.main.tileFreshOnce' : 'testing.main.tileFresh', { minutes: l.totalMinutes, plays: l.plays });
              return (
                <li key={l.id}>
                  <button
                    type="button"
                    onClick={() => setPicked(l.id)}
                    className={`relative flex w-full cursor-pointer items-center gap-3 overflow-hidden rounded-[16px] p-3 text-left ${
                      certified
                        ? 'border-0 bg-ink text-white'
                        : suggested
                          ? 'border-[3px] border-ink bg-white text-ink'
                          : 'border-2 border-ink bg-white text-ink'
                    }`}
                  >
                    {certified && <span className={`pointer-events-none absolute inset-0 ${DOTS_LIGHT}`} aria-hidden="true" />}
                    <span
                      className={`relative flex h-[52px] w-[52px] flex-none items-center justify-center rounded-[12px] text-[20px] font-black ${
                        certified ? 'bg-white text-ink' : suggested ? 'bg-ink text-white' : 'border-2 border-ink'
                      }`}
                    >
                      {l.id}
                    </span>
                    <span className="relative min-w-0 flex-1">
                      <span className="block text-[15px] font-bold">{t(`testing.levels.${l.id}.name`)}</span>
                      <span className={`block text-[13px] ${certified ? 'text-white/80' : 'text-[#444]'}`}>{line}</span>
                    </span>
                    {certified ? (
                      <span className="relative rounded-full bg-white px-2 py-1 text-[12px] font-extrabold text-ink">
                        {t('testing.main.badgeHave')}
                      </span>
                    ) : suggested ? (
                      <span className="relative rounded-full border-2 border-ink px-2 py-1 text-[12px] font-extrabold">
                        {t('testing.main.badgeNext')}
                      </span>
                    ) : (
                      <IoChevronForward size={18} aria-hidden="true" className="relative flex-none text-[#555]" />
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
          <p className="m-0 mx-1 mt-3 text-[13px] leading-relaxed text-[#555]">{t('testing.pick.later')}</p>
        </section>
      </div>

      {guide.open && <TestingGuide onClose={guide.close} />}
      {picked && <TestRulesSheet level={picked} onClose={close} standing={standingOf(picked)} />}
    </div>
  );
};

export default Testing;
