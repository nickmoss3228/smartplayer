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

  // The four numbers that matter before starting, big.
  const facts: { value: string; label: string }[] = [
    { value: t('testing.sheet.minutes', { count: level.totalMinutes }), label: t('testing.sheet.minutesLabel') },
    {
      value: formatRange(level.audios, locale),
      label: t('testing.sheet.audiosLabel', { range: formatRange(level.audioMinutes, locale) }),
    },
    { value: t('testing.sheet.plays', { count: level.plays }), label: t('testing.sheet.playsLabel') },
    { value: `${level.passPercent}%`, label: t('testing.sheet.passLabel') },
  ];

  // The last try and the best, against the pass mark, as bars.
  const tries: { key: string; percent: number; label: string; target?: boolean }[] = [];
  if (TESTS_OPEN && standing?.last) {
    tries.push({
      key: 'last',
      percent: standing.last.percent,
      label: t('testing.sheet.last', {
        date: new Date(standing.last.submittedAt).toLocaleDateString(locale, { day: 'numeric', month: 'short' }),
        percent: standing.last.percent,
      }),
    });
  }
  if (TESTS_OPEN && standing?.bestPercent != null && standing.attempts > 1) {
    tries.push({ key: 'best', percent: standing.bestPercent, label: t('testing.sheet.best', { percent: standing.bestPercent }) });
  }
  if (tries.length) tries.push({ key: 'goal', percent: level.passPercent, label: t('testing.sheet.goal', { percent: level.passPercent }), target: true });

  return (
    <Sheet
      onClose={onClose}
      labelledBy="test-rules-title"
      widthClass="max-w-lg"
      panelClass="bg-white rounded-t-[24px] sm:rounded-[24px] border-t-[3px] sm:border-[3px] border-ink max-h-[90vh] sm:max-h-[86vh] overflow-hidden"
    >
      <div className="relative flex flex-shrink-0 items-center gap-3.5 bg-ink px-4 py-[18px] text-white">
        <span className="pointer-events-none absolute inset-0 bg-[radial-gradient(rgba(255,255,255,.16)_1px,transparent_1.4px)] bg-[length:6px_6px]" aria-hidden="true" />
        <span className="relative flex h-[72px] w-[72px] flex-none items-center justify-center rounded-[16px] bg-white text-[30px] font-black text-ink">
          {level.id}
        </span>
        <div className="relative min-w-0 flex-1">
          <h2 id="test-rules-title" className="m-0 text-[22px] font-black leading-tight">
            {t(`testing.levels.${level.id}.name`)}
          </h2>
          <p className="m-0 mt-0.5 text-[13px] leading-snug text-white/80">{t(`testing.levels.${level.id}.about`)}</p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={t('testing.rules.close')}
          className="relative -mr-2 -mt-2 flex h-11 w-11 flex-none cursor-pointer items-center justify-center self-start rounded-full border-0 bg-transparent text-white hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-white"
        >
          <IoClose size={22} aria-hidden="true" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto">
        <dl className="m-0 grid grid-cols-2 gap-2 p-4">
          {facts.map((f) => (
            <div key={f.label} className="rounded-[14px] border-2 border-ink px-3 py-2.5">
              <dd className="m-0 text-[22px] font-black tabular-nums text-ink">{f.value}</dd>
              <dt className="text-[12px] text-[#444]">{f.label}</dt>
            </div>
          ))}
        </dl>

        <div className="px-4">
          <p className="m-0 mb-1.5 text-[13px] font-extrabold text-ink">{t('testing.sheet.tasks')}</p>
          <ul className="m-0 flex list-none flex-wrap gap-1.5 p-0">
            {level.tasks.map((k) => (
              <li key={k} className="rounded-full border-2 border-ink px-2.5 py-1.5 text-[13px] font-bold text-ink first-letter:uppercase">
                {t(`testing.tasks.${k}`)}
              </li>
            ))}
          </ul>
        </div>

        {TESTS_OPEN && standing?.certificate?.valid && (
          <Link
            to={`/certificate/${standing.certificate.code}`}
            className="mx-4 mt-4 flex items-center gap-2 rounded-[14px] bg-ink px-3 py-2.5 text-[14px] font-bold text-white no-underline"
          >
            <IoRibbonOutline size={18} aria-hidden="true" />
            {t('testing.certificate.yours', { percent: standing.certificate.percent })}
          </Link>
        )}

        {tries.length > 0 && (
          <div className="m-4 rounded-[14px] bg-[#f1efea] p-3">
            <p className="m-0 text-[13px] font-extrabold text-ink">{t('testing.sheet.tries', { count: standing?.attempts ?? 0 })}</p>
            <div className="mt-2 flex h-[76px] items-end gap-2">
              {tries.map((x) => (
                <div key={x.key} className="flex flex-1 flex-col items-center gap-1 text-center text-[11px] font-bold text-ink">
                  <div
                    className={`w-full rounded-[6px] ${x.target ? 'box-border border-2 border-dashed border-[#888]' : 'bg-ink'}`}
                    style={{ height: `${Math.max(6, Math.round(x.percent * 0.5))}px` }}
                    aria-hidden="true"
                  />
                  <span className={x.target ? 'text-[#555]' : ''}>{x.label}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        <details className="mx-4 mb-4 mt-4 rounded-[14px] border-2 border-ink px-3 py-2.5">
          <summary className="cursor-pointer text-[14px] font-extrabold text-ink">{t('testing.rules.heading')}</summary>
          <ul className="m-0 mt-3 flex list-none flex-col gap-3 p-0">
            {rules.map(({ Icon, title, body }) => (
              <li key={title} className="flex gap-3">
                <span className="flex h-9 w-9 flex-none items-center justify-center rounded-full bg-ink text-white">
                  <Icon size={18} aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="m-0 text-[14px] font-bold text-ink">{title}</p>
                  <p className="m-0 mt-0.5 text-[13px] leading-relaxed text-[#444]">{body}</p>
                </div>
              </li>
            ))}
          </ul>
        </details>
      </div>

      <div className="flex flex-shrink-0 flex-col gap-2 border-t-2 border-ink px-4 pb-5 pt-3">
        <p className="m-0 text-center text-[12px] text-[#444]">{t('testing.sheet.quiet')}</p>
        <button
          type="button"
          className="flex h-[52px] w-full cursor-pointer items-center justify-center rounded-[14px] border-0 bg-ink text-[16px] font-black text-white disabled:cursor-default disabled:opacity-45"
          disabled={!TESTS_OPEN || busy || notEnough || !!waitUntil}
          onClick={start}
        >
          {busy ? t('testing.start.starting') : t('testing.sheet.start')}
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
        {!TESTS_OPEN && <p className="m-0 text-center text-[13px] text-[#555]">{t('testing.rules.soon')}</p>}
        <Link
          to={`/levels/${level.shelf}`}
          onClick={() => saveLastLevel(level.shelf)}
          className="flex h-11 w-full items-center justify-center rounded-[14px] border-2 border-ink bg-white text-[14px] font-extrabold text-ink no-underline"
        >
          {t('testing.rules.practice')}
        </Link>
      </div>
    </Sheet>
  );
};

export default TestRulesSheet;
