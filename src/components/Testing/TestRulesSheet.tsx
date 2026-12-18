// components/Testing/TestRulesSheet.tsx
//
// One level's rules, opened from a stop on the level line: what a student at
// this level understands, the numbers of the test (recordings, plays, length,
// pass mark), the rules every test shares, and the button that starts it.
// The start button stays off while TESTS_OPEN is false; practising the
// matching shelf of stories is offered instead. When it is on, the button
// starts an attempt and opens it; a refusal (a test already open, a cooldown,
// no fresh recordings) is explained here in words.

import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import type { IconType } from 'react-icons';
import {
  IoClose,
  IoEarOutline,
  IoRepeatOutline,
  IoShuffleOutline,
  IoSparklesOutline,
  IoRibbonOutline,
} from 'react-icons/io5';
import Sheet from '../Sheet/Sheet';
import { buttonPrimary, buttonSecondary } from '../ui/buttonStyles';
import { themes } from '../../modules/levelprogress/themes.levelprogress';
import { saveLastLevel } from '../../services/lastLevel';
import { TEST_LEVELS, TESTS_OPEN, formatRange, type CefrLevel } from '../../modules/testing/testLevels';
import { startTestAttempt, TestingRefusal, type LevelStanding } from '../../services/testingServices';

interface TestRulesSheetProps {
  level: CefrLevel;
  onClose: () => void;
  /** The student's standing at this level; absent when it could not be fetched. */
  standing?: LevelStanding;
}

const TestRulesSheet = ({ level: id, onClose, standing }: TestRulesSheetProps) => {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<TestingRefusal | null>(null);
  const [failed, setFailed] = useState(false);
  const level = TEST_LEVELS.find((l) => l.id === id);
  if (!level) return null;

  const locale = i18n.language;
  const formatWhen = (iso: string) =>
    new Date(iso).toLocaleString(locale, { dateStyle: 'long', timeStyle: 'short' });
  const waitUntil = standing?.availableAt && new Date(standing.availableAt).getTime() > Date.now()
    ? standing.availableAt
    : null;
  const notEnough = standing ? !standing.enoughItems : false;

  const start = async () => {
    setBusy(true);
    setRefusal(null);
    setFailed(false);
    try {
      const attempt = await startTestAttempt(localStorage.getItem('token') ?? '', level.id);
      navigate(`/testing/${attempt.id}`);
    } catch (err) {
      if (err instanceof TestingRefusal) setRefusal(err);
      else setFailed(true);
      setBusy(false);
    }
  };

  // Why the student cannot start, in words: a refusal from the server wins,
  // then what the standing already says.
  const refusalNote = (): { text: string; continueId?: string } | null => {
    if (refusal?.code === 'in_progress') {
      return { text: t('testing.start.inProgress'), continueId: refusal.details.attemptId };
    }
    if (refusal?.code === 'cooldown' || (!refusal && waitUntil)) {
      const at = refusal?.details.availableAt ?? waitUntil;
      return at ? { text: t('testing.start.cooldown', { when: formatWhen(at) }) } : null;
    }
    if (refusal?.code === 'not_enough_items' || (!refusal && notEnough)) {
      return { text: t('testing.start.notEnough') };
    }
    return null;
  };
  const note = TESTS_OPEN ? refusalNote() : null;
  const tasks = level.tasks.map((k) => t(`testing.tasks.${k}`)).join(', ');

  const facts: { label: string; value: string }[] = [
    { label: t('testing.rules.facts.audios'), value: formatRange(level.audios, locale) },
    { label: t('testing.rules.facts.plays'), value: t('testing.rules.facts.playsValue', { count: level.plays }) },
    {
      label: t('testing.rules.facts.audioLength'),
      value: t('testing.rules.facts.minutes', { range: formatRange(level.audioMinutes, locale) }),
    },
    {
      label: t('testing.rules.facts.total'),
      value: t('testing.rules.facts.about', { count: level.totalMinutes }),
    },
    { label: t('testing.rules.facts.pass'), value: `${level.passPercent}%` },
  ];

  const rules: { Icon: IconType; title: string; body: string }[] = [
    { Icon: IoEarOutline, title: t('testing.rules.ears.title'), body: t('testing.rules.ears.body') },
    {
      Icon: IoRepeatOutline,
      title: t('testing.rules.plays.title'),
      body: t('testing.rules.plays.body', { count: level.plays }),
    },
    { Icon: IoShuffleOutline, title: t('testing.rules.mixed.title'), body: t('testing.rules.mixed.body', { tasks }) },
    { Icon: IoSparklesOutline, title: t('testing.rules.fresh.title'), body: t('testing.rules.fresh.body') },
    {
      Icon: IoRibbonOutline,
      title: t('testing.rules.certificate.title'),
      body: t('testing.rules.certificate.body', { percent: level.passPercent, level: level.id }),
    },
  ];

  return (
    <Sheet onClose={onClose} labelledBy="test-rules-title" widthClass="max-w-lg">
      <div className="p-5 flex items-center justify-between gap-3 flex-shrink-0 border-b border-line">
        <div className="flex items-center gap-3 min-w-0">
          <span
            className="flex-none w-12 h-12 rounded-full bg-white border-2 flex items-center justify-center
              text-lg font-extrabold text-ink"
            style={{ borderColor: themes[level.shelf].accent }}
          >
            {level.id}
          </span>
          <div className="min-w-0">
            <p className="m-0 font-mono text-[10px] uppercase tracking-[0.16em] text-dim">
              {t('testing.rules.eyebrow')}
            </p>
            <h2 id="test-rules-title" className="m-0 text-lg font-bold text-ink truncate">
              {t('testing.rules.title', { level: level.id, name: t(`testing.levels.${level.id}.name`) })}
            </h2>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={t('testing.rules.close')}
          className="w-9 h-9 flex-shrink-0 flex items-center justify-center rounded-full bg-black/[0.04]
            hover:bg-black/10 transition-colors cursor-pointer border-0
            focus-visible:outline-2 focus-visible:outline-signal"
        >
          <IoClose size={18} className="text-dim" />
        </button>
      </div>

      <div className="overflow-y-auto flex-1 p-5">
        <p className="m-0 text-[15px] leading-relaxed text-ink">{t(`testing.levels.${level.id}.about`)}</p>

        {TESTS_OPEN && standing?.certificate?.valid && (
          <Link
            to={`/certificate/${standing.certificate.code}`}
            className="mt-3 inline-flex items-center gap-2 text-[15px] font-semibold text-ink underline"
          >
            <IoRibbonOutline size={18} aria-hidden="true" />
            {t('testing.certificate.yours', { percent: standing.certificate.percent })}
          </Link>
        )}

        {TESTS_OPEN && standing && standing.attempts > 0 && (
          <p className="m-0 mt-3 font-mono text-[11px] uppercase tracking-[0.12em] text-dim">
            {[
              t('testing.start.attempts', { count: standing.attempts }),
              standing.bestPercent !== null ? t('testing.start.best', { percent: standing.bestPercent }) : null,
              standing.passed ? t('testing.start.passed') : null,
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
        )}

        <dl className="m-0 mt-5 grid grid-cols-2 sm:grid-cols-3 gap-2">
          {facts.map((f) => (
            <div key={f.label} className="rounded-tile border border-line px-3 py-2.5">
              <dt className="font-mono text-[10px] uppercase tracking-[0.16em] text-dim">{f.label}</dt>
              <dd className="m-0 mt-1 text-[17px] font-extrabold text-ink tabular-nums">{f.value}</dd>
            </div>
          ))}
        </dl>

        <h3 className="m-0 mt-6 text-[15px] font-bold text-ink">{t('testing.rules.heading')}</h3>
        <ul className="m-0 mt-3 p-0 list-none flex flex-col gap-3.5">
          {rules.map(({ Icon, title, body }) => (
            <li key={title} className="flex gap-3">
              <span className="flex-none w-9 h-9 rounded-tile bg-room flex items-center justify-center text-ink">
                <Icon size={19} aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="m-0 text-[15px] font-semibold text-ink">{title}</p>
                <p className="m-0 mt-0.5 text-sm leading-relaxed text-dim">{body}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>

      <div className="p-5 border-t border-line flex-shrink-0 flex flex-col gap-2">
        <button
          type="button"
          className={`${buttonPrimary} w-full`}
          disabled={!TESTS_OPEN || busy || notEnough || !!waitUntil}
          onClick={start}
        >
          {busy ? t('testing.start.starting') : t('testing.rules.start')}
        </button>
        {note && (
          <p role="status" className="m-0 text-center text-[13px] leading-relaxed text-ink">
            {note.text}
            {note.continueId && (
              <>
                {' '}
                <Link to={`/testing/${note.continueId}`} className="font-semibold text-ink underline">
                  {t('testing.start.continue')}
                </Link>
              </>
            )}
          </p>
        )}
        {failed && (
          <p role="alert" className="m-0 text-center text-[13px] text-ink">
            {t('testing.start.error')}
          </p>
        )}
        {!TESTS_OPEN && <p className="m-0 text-center text-[13px] text-dim">{t('testing.rules.soon')}</p>}
        <Link
          to={`/levels/${level.shelf}`}
          onClick={() => saveLastLevel(level.shelf)}
          className={`${buttonSecondary} w-full`}
        >
          {t('testing.rules.practice')}
        </Link>
      </div>
    </Sheet>
  );
};

export default TestRulesSheet;
