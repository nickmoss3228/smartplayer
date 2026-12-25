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
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  IoCheckmarkCircleOutline,
  IoChevronDownOutline,
  IoClose,
  IoCloseCircleOutline,
  IoPlay,
  IoVolumeHigh,
} from 'react-icons/io5';
import { buttonPrimary, buttonSecondary } from '../components/ui/buttonStyles';
import Sheet from '../components/Sheet/Sheet';
import { useBackLayer, useBackMoves } from '../hooks/useBackNav';
import CertificateNameForm from '../components/Testing/CertificateNameForm';
import Mascot from '../components/Mascot/Mascot';
import { usePenguin } from '../context/PenguinContext';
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
const outlined = 'border-2 border-ink rounded-[14px]';
const barButton = `h-[50px] ${outlined} font-extrabold text-[15px] text-ink cursor-pointer flex items-center justify-center
  focus-visible:outline-2 focus-visible:outline-signal disabled:opacity-50 disabled:cursor-default`;
const dots = 'bg-[radial-gradient(rgba(255,255,255,.16)_1px,transparent_1.4px)] bg-[length:6px_6px]';
// Fixed bottom bar of both screens; the inner box keeps the buttons as wide as the page.
const bottomBar = 'fixed bottom-(--tabbar-h) inset-x-0 z-20 bg-white border-t-2 border-ink px-4 pt-3 pb-5';
const WAVE = [40, 80, 55, 95, 60, 30, 70, 45, 85, 50, 65, 35, 90, 55, 75, 40, 60, 85, 45, 70];
const eyebrow = 'm-0 font-mono text-[12px] uppercase tracking-[0.08em] text-dim';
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
  const { returnTo } = useBackMoves();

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
    <div className="min-h-dvh bg-[#f1efea] pt-(--page-top) pb-12 px-4 sm:px-8 lg:px-14">
      <div className="max-w-3xl mx-auto">
        {loadFailed ? (
          <div className={`${card} p-5`} role="alert">
            <p className="m-0 text-[15px] text-ink">{t('testing.attempt.loadError')}</p>
            <button type="button" onClick={() => returnTo('/testing')} className={`${buttonSecondary} mt-4 w-full sm:w-auto`}>
              {t('testing.attempt.back')}
            </button>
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

  const remaining = new Date(attempt.deadlineAt).getTime() - now;

  // The clock runs on after leaving, so every way out asks first: back (it is a
  // layer that will not close by itself), the cross, and any link around the
  // test, which are the navbar's and the tab bar's.
  const navigate = useNavigate();
  const { leavePage } = useBackMoves();
  const [leaving, setLeaving] = useState<{ to: string | null } | null>(null);
  useBackLayer(true, () => {
    setLeaving({ to: null });
    return false;
  });
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const link = e.target instanceof Element ? e.target.closest('a[href]') : null;
      const to = link?.getAttribute('href');
      if (!to?.startsWith('/') || link?.getAttribute('target') === '_blank') return;
      e.preventDefault();
      e.stopPropagation();
      setLeaving({ to });
    };
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, []);
  const leave = () => {
    if (leaving?.to) navigate(leaving.to);
    else leavePage();
  };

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

  const flat = attempt.sections.flatMap((section, sectionIndex) =>
    section.tasks.map((task) => ({ task, sectionIndex })),
  );
  const [step, setStep] = useState(0);
  const at = Math.min(step, flat.length - 1);
  const current = flat[at];
  const section = current ? attempt.sections[current.sectionIndex] : undefined;
  const last = at >= flat.length - 1;

  return (
    <div className="pb-28">
      {leaving && (
        <Sheet onClose={() => setLeaving(null)} labelledBy="leave-test-title">
          <div className="p-5 pb-7">
            <h2 id="leave-test-title" className="m-0 text-[19px] font-extrabold text-ink">
              {t('testing.attempt.leaveTitle')}
            </h2>
            <p className="m-0 mt-2 text-[15px] leading-snug text-dim">{t('testing.attempt.leaveBody')}</p>
            <div className="mt-5 flex flex-col gap-2">
              <button type="button" onClick={() => setLeaving(null)} className={`${buttonPrimary} w-full`}>
                {t('testing.attempt.leaveStay')}
              </button>
              <button type="button" onClick={leave} className={`${buttonSecondary} w-full`}>
                {t('testing.attempt.leave')}
              </button>
            </div>
          </div>
        </Sheet>
      )}
      <header className={`${outlined} bg-white h-14 pl-1.5 pr-4 flex items-center gap-1`}>
        <button
          type="button"
          onClick={() => setLeaving({ to: null })}
          aria-label={t('testing.attempt.leave')}
          className="flex h-11 w-11 flex-none cursor-pointer items-center justify-center rounded-full text-ink hover:bg-black/5 focus-visible:outline-2 focus-visible:outline-signal"
        >
          <IoClose size={22} aria-hidden="true" />
        </button>
        <h1 className="m-0 flex-1 text-[15px] font-bold text-ink">
          {t('testing.attempt.testTitle', { level: attempt.level })}
        </h1>
        <p
          className="m-0 px-2.5 py-1.5 rounded-[10px] border-2 border-ink flex items-center text-sm font-extrabold text-ink tabular-nums"
          role="timer"
          aria-label={t('testing.attempt.timeLeft')}
        >
          {formatClock(remaining)}
        </p>
      </header>

      <div className="mt-2.5 flex gap-1" aria-hidden="true">
        {flat.map(({ task }, i) => (
          <span
            key={task.key}
            className={`flex-1 h-1.5 rounded-md ${isAnswered(answers[task.key]) || i === at ? 'bg-ink' : 'bg-[#cfcbc2]'}`}
          />
        ))}
      </div>

      {section && current && (
        <>
          <PlayPanel
            eyebrow={t('testing.attempt.recording', { n: current.sectionIndex + 1, total: attempt.sections.length })}
            clip={section.clip}
            playsLeft={section.playsLeft}
            playing={playing}
            progress={progress}
            onPlay={play}
            className="mt-3.5"
          />

          <div className="mt-4" key={current.task.key}>
            <p className="m-0 text-xs font-extrabold text-[#555]">
              {t('testing.attempt.taskOf', { n: at + 1, total: flat.length })}
            </p>
            <TaskBody
              task={current.task}
              answer={answers[current.task.key]}
              playing={playing}
              progress={progress}
              onPlay={play}
              onChoose={choose}
              onType={typeAnswer}
            />
          </div>
        </>
      )}

      {notice && (
        <p role="alert" className="m-0 mt-4 text-sm text-ink">
          {notice}
        </p>
      )}
      <p className="m-0 mt-3 min-h-5 text-[13px] text-dim" role="status" aria-live="polite">
        {saveState === 'saving' && t('testing.attempt.saving')}
        {saveState === 'saved' && t('testing.attempt.saved')}
        {saveState === 'error' && t('testing.attempt.saveError')}
      </p>

      <div className={bottomBar}>
        <div className="max-w-3xl mx-auto flex gap-2">
          <button
            type="button"
            className={`${barButton} flex-1 bg-white`}
            onClick={() => setStep(Math.max(0, at - 1))}
            disabled={at === 0}
          >
            {t('testing.attempt.prev')}
          </button>
          {last ? (
            <button type="button" className={`${barButton} flex-[2] bg-ink text-white`} onClick={submit} disabled={submitting}>
              {submitting ? t('testing.attempt.submitting') : t('testing.attempt.submit')}
            </button>
          ) : (
            <button
              type="button"
              className={`${barButton} flex-[2] bg-ink text-white`}
              onClick={() => setStep(at + 1)}
            >
              {t('testing.attempt.next')}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

interface PlayPanelProps {
  clip: string;
  playsLeft: number;
  playing: string | null;
  progress: number;
  onPlay: (clip: string) => void;
  /** The small heading above the player, such as "Recording 2 of 3". */
  eyebrow?: string;
  className?: string;
}

// The black panel: a big round play button, a bar waveform that fills as the clip plays, plays left.
const PlayPanel = ({ clip, playsLeft, playing, progress, onPlay, eyebrow: heading, className = '' }: PlayPanelProps) => {
  const { t } = useTranslation();
  const mine = playing === clip;
  const label = playsLeft <= 0 ? t('testing.attempt.noPlays') : mine ? t('testing.attempt.playing') : t('testing.attempt.play');
  const filled = mine ? progress * WAVE.length : 0;
  return (
    <section className={`relative overflow-hidden rounded-[22px] bg-ink text-white p-[18px] ${className}`}>
      <div className={`absolute inset-0 ${dots}`} aria-hidden="true" />
      {heading && (
        <p className="relative m-0 text-xs font-extrabold uppercase tracking-[0.12em] text-white/75">{heading}</p>
      )}
      <div className={`relative flex items-center gap-3.5 ${heading ? 'mt-3.5' : ''}`}>
        <button
          type="button"
          aria-label={label}
          className="flex-none w-16 h-16 rounded-full bg-white text-ink flex items-center justify-center cursor-pointer
            focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:opacity-60 disabled:cursor-default"
          disabled={playsLeft <= 0 || playing !== null}
          onClick={() => onPlay(clip)}
        >
          {mine ? <IoVolumeHigh size={26} aria-hidden="true" /> : <IoPlay size={26} aria-hidden="true" />}
        </button>
        <div className="flex-1 min-w-0">
          <div
            className="h-[34px] flex items-center gap-[3px]"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round((mine ? progress : 0) * 100)}
          >
            {WAVE.map((h, i) => (
              <span
                key={i}
                className={`flex-1 rounded-sm ${i < filled ? 'bg-white' : 'bg-white/35'}`}
                style={{ height: `${h}%` }}
              />
            ))}
          </div>
          <p className="m-0 mt-1.5 text-[13px] font-bold">
            {t('testing.attempt.playsLeftLabel', { count: playsLeft })}
          </p>
        </div>
      </div>
    </section>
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
      className="inline-block w-14 mx-1 border-b-[3px] border-ink align-baseline"
    >
      &nbsp;
    </span>
  );
};

const inputStyle = `mt-3 w-full h-[54px] px-3.5 ${outlined} bg-white text-[15px] font-semibold text-ink
  focus-visible:outline-2 focus-visible:outline-signal`;

const TaskBody = ({ task, answer, playing, progress, onPlay, onChoose, onType }: TaskBodyProps) => {
  const { t } = useTranslation();

  if (task.kind === 'dictation') {
    return (
      <div className="mt-1">
        <h2 className="m-0 text-[20px] font-black leading-tight text-ink">{t('testing.attempt.dictationTitle')}</h2>
        <PlayPanel
          clip={task.clip}
          playsLeft={task.playsLeft}
          playing={playing}
          progress={progress}
          onPlay={onPlay}
          className="mt-3"
        />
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
          className={inputStyle}
        />
      </div>
    );
  }

  const heading =
    task.kind === 'quiz' ? (
      <h2 className="m-0 text-[20px] font-black leading-tight text-ink">{task.question}</h2>
    ) : task.kind === 'gapFill' ? (
      <h2 className="m-0 text-[20px] font-black leading-snug text-ink">
        {task.sentence.split('___').map((part, i, all) => (
          <Fragment key={i}>
            {part}
            {i < all.length - 1 && <Gap />}
          </Fragment>
        ))}
      </h2>
    ) : (
      <>
        <p className="m-0 text-sm text-dim">{t('testing.attempt.wordsQuestion')}</p>
        <h2 className="m-0 mt-1 text-[20px] font-black leading-tight text-ink">{task.phrase}</h2>
      </>
    );

  return (
    <div className="mt-1">
      {heading}
      <div role="radiogroup" className="mt-3.5 flex flex-col gap-2">
        {task.options.map((option, index) => {
          const selected = answer === index;
          return (
            <button
              key={index}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => onChoose(task.key, index)}
              className={`w-full min-h-[54px] px-3.5 py-2.5 flex items-center gap-3 text-left text-[15px] font-semibold
                ${outlined} cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-signal
                ${selected ? 'bg-ink text-white' : 'bg-white text-ink'}`}
            >
              <span
                aria-hidden="true"
                className={`flex-none w-7 h-7 rounded-lg flex items-center justify-center font-bold
                  ${selected ? 'bg-white text-ink' : 'border-2 border-ink'}`}
              >
                {String.fromCharCode(65 + index)}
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

const KIND_ORDER = ['quiz', 'gapFill', 'words', 'dictation'] as const;

const ResultView = ({ attempt, certificate: earned }: { attempt: Attempt; certificate: Certificate | null }) => {
  const { t } = useTranslation();
  const { look } = usePenguin();
  const [certificate, setCertificate] = useState(earned);
  const [reviewing, setReviewing] = useState(false);
  const result = attempt.result;
  const passed = result?.passed === true;
  const index = TEST_LEVELS.findIndex((l) => l.id === attempt.level);
  const next = passed ? TEST_LEVELS[index + 1] : undefined;
  const earnedCert = passed && certificate ? certificate : null;
  let taskNumber = 0;

  // One bar per task kind: points won against points to win.
  const kinds = KIND_ORDER.map((kind) => {
    const tasks = attempt.sections.flatMap((s) => s.tasks).filter((task) => task.kind === kind);
    return {
      kind,
      score: tasks.reduce((sum, task) => sum + (task.points ?? 0), 0),
      total: tasks.reduce((sum, task) => sum + (task.maxPoints ?? 0), 0),
    };
  }).filter((k) => k.total > 0);

  const { returnTo } = useBackMoves();
  const backLink = (primary: boolean) => (
    <button type="button" onClick={() => returnTo('/testing')} className={`${barButton} ${primary ? 'w-full bg-ink text-white' : 'flex-1 h-[46px] bg-white text-sm'}`}>
      {t('testing.attempt.back')}
    </button>
  );

  return (
    <div className="pb-48">
      <section className="relative overflow-hidden rounded-[22px] bg-ink text-white text-center px-4 pt-7 pb-[22px]">
        <div
          className="absolute -inset-[240px] bg-[repeating-conic-gradient(rgba(255,255,255,.1)_0_7deg,transparent_7deg_14deg)]"
          aria-hidden="true"
        />
        <div className={`absolute inset-0 opacity-50 ${dots}`} aria-hidden="true" />
        {result && (
          <>
            <h1 className="relative m-0 text-xs font-extrabold uppercase tracking-[0.14em] text-white/75">
              {passed
                ? t('testing.attempt.result.passedTitle', { level: attempt.level })
                : t('testing.attempt.result.failedTitle', { level: attempt.level })}
            </h1>
            <p className="relative m-0 mt-1 text-[72px] font-black leading-none tabular-nums">{result.percent}%</p>
            <p className="relative m-0 mt-1 text-sm">
              {t('testing.attempt.result.passMark', { pass: result.passPercent })}
            </p>
            <p className="relative m-0 mt-1 text-[13px] text-white/75 tabular-nums">
              {t('testing.attempt.result.score', { score: result.score, max: result.maxScore })}
            </p>
            {result.timedOut && (
              <p className="relative m-0 mt-2 text-sm">{t('testing.attempt.result.timedOut')}</p>
            )}
          </>
        )}
        {earnedCert && (
          <div
            className="relative mx-auto mt-4 w-60 -rotate-3 rounded-[10px] bg-white text-ink px-3.5 py-3
              outline-2 -outline-offset-[7px] outline-ink"
          >
            <p className="m-0 text-[12px] font-extrabold uppercase tracking-[0.2em]">
              {t('testing.attempt.result.certCard')}
            </p>
            <p className="m-0 mt-1 text-[44px] font-black leading-none">{earnedCert.level}</p>
            <p className="m-0 mt-0.5 text-[13px] font-bold truncate">
              {earnedCert.holderName ?? t('testing.attempt.result.yourName')}
            </p>
          </div>
        )}
      </section>

      {result && (
        <div className="mt-3.5 flex items-end gap-2.5">
          <span className="w-16 flex-none">
            <Mascot action={passed ? 'present' : 'sad'} expression={passed ? 'happy' : 'sad'} look={look} className="w-full" />
          </span>
          <p className="m-0 flex-1 rounded-[14px] border-2 border-ink bg-white px-3 py-2.5 text-sm font-semibold text-ink">
            {passed ? t('testing.attempt.result.penguinPassed') : t('testing.attempt.result.penguinFailed')}
          </p>
        </div>
      )}

      {kinds.length > 0 && (
        <ul className="m-0 mt-3.5 p-0 list-none flex flex-col gap-2">
          {kinds.map(({ kind, score, total }) => (
            <li key={kind} className="flex items-center gap-2.5 text-sm text-ink">
              <span className="w-[130px] flex-none">{t(`testing.attempt.result.kind.${kind}`)}</span>
              <span className="flex-1 h-2.5 rounded-full border-2 border-ink overflow-hidden">
                <span className="block h-full bg-ink" style={{ width: `${(score / total) * 100}%` }} />
              </span>
              <b className="w-10 flex-none text-right tabular-nums">
                {score}/{total}
              </b>
            </li>
          ))}
        </ul>
      )}

      {earnedCert && (
        <div className="mt-4 flex flex-col gap-2">
          <p className="m-0 text-[15px] font-bold text-ink">
            {t('testing.certificate.earned', { level: earnedCert.level })}
          </p>
          {result && earnedCert.percent > result.percent && (
            <p className="m-0 text-sm text-dim">{t('testing.certificate.bestShown', { percent: earnedCert.percent })}</p>
          )}
          {earnedCert.holderName === null && (
            <CertificateNameForm code={earnedCert.code} onSaved={setCertificate} />
          )}
        </div>
      )}

      {reviewing && (
        <>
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
      )}

      <div className={bottomBar}>
        <div className="max-w-3xl mx-auto flex flex-col gap-2">
          {earnedCert ? (
            <Link to={`/certificate/${earnedCert.code}`} className={`${barButton} bg-ink text-white`}>
              {t('testing.attempt.result.openShare')}
            </Link>
          ) : (
            backLink(true)
          )}
          <div className="flex gap-2">
            <button
              type="button"
              aria-expanded={reviewing}
              onClick={() => setReviewing((open) => !open)}
              className={`${barButton} flex-1 h-[46px] bg-white text-sm`}
            >
              {t('testing.attempt.result.reviewToggle')}
            </button>
            {next ? (
              <Link to={`/testing?level=${next.id}`} className={`${barButton} flex-1 h-[46px] bg-white text-sm`}>
                {t('testing.attempt.result.nextLevel', { level: next.id })}
              </Link>
            ) : earnedCert ? (
              backLink(false)
            ) : null}
          </div>
        </div>
      </div>
    </div>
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
