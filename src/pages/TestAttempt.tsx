// pages/TestAttempt.tsx: taking one listening test (/testing/:attemptId).
//
// In progress: a countdown, one block per recording with its play button and
// its tasks, answers saved as the student goes, and a Submit at the end. Once
// submitted (by the student or by the clock) the same route shows the result:
// the score, each recording's script and every answer against the right one.
//
// The server decides everything that counts: plays left, the deadline and the
// marking (services/testingServices.ts). Audio is played whole or as a clip,
// with no controls: no pause, no seeking, no speed change.

import { Fragment, useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  IoCheckmarkCircleOutline,
  IoChevronDownOutline,
  IoCloseCircleOutline,
  IoPlayOutline,
  IoRibbonOutline,
  IoTimeOutline,
  IoVolumeHighOutline,
} from 'react-icons/io5';
import { buttonPrimary, buttonSecondary } from '../components/ui/buttonStyles';
import CertificateNameForm from '../components/Testing/CertificateNameForm';
import { themes } from '../modules/levelprogress/themes.levelprogress';
import { TEST_LEVELS } from '../modules/testing/testLevels';
import {
  fetchTestAttempt,
  playTestClip,
  saveTestAnswers,
  submitTestAttempt,
  TestingRefusal,
  type AnswerValue,
  type Attempt,
  type AttemptWithCertificate,
  type Certificate,
  type AttemptTask,
} from '../services/testingServices';

const card = 'bg-white rounded-card border border-line';
const eyebrow = 'm-0 font-mono text-[10px] uppercase tracking-[0.16em] text-dim';
const SAVE_DELAY_MS = 800;
const REFETCH_GAP_MS = 2000;

type SaveState = 'idle' | 'saving' | 'saved' | 'error';

const token = () => localStorage.getItem('token') ?? '';

const formatClock = (ms: number) => {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
};

const isAnswered = (value: AnswerValue | undefined) =>
  typeof value === 'number' || (typeof value === 'string' && value.trim() !== '');

const TestAttempt = () => {
  const { attemptId = '' } = useParams();
  const { t } = useTranslation();
  const [loaded, setLoaded] = useState<AttemptWithCertificate | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const data = await fetchTestAttempt(token(), attemptId);
        if (!cancelled) setLoaded(data);
      } catch {
        if (!cancelled) setLoadFailed(true);
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [attemptId]);

  return (
    <div className="min-h-dvh bg-room pt-20 pb-12 px-4 sm:px-8 lg:px-14">
      <div className="max-w-3xl mx-auto">
        {loadFailed ? (
          <div className={`${card} p-5`} role="alert">
            <p className="m-0 text-[15px] text-ink">{t('testing.attempt.loadError')}</p>
            <Link to="/testing" className={`${buttonSecondary} mt-4 w-full sm:w-auto`}>
              {t('testing.attempt.back')}
            </Link>
          </div>
        ) : !loaded ? (
          <p className="m-0 text-sm text-dim">{t('testing.attempt.loading')}</p>
        ) : loaded.attempt.status === 'submitted' ? (
          <ResultView attempt={loaded.attempt} certificate={loaded.certificate} />
        ) : (
          <InProgress
            initial={loaded.attempt}
            onFinished={(attempt, certificate) => setLoaded({ attempt, certificate })}
          />
        )}
      </div>
    </div>
  );
};

// ── in progress ────────────────────────────────────────────────────────────

interface InProgressProps {
  initial: Attempt;
  /** The attempt came back submitted (the clock ran out, or Submit). */
  onFinished: (attempt: Attempt, certificate: Certificate | null) => void;
}

const InProgress = ({ initial, onFinished }: InProgressProps) => {
  const { t } = useTranslation();
  const [attempt, setAttempt] = useState(initial);
  const [answers, setAnswers] = useState<Record<string, AnswerValue>>(initial.answers ?? {});
  const [saveState, setSaveState] = useState<SaveState>('idle');
  const [now, setNow] = useState(() => Date.now());
  const [playing, setPlaying] = useState<string | null>(null);
  const [progress, setProgress] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const pending = useRef<Record<string, string>>({});
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inFlight = useRef(0);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const refetching = useRef(false);
  const mounted = useRef(true);
  const attemptRef = useRef(attempt);
  attemptRef.current = attempt;

  const level = TEST_LEVELS.find((l) => l.id === attempt.level);
  const accent = level ? themes[level.shelf].accent : undefined;
  const remaining = new Date(attempt.deadlineAt).getTime() - now;

  // A closed refusal carries the finished attempt: show its result.
  const finish = useCallback(
    (done: Attempt, certificate: Certificate | null = null) => {
      audioRef.current?.pause();
      onFinished(done, certificate);
    },
    [onFinished],
  );

  // Saves answers; null clears one. Resolves quietly: the state line says how it went.
  const persist = useCallback(
    async (batch: Record<string, AnswerValue | null>) => {
      inFlight.current += 1;
      setSaveState('saving');
      try {
        await saveTestAnswers(token(), attemptRef.current.id, batch);
        inFlight.current -= 1;
        if (mounted.current && inFlight.current === 0) setSaveState('saved');
      } catch (err) {
        inFlight.current -= 1;
        if (!mounted.current) return;
        if (err instanceof TestingRefusal && err.code === 'closed' && err.details.attempt) {
          finish(err.details.attempt, err.details.certificate ?? null);
        } else {
          setSaveState('error');
        }
      }
    },
    [finish],
  );

  const flushPending = useCallback((): Record<string, string | null> | undefined => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const batch = pending.current;
    pending.current = {};
    return Object.keys(batch).length > 0 ? Object.fromEntries(Object.entries(batch).map(([k, v]) => [k, v.trim() === '' ? null : v])) : undefined;
  }, []);

  const choose = (key: string, index: number) => {
    setAnswers((a) => ({ ...a, [key]: index }));
    void persist({ [key]: index });
  };

  const typeAnswer = (key: string, text: string) => {
    setAnswers((a) => ({ ...a, [key]: text }));
    pending.current[key] = text;
    setSaveState('saving');
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      const batch = flushPending();
      if (batch) void persist(batch);
    }, SAVE_DELAY_MS);
  };

  // The countdown; at zero the server closes the test, so ask for it again.
  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(tick);
  }, []);

  useEffect(() => {
    if (remaining > 0 || refetching.current) return;
    refetching.current = true;
    const reload = async () => {
      try {
        const data = await fetchTestAttempt(token(), attemptRef.current.id);
        if (!mounted.current) return;
        if (data.attempt.status === 'submitted') finish(data.attempt, data.certificate);
      } catch {
        // Try again on a later tick.
      }
      setTimeout(() => {
        refetching.current = false;
      }, REFETCH_GAP_MS);
    };
    void reload();
  }, [remaining, finish]);

  // Leaving the page: stop the sound and send what is still waiting.
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      audioRef.current?.pause();
      const batch = flushPending();
      if (batch) void saveTestAnswers(token(), attemptRef.current.id, batch).catch(() => undefined);
    };
  }, [flushPending]);

  const setPlaysLeft = (clip: string, playsLeft: number) =>
    setAttempt((a) => ({
      ...a,
      sections: a.sections.map((s) => ({
        ...s,
        playsLeft: s.clip === clip ? playsLeft : s.playsLeft,
        tasks: s.tasks.map((task) =>
          task.kind === 'dictation' && task.clip === clip ? { ...task, playsLeft } : task,
        ),
      })),
    }));

  const play = async (clip: string) => {
    if (playing) return;
    setNotice(null);
    setPlaying(clip);
    setProgress(0);
    const stop = () => {
      if (!mounted.current) return;
      setPlaying(null);
      setProgress(0);
    };
    try {
      const p = await playTestClip(token(), attemptRef.current.id, clip);
      setPlaysLeft(clip, p.playsLeft);
      // A media fragment makes the browser start and stop exactly at the clip's ends, so a
      // dictation clip gives away no words before or after it; the checks below are a fallback.
      const fragment = p.end !== null ? `#t=${p.start},${p.end}` : p.start > 0 ? `#t=${p.start}` : '';
      const audio = new Audio(p.url + fragment);
      audioRef.current = audio;
      // Reaching a fragment's end pauses rather than ends.
      audio.addEventListener('pause', stop);
      audio.addEventListener('loadedmetadata', () => {
        if (p.start > 0) audio.currentTime = p.start;
      });
      audio.addEventListener('timeupdate', () => {
        const to = p.end ?? audio.duration;
        if (Number.isFinite(to) && to > p.start) {
          setProgress(Math.min(1, Math.max(0, (audio.currentTime - p.start) / (to - p.start))));
        }
        if (p.end !== null && audio.currentTime >= p.end) {
          audio.pause();
          stop();
        }
      });
      audio.addEventListener('ended', stop);
      audio.addEventListener('error', () => {
        setNotice(t('testing.attempt.playError'));
        stop();
      });
      await audio.play();
    } catch (err) {
      if (err instanceof TestingRefusal && err.code === 'closed' && err.details.attempt) {
        finish(err.details.attempt, err.details.certificate ?? null);
        return;
      }
      if (err instanceof TestingRefusal && err.code === 'no_plays_left') {
        setPlaysLeft(clip, 0);
        setNotice(t('testing.attempt.noPlays'));
      } else {
        setNotice(t('testing.attempt.playError'));
      }
      stop();
    }
  };

  const unanswered = attempt.sections
    .flatMap((s) => s.tasks)
    .filter((task) => !isAnswered(answers[task.key])).length;

  const submit = async () => {
    const message =
      unanswered > 0
        ? t('testing.attempt.confirmUnanswered', { count: unanswered })
        : t('testing.attempt.confirm');
    if (!window.confirm(message)) return;
    setSubmitting(true);
    setNotice(null);
    try {
      const done = await submitTestAttempt(token(), attempt.id, flushPending());
      finish(done.attempt, done.certificate);
    } catch (err) {
      if (err instanceof TestingRefusal && err.code === 'closed' && err.details.attempt) {
        finish(err.details.attempt, err.details.certificate ?? null);
        return;
      }
      setNotice(t('testing.attempt.saveError'));
      setSubmitting(false);
    }
  };

  let taskNumber = 0;

  return (
    <>
      <header className="sticky top-16 z-10 -mx-4 px-4 sm:mx-0 sm:px-0 py-2 bg-room">
        <div className={`${card} px-4 py-3 flex items-center justify-between gap-3`}>
          <div className="flex items-center gap-3 min-w-0">
            <span
              className="flex-none w-11 h-11 rounded-full bg-white border-2 flex items-center justify-center
                text-base font-extrabold text-ink"
              style={{ borderColor: accent }}
            >
              {attempt.level}
            </span>
            <div className="min-w-0">
              <p className={eyebrow}>{t('testing.attempt.eyebrow')}</p>
              <h1 className="m-0 text-base font-bold text-ink truncate">
                {t('testing.attempt.title', { level: attempt.level })}
              </h1>
            </div>
          </div>
          <div className="flex-none text-right">
            <p className={eyebrow}>{t('testing.attempt.timeLeft')}</p>
            <p
              className="m-0 flex items-center justify-end gap-1 text-lg font-extrabold text-ink tabular-nums"
              role="timer"
            >
              <IoTimeOutline size={18} aria-hidden="true" />
              {formatClock(remaining)}
            </p>
          </div>
        </div>
      </header>

      <div className="mt-3 flex flex-col gap-4">
        {attempt.sections.map((section, i) => (
          <section key={section.clip} className={`${card} p-4 sm:p-6`} aria-label={t('testing.attempt.recording', { n: i + 1, total: attempt.sections.length })}>
            <h2 className="m-0 text-lg font-extrabold tracking-tight text-ink">
              {t('testing.attempt.recording', { n: i + 1, total: attempt.sections.length })}
            </h2>
            <PlayControl
              clip={section.clip}
              playsLeft={section.playsLeft}
              playing={playing}
              progress={progress}
              onPlay={play}
            />

            <ol className="m-0 mt-5 p-0 list-none flex flex-col gap-5">
              {section.tasks.map((task) => {
                taskNumber += 1;
                return (
                  <li key={task.key} className="border-t border-line pt-4">
                    <p className={eyebrow}>{t('testing.attempt.taskNumber', { n: taskNumber })}</p>
                    <TaskBody
                      task={task}
                      answer={answers[task.key]}
                      playing={playing}
                      progress={progress}
                      onPlay={play}
                      onChoose={choose}
                      onType={typeAnswer}
                    />
                  </li>
                );
              })}
            </ol>
          </section>
        ))}
      </div>

      {notice && (
        <p role="alert" className="m-0 mt-4 text-sm text-ink">
          {notice}
        </p>
      )}

      <div className="mt-6 flex flex-col sm:flex-row sm:items-center gap-3">
        <button type="button" className={`${buttonPrimary} w-full sm:w-auto sm:px-8`} onClick={submit} disabled={submitting}>
          {submitting ? t('testing.attempt.submitting') : t('testing.attempt.submit')}
        </button>
        <p className="m-0 text-[13px] text-dim" role="status" aria-live="polite">
          {saveState === 'saving' && t('testing.attempt.saving')}
          {saveState === 'saved' && t('testing.attempt.saved')}
          {saveState === 'error' && t('testing.attempt.saveError')}
        </p>
      </div>
    </>
  );
};

interface PlayControlProps {
  clip: string;
  playsLeft: number;
  playing: string | null;
  progress: number;
  onPlay: (clip: string) => void;
}

const PlayControl = ({ clip, playsLeft, playing, progress, onPlay }: PlayControlProps) => {
  const { t } = useTranslation();
  const mine = playing === clip;
  const label = playsLeft <= 0 ? t('testing.attempt.noPlays') : mine ? t('testing.attempt.playing') : t('testing.attempt.play');
  return (
    <div className="mt-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <button
          type="button"
          className={`${buttonSecondary} w-full sm:w-auto`}
          disabled={playsLeft <= 0 || playing !== null}
          onClick={() => onPlay(clip)}
        >
          {mine ? <IoVolumeHighOutline size={18} aria-hidden="true" /> : <IoPlayOutline size={18} aria-hidden="true" />}
          {label}
        </button>
        {playsLeft > 0 && (
          <span className="text-[13px] text-dim">{t('testing.attempt.playsLeft', { count: playsLeft })}</span>
        )}
      </div>
      {mine && (
        <div
          className="mt-3 h-1.5 rounded-full bg-line overflow-hidden"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(progress * 100)}
        >
          <div className="h-full bg-ink" style={{ width: `${progress * 100}%` }} />
        </div>
      )}
    </div>
  );
};

interface TaskBodyProps {
  task: AttemptTask;
  answer: AnswerValue | undefined;
  playing: string | null;
  progress: number;
  onPlay: (clip: string) => void;
  onChoose: (key: string, index: number) => void;
  onType: (key: string, text: string) => void;
}

const Gap = () => {
  const { t } = useTranslation();
  return (
    <span
      role="img"
      aria-label={t('testing.attempt.gap')}
      className="inline-block w-14 mx-1 border-b-2 border-ink align-baseline"
    >
      &nbsp;
    </span>
  );
};

const TaskBody = ({ task, answer, playing, progress, onPlay, onChoose, onType }: TaskBodyProps) => {
  const { t } = useTranslation();

  if (task.kind === 'dictation') {
    return (
      <div className="mt-1">
        <p className="m-0 text-[15px] font-semibold text-ink">{t('testing.attempt.dictationTitle')}</p>
        <PlayControl clip={task.clip} playsLeft={task.playsLeft} playing={playing} progress={progress} onPlay={onPlay} />
        <input
          type="text"
          value={typeof answer === 'string' ? answer : ''}
          onChange={(e) => onType(task.key, e.target.value)}
          placeholder={t('testing.attempt.dictationPlaceholder')}
          aria-label={t('testing.attempt.dictationPlaceholder')}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
          className="mt-3 w-full h-12 px-3 rounded-tile border border-line-strong bg-white text-[15px] text-ink
            focus-visible:outline-2 focus-visible:outline-signal"
        />
      </div>
    );
  }

  const heading =
    task.kind === 'quiz' ? (
      <p className="m-0 text-[16px] font-semibold leading-snug text-ink">{task.question}</p>
    ) : task.kind === 'gapFill' ? (
      <p className="m-0 text-[16px] font-semibold leading-relaxed text-ink">
        {task.sentence.split('___').map((part, i, all) => (
          <Fragment key={i}>
            {part}
            {i < all.length - 1 && <Gap />}
          </Fragment>
        ))}
      </p>
    ) : (
      <>
        <p className="m-0 text-sm text-dim">{t('testing.attempt.wordsQuestion')}</p>
        <p className="m-0 mt-1 text-[16px] font-semibold leading-snug text-ink">{task.phrase}</p>
      </>
    );

  return (
    <div className="mt-1">
      {heading}
      <div role="radiogroup" className="mt-3 flex flex-col gap-2">
        {task.options.map((option, index) => {
          const selected = answer === index;
          return (
            <button
              key={index}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => onChoose(task.key, index)}
              className={`w-full min-h-12 px-3 py-2 flex items-center gap-3 text-left text-[15px] text-ink rounded-tile
                border cursor-pointer transition-colors bg-white focus-visible:outline-2 focus-visible:outline-signal
                ${selected ? 'border-ink bg-room' : 'border-line hover:border-ink'}`}
            >
              <span
                aria-hidden="true"
                className={`flex-none w-5 h-5 rounded-full border-2 flex items-center justify-center ${selected ? 'border-ink' : 'border-line-strong'}`}
              >
                {selected && <span className="w-2.5 h-2.5 rounded-full bg-ink" />}
              </span>
              <span className="min-w-0 break-words">{option}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
};

// ── result ─────────────────────────────────────────────────────────────────

const ResultView = ({ attempt, certificate: earned }: { attempt: Attempt; certificate: Certificate | null }) => {
  const { t } = useTranslation();
  const [certificate, setCertificate] = useState(earned);
  const result = attempt.result;
  const level = TEST_LEVELS.find((l) => l.id === attempt.level);
  const accent = level ? themes[level.shelf].accent : undefined;
  let taskNumber = 0;

  return (
    <>
      <div className={`${card} p-5 sm:p-6`}>
        <div className="flex items-center gap-3">
          <span
            className="flex-none w-12 h-12 rounded-full bg-white border-2 flex items-center justify-center
              text-lg font-extrabold text-ink"
            style={{ borderColor: accent }}
          >
            {attempt.level}
          </span>
          <div className="min-w-0">
            <p className={eyebrow}>{t('testing.attempt.title', { level: attempt.level })}</p>
            {result && (
              <h1 className="m-0 text-[22px] sm:text-2xl font-extrabold tracking-tight text-ink">
                {result.passed ? t('testing.attempt.result.passed') : t('testing.attempt.result.failed')}
              </h1>
            )}
          </div>
        </div>
        {result && (
          <>
            <p className="m-0 mt-4 text-[17px] font-bold text-ink tabular-nums">
              {t('testing.attempt.result.score', { score: result.score, max: result.maxScore })}
            </p>
            <p className="m-0 mt-1 text-sm text-dim tabular-nums">
              {t('testing.attempt.result.percent', { percent: result.percent, pass: result.passPercent })}
            </p>
            {result.timedOut && (
              <p className="m-0 mt-3 text-sm text-ink">{t('testing.attempt.result.timedOut')}</p>
            )}
          </>
        )}
        {result?.passed && certificate && (
          <div className="mt-5 pt-5 border-t border-line flex flex-col gap-3">
            <p className="m-0 flex items-center gap-2 text-[15px] font-bold text-ink">
              <IoRibbonOutline size={20} aria-hidden="true" />
              {t('testing.certificate.earned', { level: certificate.level })}
            </p>
            {certificate.percent > result.percent && (
              <p className="m-0 text-sm text-dim">
                {t('testing.certificate.bestShown', { percent: certificate.percent })}
              </p>
            )}
            <Link to={`/certificate/${certificate.code}`} className={`${buttonPrimary} w-full sm:w-auto sm:px-8`}>
              {t('testing.certificate.open')}
            </Link>
            {certificate.holderName === null && (
              <CertificateNameForm code={certificate.code} onSaved={setCertificate} />
            )}
          </div>
        )}
        <Link to="/testing" className={`${buttonSecondary} mt-5 w-full sm:w-auto sm:px-8`}>
          {t('testing.attempt.back')}
        </Link>
      </div>

      <h2 className="m-0 mt-8 mb-3 text-lg font-extrabold tracking-tight text-ink">
        {t('testing.attempt.result.review')}
      </h2>
      <div className="flex flex-col gap-4">
        {attempt.sections.map((section, i) => (
          <section key={section.clip} className={`${card} p-4 sm:p-6`}>
            <h3 className="m-0 text-base font-bold text-ink">
              {t('testing.attempt.recording', { n: i + 1, total: attempt.sections.length })}
              {section.title ? `: ${section.title}` : ''}
            </h3>
            {section.script && (
              <details className="mt-3 group">
                <summary
                  className="flex items-center gap-1 cursor-pointer text-sm font-semibold text-ink list-none
                    [&::-webkit-details-marker]:hidden focus-visible:outline-2 focus-visible:outline-signal"
                >
                  <IoChevronDownOutline size={16} aria-hidden="true" className="transition-transform group-open:rotate-180" />
                  {t('testing.attempt.result.script')}
                </summary>
                <p className="m-0 mt-2 whitespace-pre-line text-[15px] leading-relaxed text-ink">{section.script}</p>
              </details>
            )}
            <ol className="m-0 mt-4 p-0 list-none flex flex-col gap-4">
              {section.tasks.map((task) => {
                taskNumber += 1;
                return (
                  <li key={task.key} className="border-t border-line pt-4">
                    <ResultTask task={task} answer={attempt.answers[task.key]} n={taskNumber} />
                  </li>
                );
              })}
            </ol>
          </section>
        ))}
      </div>
    </>
  );
};

const ResultTask = ({ task, answer, n }: { task: AttemptTask; answer: AnswerValue | undefined; n: number }) => {
  const { t } = useTranslation();
  const right = task.maxPoints !== undefined && (task.points ?? 0) >= task.maxPoints;

  const prompt =
    task.kind === 'quiz'
      ? task.question
      : task.kind === 'gapFill'
        ? task.sentence.replace('___', '…')
        : task.kind === 'words'
          ? `${t('testing.attempt.wordsQuestion')} ${task.phrase}`
          : t('testing.attempt.dictationTitle');

  const yours =
    task.kind === 'dictation'
      ? typeof answer === 'string' && answer.trim() !== ''
        ? answer
        : null
      : typeof answer === 'number'
        ? (task.options[answer] ?? null)
        : null;
  const correct =
    task.kind === 'dictation'
      ? task.correct
      : typeof task.correct === 'number'
        ? task.options[task.correct]
        : undefined;

  return (
    <div>
      <div className="flex items-start justify-between gap-3">
        <p className={eyebrow}>{t('testing.attempt.taskNumber', { n })}</p>
        {task.maxPoints !== undefined && (
          <p className="m-0 flex items-center gap-1 text-sm font-semibold text-ink tabular-nums">
            {right ? (
              <IoCheckmarkCircleOutline size={18} aria-label={t('testing.attempt.result.right')} />
            ) : (
              <IoCloseCircleOutline size={18} aria-label={t('testing.attempt.result.wrong')} />
            )}
            {t('testing.attempt.result.points', { points: task.points ?? 0, max: task.maxPoints })}
          </p>
        )}
      </div>
      <p className="m-0 mt-1 text-[15px] font-semibold leading-snug text-ink">{prompt}</p>
      <dl className="m-0 mt-2 text-sm">
        <div className="flex flex-wrap gap-x-2">
          <dt className="text-dim">{t('testing.attempt.result.yourAnswer')}:</dt>
          <dd className="m-0 text-ink break-words">{yours ?? t('testing.attempt.result.noAnswer')}</dd>
        </div>
        {correct !== undefined && (
          <div className="flex flex-wrap gap-x-2">
            <dt className="text-dim">{t('testing.attempt.result.correctAnswer')}:</dt>
            <dd className="m-0 font-semibold text-ink break-words">{correct}</dd>
          </div>
        )}
      </dl>
    </div>
  );
};

export default TestAttempt;
