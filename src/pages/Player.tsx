import React, {
  useRef,
  useState,
  useCallback,
  useMemo,
  useEffect,
} from "react";
import { Link, useNavigate, useSearchParams, useParams, useLocation } from "react-router-dom";
import { TRY_IT_PATH, TRY_IT_STATE } from "../components/IcebergLanding/tryIt";
import { useAuth } from "../context/AuthContext";
import WaveformPlayer from "../components/Player/WaveformPlayer";
import Quiz from "../components/Quiz/Quiz";
import { Difficulty, QuizResults, WaveSurferInstance } from "../types/Player";
import { useProgress } from "../context/ProgressContext";
import { useEntitlements } from "../context/EntitlementsContext";
import { storyKey } from "../config/priceCatalog";
import { useCatalog } from "../context/CatalogContext";
import { useTranslation } from "react-i18next";
import { IoChatbubbleEllipsesOutline, IoCloseOutline, IoCloudDoneOutline, IoMicOffOutline, IoMicOutline } from "react-icons/io5";
import { saveLastPlayed } from "../services/lastPlayed";
import { SignupWallSheet } from "../components/LevelProgress/SignupWallSheet";
import { useAppSelector } from "../hooks/hooks";
import { useRepeatMode } from "../components/Player/hooks/useRepeatMode";
import { RepeatModeBar } from "../components/Player/RepeatMode/RepeatModeBar";
import { RepeatReplay } from "../components/Player/RepeatMode/RepeatReplay";
import { uploadVoiceShare, voiceSharePageUrl } from "../services/voiceShareServices";
import FeedbackModal from "../components/Feedback/FeedbackModal";
import { resolveStory, findResolvedTrack, withLocalizedTitles } from "../modules/story/resolveStory";
import { useAppLocale } from "../types/storyGroups";
import { useVocabAudio } from "../components/Player/hooks/useVocabAudio";
import { WordBoard } from "../components/Player/Vocabulary/WordBoard";
import { DictationBoard } from "../components/Player/Vocabulary/DictationBoard";
import { GapFillBoard } from "../components/Player/Vocabulary/GapFillBoard";
import { fetchGapFill, type GapFillItem } from "../services/gapFillServices";
import { wordKey, type WindowWord } from "../modules/vocab/textShape";
import { PanelQuiz } from "../components/Player/PanelQuiz/PanelQuiz";
import {
  PracticeModal,
  type PracticeKind,
  type PracticeOption,
} from "../components/Player/Practice/PracticeModal";
import { questionsFromClips } from "../modules/comicPractice/panelQuizRounds";
import {
  isPanelQuizDone,
  markPanelQuizDone,
  passed as panelQuizPassed,
} from "../modules/comicPractice/panelQuizProgress";
import {
  fetchPublishedStoryStrict,
  peekPublishedStory,
  PublishedStory,
} from "../services/storyServices";
import { AudioTrack } from "../types";
import { useListeningTimeSync } from "../hooks/useListeningTimeSync";
import { useVocabProgress } from "../components/Player/hooks/useVocabProgress";
import { getGuestStoryProgress, saveGuestQuizResult } from "../services/guestProgress";
import { useBackLayer, useBackMoves, useGoBack } from "../hooks/useBackNav";
import { fetchQuizQuestions } from "../services/quizServices";
import { preloadAudio } from "../services/preload";
import { QuizQuestion } from "../types/Quiz";
import { formatPartList, skippedParts } from "../modules/hub/remainingParts";
import { useGuide } from "../components/PenguinGuide/useGuide";
import GuideButton from "../components/PenguinGuide/GuideButton";
import PlayerGuide from "../components/PenguinGuide/PlayerGuide";
import RunningTitle from "../components/Player/RunningTitle";
import { usePageTint } from "../hooks/usePageTint";
import { useStore } from "react-redux";
import type { RootState } from "../store/store";
import type { PlayerXp } from "../types";
import { useExperience, useExperienceActions } from "../context/ExperienceContext";
import { usePartListening, type FinishedListen } from "../modules/experience/usePartListening";
import { guestQuiz } from "../modules/experience/guestExperience";
import { scaled, type QuizKind } from "../modules/experience/math";
import { completeComicQuiz } from "../services/experienceServices";
import FinishWindow from "../components/Experience/FinishWindow";
import MissedWindow from "../components/Experience/MissedWindow";
import RecordPromo from "../components/Experience/RecordPromo";
import PenguinVisits from "../components/Experience/PenguinVisits";

// Whether a track's «Практика» button (the quiz and the practice games) stays
// unlocked persists across visits (not just the current session) once the
// student has heard the whole track once — otherwise navigating away and
// back would make them re-listen just to see the button again.
const getListenedKey = (difficulty: string, storySlug: string, level: number) =>
  `listenedFully_${difficulty}_${storySlug}_${level}`;
import { api } from "../services/apiClient";
import { reachGoal } from "../lib/metrika";

const hasListenedFullyStored = (difficulty: string, storySlug: string, level: number): boolean =>
  localStorage.getItem(getListenedKey(difficulty, storySlug, level)) === "true";

const markListenedFullyStored = (difficulty: string, storySlug: string, level: number): void => {
  localStorage.setItem(getListenedKey(difficulty, storySlug, level), "true");
};

// Set once the guest has been offered to save their progress (see showSavePrompt).
const SAVE_PROMPT_KEY = "malako:savePromptShown";
const readFlag = (key: string): boolean => {
  try {
    return localStorage.getItem(key) !== null;
  } catch {
    return false;
  }
};
const writeFlag = (key: string): void => {
  try {
    localStorage.setItem(key, "1");
  } catch {
    // private mode: the prompt may come back next time, nothing worse
  }
};

// Used only while a DB-backed story's tracks are still being fetched (static
// stories always have audioTracks populated synchronously, so this never
// applies to them) — keeps audioTrack.id/.title/.audio safely accessible
// instead of undefined during that brief window.
const PLACEHOLDER_TRACK: AudioTrack = { id: "", title: "", audio: "", subtitles: [], timeMarkers: [] };

const Player = React.memo(() => {
  const { user, loading: authLoading } = useAuth();
  const { owns, entitlementsLoading } = useEntitlements();
  const { economy } = useExperience();
  const { applyReward, holdCelebrations } = useExperienceActions();
  const store = useStore<RootState>();
  const [searchParams] = useSearchParams();
  const { t, i18n } = useTranslation();
  const locale = useAppLocale();

  const {
    difficulty: urlDifficulty,
    storySlug: storySlugParam,
    trackNumber: urlTrackNumber,
  } = useParams<{
    difficulty: string;
    storySlug: string;
    trackNumber: string;
  }>();
  const storySlug = storySlugParam ?? "leo";


  const difficulty = (urlDifficulty ||
    searchParams.get("difficulty") ||
    "easy") as Difficulty;
  const level = urlTrackNumber
    ? parseInt(urlTrackNumber)
    : parseInt(searchParams.get("level") || "1");

  const backPath = storySlug
    ? `/levels/${difficulty}/${storySlug}`
    : `/levels/${difficulty}`;

  const { refreshStoryProgress, getStoryData, storyProgress, isInitialLoad } = useProgress();

  const navigate = useNavigate();
  const goBack = useGoBack();
  const { leavePage, replacePage } = useBackMoves();
  const routerLocation = useLocation();

  const wavesurferRef = useRef<WaveSurferInstance | null>(null);
  // Derived, not synced in an effect, so the waveform never mounts with the
  // previous part's audio.
  const selectedTrackId = level.toString();
  const [saveError, setSaveError] = useState(false);
  const [showQuiz, setShowQuiz] = useState(false);
  const [showPanelQuiz, setShowPanelQuiz] = useState(false);
  // The practice window: opens by itself when a part ends, and from «Практика».
  const [showPractice, setShowPractice] = useState(false);
  // «Послушай себя»: the student's own recording from «Повтори за мной».
  const [showReplay, setShowReplay] = useState(false);
  // Bumped when progress kept in this browser changes (a guest's quiz, the
  // comic game), so the ticks in the practice window are read again.
  const [localProgressTick, setLocalProgressTick] = useState(0);
  const [quizResults, setQuizResults] = useState<QuizResults | null>(null);
  const [quizQuestions, setQuizQuestions] = useState<QuizQuestion[] | null>(null);
  const [quizLoading, setQuizLoading] = useState(false);
  const [quizLoadError, setQuizLoadError] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showFeedback, setShowFeedback] = useState(false);

  const handleOpenFeedback = useCallback(() => {
    setShowFeedback(true);
  }, []);

  const handleCloseFeedback = useCallback(() => {
    setShowFeedback(false);
  }, []);

  // tracks whether the student has listened to the full audio — seeded from
  // localStorage so returning to a finished track keeps the quiz buttons visible
  const [hasListenedFully, setHasListenedFully] = useState(() =>
    hasListenedFullyStored(difficulty, storySlug, level),
  );

  // Push accumulated listening time to the backend while actually on the
  // player, not just when the Dashboard happens to be open.
  useListeningTimeSync(!!user);

  // Which vocab words the student has ever correctly identified — colors
  // their chips in the Player and feeds the Dashboard's "Words Learned" stat.
  const { learnedWords, markLearned } = useVocabProgress(!!user);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [routerLocation.pathname]);

  // `top` is the gradient's first colour, for the strip under the phone's status bar. A plain
  // hex, because Tailwind's own is outside sRGB and blends differently in the two places.
  const themes: Record<Difficulty, { background: string; top: string }> = {
    easy: { background: "from-green-500 via-emerald-500 to-teal-500", top: "#00c950" },
    medium: { background: "from-[#f08c00] via-orange-500 to-red-500", top: "#f08c00" },
    hard: { background: "from-red-500 via-purple-500 to-pink-500", top: "#fb2c36" },
  };

  const theme = themes[difficulty] || themes.easy;
  // What the top edge really looks like: the panel over the gradient is 15% white.
  const topColor = `color-mix(in srgb, white 15%, ${theme.top})`;
  usePageTint(topColor);

  // Reset per-track UI state whenever the level changes, but restore the
  // listened-gate from storage instead of always relocking it.
  useEffect(() => {
    setShowQuiz(false);
    setSaveError(false);
    setShowPanelQuiz(false);
    setShowPractice(false);
    setShowReplay(false);
    setQuizResults(null);
    setQuizQuestions(null);
    setQuizLoadError(false);
    setHasListenedFully(hasListenedFullyStored(difficulty, storySlug, level));
  }, [level, difficulty, storySlug]);

  // ── Paywall ───────────────────────────────────────────────────────────
  // Same rule as the level grid (useLevelProgressPage) and the server
  // (config/entitlements.js), for guests and members alike. The grid never
  // links a locked part, but a URL can: send the learner back to the grid with
  // the offer open instead of leaving them on a silent player.
  const { getCatalogStory, paywallEnabled, signupWallEnabled, catalogLoading } = useCatalog();
  const catalogEntry = getCatalogStory(storyKey(difficulty, storySlug));
  // Deliberately the same expression the level grid uses, because these two
  // used to disagree twice over: this one treated a story missing from the
  // catalog as OWNED (fail open, where the grid failed closed), and it derived
  // the allowance from the story's length with freeAllowanceFor() instead of
  // reading the row, so an admin who set freeParts got a grid and a player that
  // disagreed about which parts play.
  const storyOwned = catalogEntry
    ? !catalogEntry.paid ||
      owns(difficulty, storySlug) ||
      (!paywallEnabled && (Boolean(user) || !signupWallEnabled))
    : false;
  const allowance =
    catalogEntry && !storyOwned
      ? { freeParts: catalogEntry.freeParts, previewSeconds: catalogEntry.previewSeconds }
      : null;
  // A story the catalog does not list plays nothing — but only once we know the
  // catalog has actually arrived, or the first frame would bounce everyone.
  const unlisted = !catalogLoading && !catalogEntry;
  const partLocked =
    unlisted ||
    (allowance !== null &&
      !(level <= allowance.freeParts || (allowance.previewSeconds !== null && level === 1)));
  // Part 1 of an unowned short story plays for this long, then stops.
  const previewSeconds =
    allowance !== null && allowance.previewSeconds !== null && level === 1 && level > allowance.freeParts
      ? allowance.previewSeconds
      : null;

  useEffect(() => {
    // Ownership is unknown until both have loaded; redirecting earlier would
    // bounce a paying customer off their own story.
    if (authLoading || entitlementsLoading || catalogLoading) return;
    if (partLocked) navigate(backPath, { replace: true, state: { openPaywall: true } });
  }, [authLoading, entitlementsLoading, catalogLoading, partLocked, navigate, backPath]);

  const [previewEnded, setPreviewEnded] = useState(false);

  useEffect(() => {
    setPreviewEnded(false);
    if (previewSeconds === null) return;
    // Polled rather than hooked into the waveform's events: Enhanced mode
    // drives playback segment by segment and resumes on its own, so a one-off
    // pause at the boundary would be undone. Every tick past the limit pauses
    // again, and the dialog below covers the controls.
    const id = window.setInterval(() => {
      const ws = wavesurferRef.current as unknown as {
        getCurrentTime?: () => number;
        pause?: () => void;
      } | null;
      const time = ws?.getCurrentTime?.();
      if (typeof time === "number" && time >= previewSeconds) {
        ws?.pause?.();
        setPreviewEnded(true);
      }
    }, 250);
    return () => window.clearInterval(id);
  }, [previewSeconds, level]);

  // Resolved once, from ONE source — the published story (see
  // modules/story/resolveStory.ts). Nothing plays until the server answers.
  // A story already fetched (by the shelf, the hub, or the last part) paints at once.
  const [dbStory, setDbStory] = useState<PublishedStory | null>(() => peekPublishedStory(difficulty, storySlug));
  const [dbChecked, setDbChecked] = useState(() => dbStory !== null);
  // A network/server failure (not a 404): shown with a Retry, which bumps loadAttempt.
  const [dbLoadError, setDbLoadError] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setDbLoadError(false);
    const known = peekPublishedStory(difficulty, storySlug);
    if (known) {
      setDbStory(known);
      setDbChecked(true);
      return;
    }
    setDbChecked(false);
    const load = async () => {
      try {
        const story = await fetchPublishedStoryStrict(difficulty, storySlug);
        if (cancelled) return;
        setDbStory(story);
      } catch {
        if (cancelled) return;
        setDbLoadError(true);
      }
      setDbChecked(true);
    };
    load();
    return () => {
      cancelled = true;
    };
  }, [difficulty, storySlug, loadAttempt]);

  const resolvedStory = useMemo(() => {
    const resolved = resolveStory(difficulty, storySlug, dbStory);
    // The header names the part in the reader's language, as the grid does.
    return { ...resolved, tracks: withLocalizedTitles(resolved, dbStory, locale) };
  }, [dbStory, difficulty, storySlug, locale]);
  const audioTracks = resolvedStory.tracks;
  const dbStoryLoading = !dbChecked;
  // The desktop header's eyebrow: the story's name, as the shelves show it.
  const storyTitle = dbStory?.localized?.title?.[locale]?.trim() || dbStory?.storyName;

  const resolvedStorySlug =
    storySlug ??
    (difficulty === "easy"
      ? "leo"
      : difficulty === "medium"
        ? "maya"
        : difficulty === "hard"
          ? "daniel"
          : "leo");

  // Quiz questions come from the backend (answer-free) instead of the local
  // audioData files — fetched lazily, only once the student actually opens
  // the quiz for this track.
  useEffect(() => {
    if (!showQuiz) return;
    let cancelled = false;
    setQuizLoading(true);
    setQuizLoadError(false);
    fetchQuizQuestions(difficulty, resolvedStorySlug, level)
      .then((questions) => {
        if (!cancelled) setQuizQuestions(questions);
      })
      .catch((error) => {
        console.error("Failed to load quiz questions:", error);
        if (!cancelled) setQuizLoadError(true);
      })
      .finally(() => {
        if (!cancelled) setQuizLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [showQuiz, difficulty, resolvedStorySlug, level]);

  // Warm the browser cache for the next track.
  //
  // This used to be an axios.head(), which did nothing useful three times over:
  // a HEAD response has no body so it populates no cache, there is no CDN edge
  // in front of the bucket to warm, and a cross-origin axios.head needs a CORS
  // preflight the bucket doesn't answer — so it was failing silently into an
  // empty catch. A real ranged GET through an <audio> element (no crossOrigin
  // attribute, so it's a no-CORS media load) actually fills the cache.
  useEffect(() => {
    const nextTrack = audioTracks.find((t) => t.id === (level + 1).toString());
    if (!nextTrack?.audio) return;

    // 'metadata' fetches only the container header, 'low' keeps it out of the
    // way of the track that's actually playing.
    const element = preloadAudio(nextTrack.audio, "metadata", "low");
    return () => {
      // Abort the in-flight fetch if the student moves on before it lands.
      element.src = "";
      element.load();
    };
  }, [level, audioTracks]);

  const audioTrack = useMemo(
    () =>
      audioTracks.find((track) => track.id === selectedTrackId) ||
      audioTracks[0] ||
      PLACEHOLDER_TRACK,
    [selectedTrackId, audioTracks],
  );

  // A part number the story does not have (NaN, 0, 99) would play the first
  // track under the wrong number; once the story is here, send the learner back.
  const levelOutOfRange =
    dbChecked &&
    !dbLoadError &&
    audioTracks.length > 0 &&
    !(Number.isInteger(level) && level >= 1 && level <= audioTracks.length);
  useEffect(() => {
    if (levelOutOfRange) navigate(backPath, { replace: true });
  }, [levelOutOfRange, navigate, backPath]);

  // The landing's «Продолжить» card points back here (services/lastPlayed.ts).
  // Written only for a part that actually plays: not locked, not out of range.
  const partPlays =
    !!dbStory && !catalogLoading && !partLocked && !levelOutOfRange && audioTracks.length > 0;
  useEffect(() => {
    if (!partPlays || !dbStory) return;
    saveLastPlayed({
      difficulty,
      storySlug: resolvedStorySlug,
      part: level,
      titles: {
        ru: dbStory.localized?.title?.ru?.trim() || dbStory.storyName,
        en: dbStory.localized?.title?.en?.trim() || dbStory.storyName,
      },
    });
  }, [partPlays, dbStory, difficulty, resolvedStorySlug, level]);

  // Arrived from the landing's «Попробуй сам», which picks the easy level for
  // the visitor: offer the level picker in case it is the wrong one. Router
  // state, so it is gone on the next part, a reload or a shared link.
  const fromLanding = Boolean(
    (routerLocation.state as { fromLanding?: boolean } | null)?.fromLanding,
  );

  // After a guest's first passed quiz, offer to keep the progress by signing
  // up, once per browser. Their progress is in localStorage until then, and
  // AuthContext moves it into the new account.
  const [showSavePrompt, setShowSavePrompt] = useState(false);
  useEffect(() => setShowSavePrompt(false), [level, difficulty, storySlug]);

  // A guest behind the sign-up wall plays parts 1..guestFreeParts of this
  // story; null when nothing stops them (signed in, wall off, story open).
  // Passing the last of those parts' quizzes is the moment to ask them to sign
  // up: everything they did so far is kept (AuthContext migrates it).
  const guestFreeParts =
    !user && !paywallEnabled && signupWallEnabled && allowance && Number.isFinite(allowance.freeParts)
      ? allowance.freeParts
      : null;
  const [showFinishedWall, setShowFinishedWall] = useState(false);
  useEffect(() => setShowFinishedWall(false), [level, difficulty, storySlug]);

  const handleWavesurferMount = useCallback(
    (wavesurfer: WaveSurferInstance) => {
      wavesurferRef.current = wavesurfer;
    },
    [],
  );

  // ── Experience ──────────────────────────────────────────────────────────
  // What has been heard of this part, and the windows its end opens: the
  // finish window once every sentence was heard, or the one naming the
  // sentences still missing.
  const [finish, setFinish] = useState<FinishedListen | null>(null);
  const [missed, setMissed] = useState<number[] | null>(null);
  /** The missing sentences stay marked on the bar until they are heard. */
  const [missedMarks, setMissedMarks] = useState<number[]>([]);
  const [playerOrder, setPlayerOrder] = useState<PlayerXp["order"]>(null);
  const finishedAt = useRef(0);
  useEffect(() => {
    setFinish(null);
    setMissed(null);
    setMissedMarks([]);
  }, [level, difficulty, storySlug]);

  const markerStarts = useMemo(() => (audioTrack.timeMarkers ?? []).map((m) => m.time), [audioTrack]);
  const sosClips = useMemo(
    () => (audioTrack.helpAudio ?? []).flatMap((url, i) => (url ? [i] : [])),
    [audioTrack],
  );
  // A part the server would not pay for (locked, or a timed preview) counts nothing.
  const xpOn = partPlays && !authLoading && !entitlementsLoading && previewSeconds === null;

  const unlockPractice = useCallback(() => {
    setHasListenedFully(true);
    markListenedFullyStored(difficulty, storySlug, level);
  }, [difficulty, storySlug, level]);

  const handleListenFinished = useCallback(
    (finished: FinishedListen) => {
      finishedAt.current = Date.now();
      // «Подряд» plays on past the last sentence that was missing.
      (wavesurferRef.current as unknown as { pause?: () => void } | null)?.pause?.();
      unlockPractice();
      setMissed(null);
      setMissedMarks([]);
      setFinish(finished);
    },
    [unlockPractice],
  );

  const part = usePartListening({
    enabled: xpOn,
    signedIn: Boolean(user),
    difficulty,
    storyId: String(resolvedStorySlug),
    partNumber: level,
    markers: markerStarts,
    sosClips,
    onListenFinished: handleListenFinished,
  });
  const { sentenceDone, completesListen, missing, settled, recordingHeard, listening, best, last: lastSentence, sosClipHeard, lastSos, reload: reloadListening } = part;

  useEffect(() => {
    if (lastSentence) setMissedMarks((list) => (list.length > 0 ? list.filter((i) => i !== lastSentence.index) : list));
  }, [lastSentence]);

  // called by WaveformPlayer when the track ends
  const handleAudioComplete = useCallback(async () => {
    unlockPractice();
    if (!xpOn) {
      setShowPractice(true);
      return;
    }
    const left = missing();
    if (left.length > 0) {
      setMissed(left);
      setMissedMarks(left);
      return;
    }
    // The finish window opens with the server's answer. If that does not come,
    // the end of the part still leads somewhere.
    await Promise.race([settled(), new Promise((resolve) => window.setTimeout(resolve, 5000))]);
    if (Date.now() - finishedAt.current > 8000) setShowPractice(true);
  }, [unlockPractice, xpOn, missing, settled]);

  const giveOrder = useCallback((order: { kind: "restart" } | { kind: "only"; sentences: number[] }) => {
    setFinish(null);
    setMissed(null);
    setShowPractice(false);
    setPlayerOrder((prev) => ({ ...order, id: (prev?.id ?? 0) + 1 }));
  }, []);

  const playerXp = useMemo<PlayerXp | undefined>(
    () =>
      xpOn
        ? {
            sentences: { best, missed: missedMarks, last: lastSentence },
            onSentence: sentenceDone,
            endsListen: completesListen,
            order: playerOrder,
            sos: {
              heard: listening?.sosHeard ?? [],
              paid: listening?.sosPaid ?? false,
              milk: scaled(economy, economy.sos.milk, difficulty),
              last: lastSos,
              onHeard: sosClipHeard,
            },
          }
        : undefined,
    [xpOn, best, missedMarks, lastSentence, sentenceDone, completesListen, playerOrder, listening, economy, difficulty, lastSos, sosClipHeard],
  );

  /** What a quiz of this part still pays; milk only for no mistakes. */
  const quizPays = useCallback(
    (quiz: QuizKind) => ({
      xp: listening && !listening.quizXpPaid[quiz] ? scaled(economy, economy.quizXp[quiz], difficulty) : 0,
      milk: listening && !listening.quizMilkPaid[quiz] ? scaled(economy, economy.quizMilk[quiz], difficulty) : 0,
    }),
    [listening, economy, difficulty],
  );

  const handleQuizComplete = useCallback(
    async (results: QuizResults) => {
      // Guest completed a trial track — save locally so it isn't lost if
      // they sign up later (AuthContext migrates this into their account).
      if (!user) {
        setQuizResults(results);
        const saved = saveGuestQuizResult(
          difficulty,
          resolvedStorySlug,
          level,
          results.correctAnswers,
          results.totalQuestions,
          audioTracks.length,
        );
        setLocalProgressTick((n) => n + 1);
        applyReward(
          guestQuiz(economy, { difficulty, storyId: String(resolvedStorySlug), partNumber: level }, "audio", {
            passed: results.correctAnswers >= Math.ceil(results.totalQuestions * 0.7),
            perfect: results.correctAnswers === results.totalQuestions,
          }),
          { kind: "quiz" },
        );
        // The free parts are all passed and the story goes on behind the wall.
        if (
          guestFreeParts !== null &&
          guestFreeParts > 0 &&
          audioTracks.length > guestFreeParts &&
          saved.results[level]?.completed &&
          Array.from({ length: guestFreeParts }, (_, i) => i + 1).every((p) => saved.results[p]?.completed)
        ) {
          writeFlag(SAVE_PROMPT_KEY);
          setShowFinishedWall(true);
          return;
        }
        if (saved.results[level]?.completed && !readFlag(SAVE_PROMPT_KEY)) {
          writeFlag(SAVE_PROMPT_KEY);
          setShowSavePrompt(true);
        }
        return;
      }

      if (isSubmitting) return; // ← just isSubmitting, !user is already handled above

      setIsSubmitting(true);
      setQuizResults(results);
      setSaveError(false);

      try {
        const response = await api.post("/api/progress/complete", {
          difficulty,
          storyId: resolvedStorySlug,
          partNumber: level,
          answers: results.answers,
        });

        const goalParams = {
          difficulty,
          storyId: String(resolvedStorySlug),
          part: Number(level),
          correct: results.correctAnswers,
          total: results.totalQuestions,
        };
        reachGoal("quiz_submitted", goalParams);
        if (response.data.completed) reachGoal("part_completed", goalParams);

        applyReward(response.data.reward, { kind: "quiz" });

        await refreshStoryProgress(difficulty, resolvedStorySlug);
      } catch (error) {
        console.error("Failed to save progress:", error);
        setSaveError(true);
      } finally {
        setIsSubmitting(false);
      }
    },
    [
      user,
      difficulty,
      level,
      resolvedStorySlug,
      isSubmitting,
      refreshStoryProgress,
      audioTracks,
      applyReward,
      economy,
      guestFreeParts,
    ],
  );

  const [showVocabQuiz, setShowVocabQuiz] = useState(false);
  const [showDictation, setShowDictation] = useState(false);
  const [showGapFill, setShowGapFill] = useState(false);
  const { playVocabWord } = useVocabAudio(String(audioTrack.id));

  const resolvedTrack = useMemo(
    () => findResolvedTrack(resolvedStory, selectedTrackId),
    [resolvedStory, selectedTrackId],
  );

  // The SAME list the chips get. These used to be computed separately: this
  // one was DB-aware and fed the Vocab Quiz, while WaveformPlayer looked up
  // its chips from the static table — two word lists for one track, on screen
  // at the same time.
  const allVocabWords = useMemo(
    () => [
      ...(resolvedTrack?.vocabulary ?? []).map((w) => ({ ...w, type: "vocab" as const })),
      ...(resolvedTrack?.phrasalVerbs ?? []).map((w) => ({ ...w, type: "phrasal" as const })),
    ],
    [resolvedTrack],
  );

  // The word game's board: the same words, one tile per key.
  const boardWords = useMemo<WindowWord[]>(() => {
    const seen = new Set<string>();
    return allVocabWords.flatMap((w) => {
      const key = wordKey(w);
      if (seen.has(key)) return [];
      seen.add(key);
      return [{ key, word: w.word, audioKey: w.audioKey, audioUrl: w.audioUrl, phrasal: w.type === "phrasal" }];
    });
  }, [allVocabWords]);

  // Every entry already carries a resolved URL, so there is nothing to look
  // up and no folder-path fallback left to disagree with.
  const playVocabWordUnified = useCallback(
    (_audioKey: string, audioUrl: string) => playVocabWord(audioUrl),
    [playVocabWord],
  );

  // The comic game needs all three: the page to tap, the audio to play lines
  // from, and the game itself. A part missing any of them shows no button.
  const panelQuiz =
    audioTrack.panelQuiz && audioTrack.comicUrl && audioTrack.audio ? audioTrack.panelQuiz : null;

  // ── The practice window ───────────────────────────────────────────────
  // The context preloads progress only for the built-in story slugs; any
  // other story (the news shelf, a Builder story) is fetched here once, so
  // its quiz tick is right too.
  const progressKey = `${difficulty}:${resolvedStorySlug}`;
  useEffect(() => {
    if (!user || isInitialLoad || storyProgress[progressKey]) return;
    refreshStoryProgress(difficulty, resolvedStorySlug);
  }, [user, isInitialLoad, storyProgress, progressKey, difficulty, resolvedStorySlug, refreshStoryProgress]);

  const quizCount = dbStory?.parts.find((p) => p.partNumber === level)?.quiz?.length ?? 0;
  const comicQuestions = useMemo(() => (panelQuiz ? questionsFromClips(panelQuiz.clips).length : 0), [panelQuiz]);
  const completedParts = user ? getStoryData(difficulty, resolvedStorySlug).completedParts : null;

  // What the quiz pays, read as it opens and not live: passing it marks it as
  // paid, which would hide the reward on the very pass that earned it.
  const [quizRewards, setQuizRewards] = useState<{ xp: number; milk: number } | null>(null);
  const partAlreadyPassed = Boolean(completedParts?.includes(level));

  // «Пропуски» is open only once the part is passed, and only to an account.
  // partAlreadyPassed flips on a pass in this session, which fetches again.
  const [gapFillItems, setGapFillItems] = useState<GapFillItem[]>([]);
  useEffect(() => {
    const token = localStorage.getItem("token");
    if (!user || !token || !partAlreadyPassed) {
      setGapFillItems([]);
      return;
    }
    let cancelled = false;
    (async () => {
      const items = await fetchGapFill(token, difficulty, String(resolvedStorySlug), level);
      if (!cancelled) setGapFillItems(items);
    })();
    return () => {
      cancelled = true;
    };
  }, [user, partAlreadyPassed, difficulty, resolvedStorySlug, level]);

  // ── «Повтори за мной» ─────────────────────────────────────────────────
  // After each sentence the player waits for the student to say it back —
  // listening through the microphone, or for a fixed time without one — and
  // only then plays the next. Any part with sentence markers, any level.
  // What they said is kept for «Послушай себя» in the practice window, and pays
  // the most XP of all.
  const isPlaying = useAppSelector((state) => state.player.isPlaying);
  const playerVisible = !showQuiz && !showVocabQuiz && !showDictation && !showGapFill && !(showPanelQuiz && panelQuiz) && !showReplay;
  const canRepeat = (audioTrack.timeMarkers?.length ?? 0) > 0;
  const repeat = useRepeatMode({
    isPlaying,
    resetKey: `${difficulty}-${storySlug}-${level}-${playerVisible}`,
    partKey: `${difficulty}-${storySlug}-${level}`,
  });
  const { buildTrack, preloadOriginal, waitForRepeat, takeJustSaved, enable: enableRepeat } = repeat;
  // The sentence is reported once the student has answered, because only then
  // is it known whether they said it.
  const repeatGate = useCallback(
    async (seconds: number, sentence: { index: number; start: number; end: number; repeats: number }) => {
      const go = await waitForRepeat(seconds, sentence);
      sentenceDone({
        index: sentence.index,
        repeats: sentence.repeats,
        recorded: takeJustSaved(sentence.index),
        duration: store.getState().player.durationSeconds,
      });
      return go;
    },
    [waitForRepeat, takeJustSaved, sentenceDone, store],
  );

  // ── Recording the part ────────────────────────────────────────────────
  const sentenceTotal = listening?.sentenceCount ?? 0;
  const recordedCount = listening?.recorded.length ?? 0;
  const allRecorded = sentenceTotal > 0 && recordedCount >= sentenceTotal && repeat.takeCount > 0;
  const recordingMilk = listening && !listening.recordingPaid ? scaled(economy, economy.recording.milk, difficulty) : 0;
  const startRecording = useCallback(async () => {
    setFinish(null);
    setShowPractice(false);
    // The microphone first: a sentence played while the browser is still asking
    // would go unrecorded.
    if (!repeat.enabled) await enableRepeat();
    const done = new Set(listening?.recorded ?? []);
    const left = markerStarts.map((_, i) => i).filter((i) => !done.has(i));
    giveOrder(left.length > 0 && left.length < markerStarts.length ? { kind: "only", sentences: left } : { kind: "restart" });
  }, [repeat.enabled, enableRepeat, listening, markerStarts, giveOrder]);
  const recordPromo = (tone: "paper" | "ink") =>
    xpOn && canRepeat && listening && !allRecorded ? (
      <RecordPromo
        tone={tone}
        times={economy.recording.xpMultiplier}
        milk={recordingMilk}
        recorded={recordedCount}
        total={sentenceTotal}
        onRecord={startRecording}
      />
    ) : null;
  const buildReplay = useCallback(
    (kind: "me" | "dialogue") => buildTrack(kind, audioTrack.audio),
    [buildTrack, audioTrack.audio],
  );
  // «Поделиться»: the version on screen goes up, a link comes back.
  const { buildShareWav } = repeat;
  const shareReplay = useCallback(
    async (kind: "me" | "dialogue") => {
      const wav = await buildShareWav(kind, audioTrack.audio);
      if (!wav) throw new Error("Nothing recorded");
      const made = await uploadVoiceShare(wav, {
        storyTitle: storyTitle ?? "",
        partTitle: audioTrack.title,
        part: level,
        difficulty,
        kind,
      });
      return { url: voiceSharePageUrl(made.id), expiresAt: made.expiresAt };
    },
    [buildShareWav, audioTrack.audio, audioTrack.title, storyTitle, level, difficulty],
  );
  const hasTakes = repeat.takeCount > 0;
  useEffect(() => {
    if (hasTakes) preloadOriginal(audioTrack.audio);
  }, [hasTakes, preloadOriginal, audioTrack.audio]);

  // Only what this part has, the quiz first: a part with no quiz written, or
  // fewer than the word game's 4 words, or no comic game, offers no tile for
  // it. `done` is what puts the tick on a tile. «Послушай себя» appears once
  // the student has said something in «Повтори за мной» and is never "done".
  const practiceOptions = useMemo<PracticeOption[]>(() => {
    const quizDone = (
      completedParts ?? getGuestStoryProgress(difficulty, resolvedStorySlug).completedParts
    ).includes(level);
    const options: PracticeOption[] = [];
    if (quizCount > 0) options.push({ kind: "quiz", count: quizCount, done: quizDone, pays: quizPays("audio") });
    if (allVocabWords.length >= 4) {
      options.push({
        kind: "words",
        count: allVocabWords.length,
        done: allVocabWords.every((w) => learnedWords.has((w.audioKey ?? w.word).toLowerCase())),
        pays: quizPays("vocab"),
      });
    }
    // «Диктант» asks the same words, but only those with a clip to hear.
    const dictationCount = boardWords.filter((w) => w.audioUrl).length;
    if (dictationCount >= 4) options.push({ kind: "dictation", count: dictationCount, done: false });
    if (gapFillItems.length > 0) options.push({ kind: "gapFill", count: gapFillItems.length, done: false });
    if (comicQuestions > 0) {
      options.push({
        kind: "comic",
        count: comicQuestions,
        done: isPanelQuizDone(difficulty, resolvedStorySlug, level),
        pays: quizPays("comic"),
      });
    }
    if (repeat.takeCount > 0) options.push({ kind: "voice", count: repeat.takeCount, done: false, pays: { xp: 0, milk: allRecorded ? recordingMilk : 0 } });
    return options;
    // localProgressTick is not read inside: it is the signal to read this
    // browser's storage again after the guest quiz or the comic game wrote to it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quizCount, completedParts, allVocabWords, boardWords, learnedWords, gapFillItems, comicQuestions, difficulty, resolvedStorySlug, level, localProgressTick, repeat.takeCount, quizPays, allRecorded, recordingMilk]);

  const practiceKinds = useMemo(() => practiceOptions.map((o) => o.kind), [practiceOptions]);
  const practicesDone = practiceOptions.filter((o) => o.done).length;

  // Earlier parts of this story not passed yet, offered after the quiz and in
  // the practice window as «which one next?». Guests' come from this browser.
  const skipped = useMemo(
    () =>
      skippedParts(
        completedParts ?? getGuestStoryProgress(difficulty, resolvedStorySlug).completedParts,
        level,
      ).filter((p) => p <= audioTracks.length),
    // localProgressTick: the guest's storage was written again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [completedParts, difficulty, resolvedStorySlug, level, audioTracks.length, localProgressTick],
  );
  const skippedOptions = useMemo(
    () => skipped.map((part) => ({ part, title: audioTracks.find((tr) => tr.id === String(part))?.title })),
    [skipped, audioTracks],
  );
  const openSkippedPart = useCallback(
    (part: number) => replacePage(`/levels/${difficulty}/${resolvedStorySlug}/${part}`),
    [replacePage, difficulty, resolvedStorySlug],
  );
  const quizPassed = Boolean(
    (completedParts ?? getGuestStoryProgress(difficulty, resolvedStorySlug).completedParts).includes(level),
  );

  // The exercises open inside the player. Back, and the arrow above them, close
  // the one that is open; the next one leaves the player.
  useBackLayer(showQuiz, () => setShowQuiz(false));
  useBackLayer(showVocabQuiz, () => setShowVocabQuiz(false));
  useBackLayer(showDictation, () => setShowDictation(false));
  useBackLayer(showGapFill, () => setShowGapFill(false));
  useBackLayer(showPanelQuiz, () => setShowPanelQuiz(false));
  useBackLayer(showReplay, () => setShowReplay(false));

  const openPractice = useCallback(() => setShowPractice(true), []);
  const closePractice = useCallback(() => setShowPractice(false), []);
  const [exerciseOver, setExerciseOver] = useState(false);
  const handlePickPractice = useCallback((kind: PracticeKind) => {
    setShowPractice(false);
    setFinish(null);
    setExerciseOver(false);
    if (kind === "quiz") {
      setQuizRewards(quizPays("audio"));
      setQuizResults(null);
      setShowQuiz(true);
    } else if (kind === "words") setShowVocabQuiz(true);
    else if (kind === "dictation") setShowDictation(true);
    else if (kind === "gapFill") setShowGapFill(true);
    else if (kind === "voice") setShowReplay(true);
    else setShowPanelQuiz(true);
  }, [quizPays]);

  const handlePanelQuizFinish = useCallback(
    async (score: number, total: number) => {
      setExerciseOver(true);
      const key = { difficulty, storyId: String(resolvedStorySlug), partNumber: level };
      if (xpOn && total > 0) {
        try {
          const reward = user
            ? await completeComicQuiz({ ...key, correct: score, total })
            : guestQuiz(economy, key, "comic", { passed: panelQuizPassed(score, total), perfect: score === total });
          applyReward(reward, { kind: "quiz" });
          reloadListening();
        } catch {
          // Not paid this time; the game can be played again.
        }
      }
      if (!panelQuizPassed(score, total)) return;
      markPanelQuizDone(difficulty, resolvedStorySlug, level);
      setLocalProgressTick((n) => n + 1);
    },
    [difficulty, resolvedStorySlug, level, xpOn, user, economy, applyReward, reloadListening],
  );

  const handleWordsComplete = useCallback(
    (keys: string[], score?: { correct: number; total: number }) => {
      setExerciseOver(true);
      markLearned(
        keys,
        score && xpOn ? { difficulty, storyId: String(resolvedStorySlug), partNumber: level, ...score } : undefined,
      );
    },
    [markLearned, xpOn, difficulty, resolvedStorySlug, level],
  );
  // What the quizzes have paid is read again whenever one of them closes.
  const quizOpen = showQuiz || showVocabQuiz;
  useEffect(() => {
    if (!quizOpen) reloadListening();
  }, [quizOpen, reloadListening]);

  const handleReplayHeard = useCallback(async () => {
    setExerciseOver(true);
    await recordingHeard();
  }, [recordingHeard]);

  // A new level is not announced over a sentence: only once the learner has
  // stopped, or an exercise has shown its result.
  const [quiet, setQuiet] = useState(true);
  useEffect(() => {
    if (isPlaying) {
      setQuiet(false);
      return;
    }
    // Longer than the pause between a sentence's repeats.
    const id = window.setTimeout(() => setQuiet(true), 1800);
    return () => window.clearTimeout(id);
  }, [isPlaying]);
  const waitingForVoice = !["off", "idle"].includes(repeat.phase);
  const inExercise = !playerVisible && !exerciseOver && !quizResults;
  const busy = !quiet || waitingForVoice || inExercise || finish !== null || missed !== null || showPractice;
  useEffect(() => {
    holdCelebrations("player", busy);
  }, [holdCelebrations, busy]);
  useEffect(() => () => holdCelebrations("player", false), [holdCelebrations]);

  // The penguin's tour of the player: by itself the first time the player is
  // on screen (not over a quiz or the practice), then from its button. It is
  // the player's only tour; the old GuidedTour went, so a new learner is not
  // shown round twice.
  const guide = useGuide("player", playerVisible);
  // the buttons pinned at the right of the phone header: feedback always,
  // repeat and the penguin's guide button when they show
  const headerButtons =
    1 + (canRepeat && playerVisible ? 1 : 0) + (playerVisible && (!guide.seen || guide.open) ? 1 : 0);

  return dbStoryLoading ? (
    <div className={`flex justify-center items-center h-dvh bg-gradient-to-b md:bg-gradient-to-br ${theme.background}`}>
      <div className="animate-spin rounded-full h-16 w-16 border-b-2 border-white/70" />
    </div>
  ) : dbLoadError ? (
    <div
      className={`flex h-dvh flex-col items-center justify-center gap-4 bg-gradient-to-br ${theme.background} px-6 text-center`}
    >
      <p role="alert" className="text-sm text-white">{t("player.loadError")}</p>
      <div className="flex gap-3">
        <button
          onClick={() => setLoadAttempt((n) => n + 1)}
          className="cursor-pointer rounded-[3px] bg-gray-900 px-5 py-2 text-sm font-semibold text-white transition-opacity hover:opacity-90"
        >
          {t("player.retry")}
        </button>
        <button
          onClick={leavePage}
          className="cursor-pointer text-sm text-white/90 transition-colors hover:text-white"
        >
          {t("player.back")}
        </button>
      </div>
    </div>
  ) : (
    <div
      className={`h-dvh overflow-hidden bg-gradient-to-b [--tw-gradient-from-position:0.875rem] md:bg-gradient-to-br md:[--tw-gradient-from-position:0%] ${theme.background} pt-1`}
      style={{ "--tw-gradient-from": theme.top } as React.CSSProperties}
    >
      {/* Phones: iOS 26 blurs the top of a page into the status bar, title and all,
          unless something fixed lies along the top edge in a colour of its own: then
          it carries that colour up instead. WebKit wants it more than 10px tall and
          the width of the screen (LocalFrameView::fixedContainerEdges). It is the
          colour already there, so it cannot be seen. */}
      <div aria-hidden="true" className="fixed inset-x-0 top-0 z-10 h-3.5 md:hidden" style={{ backgroundColor: topColor }} />
      {previewEnded && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 dialog-backdrop-in"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-sm rounded-[3px] bg-white p-7 text-center shadow-xl dialog-panel-in">
            <h2 className="mb-2 text-xl font-bold text-gray-900">{t("playerPreview.endedTitle")}</h2>
            <p className="mb-6 text-sm leading-relaxed text-gray-500">{t("playerPreview.endedBody")}</p>
            <button
              onClick={() =>
                // Nothing is for sale: the way on is an account, not a purchase.
                paywallEnabled
                  ? replacePage(backPath, { openPaywall: true })
                  : user
                    ? leavePage()
                    : navigate('/login', { state: { returnTo: backPath } })
              }
              className="mb-3 w-full cursor-pointer rounded-[3px] bg-gray-900 py-3 font-semibold text-white transition-opacity hover:opacity-90"
            >
              {paywallEnabled ? t("playerPreview.buy") : t("paywall.signUpToContinue")}
            </button>
            <button
              onClick={leavePage}
              className="cursor-pointer text-sm text-gray-400 transition-colors hover:text-gray-600"
            >
              {t("playerPreview.back")}
            </button>
          </div>
        </div>
      )}
      <div className="flex justify-center items-center h-full">
        {/* No backdrop-blur on this panel: behind it is only the static theme
            gradient, which a blur leaves looking the same, but on a phone the
            panel is the whole screen and the waveform redraws inside it every
            frame of playback — so the compositor re-blurred the full screen
            60 times a second for no visible difference.
            From md up the panel has a height (it used to be h-auto inside an
            h-dvh overflow-hidden page, so a part with many words simply lost
            its last rows off the bottom edge); what is inside scrolls. The
            player is capped at 760 px so it stays a compact instrument; the
            comic game is not, because its page is portrait and every pixel of
            height is a bigger panel to tap. */}
        <div
          className={`relative w-full h-full max-w-[1100px] md:w-[calc(100%-3rem)] ${
            showPanelQuiz && panelQuiz
              ? "md:h-[calc(100dvh-2rem)]"
              : "md:h-[calc(100dvh-4rem)] lg:h-[min(760px,calc(100dvh-4rem))]"
          } mx-auto md:gap-4 md:px-8 md:pt-5 md:pb-7 bg-white/15 rounded-[3px] md:rounded-card text-center animate-fade-in flex flex-col overflow-hidden`}
        >
          {/* ── TOP ZONE: back button, title, feedback — fixed height, never shrinks.
              Phone: title centred between two pinned buttons. Desktop: one
              left-aligned row, with the story and part above the title. ── */}
          <div className="shrink-0 relative flex items-center justify-center min-h-[52px] px-2 md:justify-start md:gap-2 md:px-0">
            <button
              onClick={goBack}
              aria-label={t("player.back")}
              className="absolute left-0 flex h-11 w-11 items-center justify-center text-white cursor-pointer transition-colors text-sm md:static md:-ml-2.5 md:h-10 md:w-10 md:shrink-0 md:justify-center md:rounded-full md:hover:bg-white/15"
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                className="h-4 w-4"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={2}
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M15 19l-7-7 7-7"
                />
              </svg>
            </button>

            <div className="min-w-0 md:flex-1 md:text-left">
              <p className="hidden md:block truncate font-mono text-[12px] uppercase tracking-[0.08em] text-white/90">
                {storyTitle ? `${storyTitle} · ` : ""}
                {t("player.partOf", { n: level, total: audioTracks.length })}
              </p>
              <h1
                // Phone: the title keeps clear of the pinned buttons, and no
                // more: the back arrow on the left, and on the right one 40px
                // button for each that is shown (repeat, the penguin, feedback).
                className="text-lg text-white font-bold [text-shadow:0_1px_3px_rgba(0,0,0,0.22)] pl-9 pr-[var(--title-pr)] md:pl-0 md:pr-0 md:text-[22px] md:font-extrabold md:leading-tight md:tracking-tight"
                style={{ "--title-pr": `${headerButtons * 40 + 4}px` } as React.CSSProperties}
              >
                {/* on a phone a name too long for the header runs right to left */}
                <RunningTitle text={audioTrack.title} />
              </h1>
            </div>

            <div className="absolute right-1 flex items-center md:static md:ml-auto md:-mr-2 md:shrink-0">
              {canRepeat && playerVisible && (
                <button
                  type="button"
                  onClick={repeat.toggle}
                  aria-pressed={repeat.enabled}
                  aria-label={repeat.enabled ? t("repeatMode.buttonOn") : t("repeatMode.button")}
                  title={repeat.enabled ? t("repeatMode.buttonOn") : t("repeatMode.button")}
                  className={`relative grid h-10 w-10 cursor-pointer place-items-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal ${
                    repeat.enabled
                      ? "bg-ink text-white shadow-lg repeat-head-on"
                      : "text-white hover:bg-white/15"
                  }`}
                >
                  {repeat.enabled && repeat.mic === "off" ? (
                    <IoMicOffOutline className="h-[22px] w-[22px]" />
                  ) : (
                    <IoMicOutline className="h-[22px] w-[22px]" />
                  )}
                  {/* Red is "live": the microphone is open. */}
                  {repeat.enabled && repeat.mic === "on" && (
                    <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-signal ring-2 ring-ink" aria-hidden="true" />
                  )}
                </button>
              )}
              {playerVisible && (!guide.seen || guide.open) && (
                // Smaller than on the other pages: the header is a toolbar here.
                <span className="grid h-10 w-10 place-items-center">
                  <span className="scale-[0.8]">
                    <GuideButton onClick={guide.show} label={t("guide.player.again")} />
                  </span>
                </span>
              )}
              <button
                onClick={handleOpenFeedback}
                aria-label={t("controls.feedback")}
                className="p-2 rounded-full text-white hover:bg-white/15 active:scale-95 transition-all cursor-pointer"
              >
                <IoChatbubbleEllipsesOutline className="w-6 h-6" />
              </button>
            </div>
          </div>

          {playerVisible && (
            <RepeatModeBar
              phase={repeat.phase}
              mic={repeat.mic}
              count={repeat.count}
              levelRef={repeat.levelRef}
              onSkip={repeat.skip}
            />
          )}

          {fromLanding && playerVisible && (
            <p className="shrink-0 px-4 text-center text-xs text-white/70 md:text-left md:px-0">
              {t("player.tooEasy")}{" "}
              <Link
                to={TRY_IT_PATH}
                state={TRY_IT_STATE}
                className="font-semibold text-white underline underline-offset-2 hover:text-white/70"
              >
                {t("player.changeLevel")}
              </Link>
            </p>
          )}

          {/* ── MIDDLE + BOTTOM: everything else lives inside WaveformPlayer now ── */}
          {showQuiz ? (
            // The quiz fills what is left of the panel, in the Practice
            // window's ink, and scrolls inside itself.
            <div className="flex-1 min-h-0 flex flex-col px-3 pb-3 md:px-0 md:pb-0">
              {saveError && (
                <p role="alert" className="px-4 pb-2 text-center text-xs text-red-700">
                  {t("player.saveProgressError")}
                </p>
              )}
              {showSavePrompt && !user && (
                <div
                  role="status"
                  className="mb-2 flex shrink-0 items-start gap-3 rounded-[3px] bg-white px-3 py-2.5 text-left shadow-sm ring-1 ring-black/5 animate-fade-in"
                >
                  <IoCloudDoneOutline className="mt-0.5 h-5 w-5 shrink-0 text-black/70" aria-hidden="true" />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold text-gray-900">{t("savePrompt.title")}</p>
                    <p className="mt-0.5 text-xs leading-relaxed text-gray-600">{t("savePrompt.body")}</p>
                    <Link
                      to="/signup"
                      state={{ returnTo: routerLocation.pathname + routerLocation.search }}
                      className="mt-2 inline-flex rounded-[3px] bg-gray-900 px-3 py-1.5 text-xs font-semibold text-white transition-opacity hover:opacity-90"
                    >
                      {t("savePrompt.signUp")}
                    </Link>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowSavePrompt(false)}
                    aria-label={t("savePrompt.dismiss")}
                    className="-mr-1 -mt-1 cursor-pointer rounded-full p-1 text-black/50 transition-colors hover:bg-black/5 hover:text-black"
                  >
                    <IoCloseOutline className="h-5 w-5" />
                  </button>
                </div>
              )}
              {quizLoading || !quizQuestions ? (
                <p className="m-auto text-center text-white text-sm py-10">
                  {quizLoadError ? t("player.quiz-load-error") : t("player.quiz-loading")}
                </p>
              ) : (
                <>
                <Quiz
                  questions={quizQuestions}
                  difficulty={difficulty}
                  storyId={resolvedStorySlug}
                  partNumber={level}
                  // A guest at the last free part has no next part to open
                  // yet (it opens with an account): the result says the quiz
                  // is passed, and the sign-up sheet takes it from there.
                  nextPart={
                    level < audioTracks.length && !(guestFreeParts !== null && level >= guestFreeParts)
                      ? level + 1
                      : null
                  }
                  onQuizComplete={handleQuizComplete}
                  onClose={() => setShowQuiz(false)}
                  onNextPart={() =>
                    replacePage(`/levels/${difficulty}/${resolvedStorySlug}/${level + 1}`)
                  }
                  isSubmitting={isSubmitting}
                  rewards={quizRewards}
                  storyAudio={
                    audioTrack.audio
                      ? { src: audioTrack.audio, markers: (audioTrack.timeMarkers ?? []).map((m) => m.time) }
                      : null
                  }
                />
                {/* The quiz is off to the next part; the parts left behind
                    before it stay one tap away. */}
                {quizResults && quizPassed && skippedOptions.length > 0 && level < audioTracks.length && (
                  <div className="mt-2 shrink-0 rounded-[3px] bg-white px-3 py-2.5 text-left shadow-sm ring-1 ring-black/5">
                    <p className="text-xs font-semibold text-gray-700">
                      {t("skippedParts.prompt", {
                        count: skippedOptions.length,
                        parts: formatPartList(skipped, i18n.language),
                      })}
                    </p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {skippedOptions.map(({ part, title }) => (
                        <button
                          key={part}
                          type="button"
                          onClick={() => openSkippedPart(part)}
                          className="inline-flex max-w-full cursor-pointer items-center rounded-[3px] border border-gray-300 bg-transparent px-3 py-1.5 text-xs font-semibold text-gray-900 transition-colors hover:border-gray-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal"
                        >
                          <span className="truncate">
                            {t("skippedParts.part", { part })}
                            {title ? ` · ${title}` : ""}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                </>
              )}
            </div>
          ) : showVocabQuiz ? (
            <div className="flex-1 min-h-0 flex flex-col px-3 pb-3 md:px-0 md:pb-0">
              <WordBoard
                words={boardWords}
                onPlay={playVocabWordUnified}
                onClose={() => setShowVocabQuiz(false)}
                onComplete={handleWordsComplete}
                perfectMilk={quizPays("vocab").milk}
                learnedWords={learnedWords}
                eyebrow={t("words.eyebrow", { n: level })}
              />
            </div>
          ) : showDictation ? (
            <div className="flex-1 min-h-0 flex flex-col px-3 pb-3 md:px-0 md:pb-0">
              <DictationBoard
                words={boardWords}
                onPlay={playVocabWordUnified}
                onClose={() => setShowDictation(false)}
                eyebrow={t("words.eyebrow", { n: level })}
              />
            </div>
          ) : showGapFill && gapFillItems.length > 0 ? (
            <div className="flex-1 min-h-0 flex flex-col px-3 pb-3 md:px-0 md:pb-0">
              <GapFillBoard
                items={gapFillItems}
                audioSrc={audioTrack.audio}
                onClose={() => setShowGapFill(false)}
                eyebrow={t("words.eyebrow", { n: level })}
              />
            </div>
          ) : showReplay && repeat.takeCount > 0 ? (
            <div className="flex-1 min-h-0 flex flex-col px-3 pb-3 md:px-0 md:pb-0">
              <RepeatReplay
                part={level}
                count={repeat.takeCount}
                build={buildReplay}
                share={shareReplay}
                onClose={() => setShowReplay(false)}
                onHeard={handleReplayHeard}
                initialKind={allRecorded ? "dialogue" : "me"}
                promise={
                  allRecorded && recordingMilk > 0
                    ? t("xp.record.promise", { milk: t("xp.milk", { count: recordingMilk }) })
                    : undefined
                }
              />
            </div>
          ) : showPanelQuiz && panelQuiz ? (
            <div className="flex-1 min-h-0">
              <PanelQuiz
                comicUrl={audioTrack.comicUrl ?? ""}
                audioUrl={audioTrack.audio}
                quiz={panelQuiz}
                onClose={() => setShowPanelQuiz(false)}
                onFinish={handlePanelQuizFinish}
              />
            </div>
          ) : (
            <div className="flex-1 min-h-0 flex flex-col relative">
              <WaveformPlayer
                key={`${difficulty}-${storySlug}-${level}`}
                audioUrl={audioTrack.audio}
                slowCopies={audioTrack.slowCopies}
                trackId={audioTrack.id}
                vocabulary={resolvedTrack?.vocabulary ?? []}
                phrasalVerbs={resolvedTrack?.phrasalVerbs ?? []}
                textShape={audioTrack.textShape ?? null}
                difficulty={difficulty}
                level={String(level)}
                subtitles={audioTrack.subtitles}
                timeMarkers={audioTrack.timeMarkers}
                onWavesurferMount={handleWavesurferMount}
                onAudioComplete={handleAudioComplete}
                helpAudioUrls={audioTrack.helpAudio}
                storySlug={storySlug}
                storyId={resolvedStorySlug}
                comicUrl={audioTrack.comicUrl}
                trackTitle={audioTrack.title}
                hasListenedFully={hasListenedFully}
                practices={practiceKinds}
                practicesDone={practicesDone}
                onOpenPractice={openPractice}
                learnedWords={learnedWords}
                repeatGate={repeat.enabled ? repeatGate : null}
                xp={playerXp}
                onRepeatModeExit={repeat.toggle}
              />
            </div>
          )}
        </div>
      </div>
      {guide.open && playerVisible && <PlayerGuide onClose={guide.close} />}
      {showFeedback && <FeedbackModal onClose={handleCloseFeedback} />}
      {showFinishedWall && !user && (
        <SignupWallSheet variant="finished" returnTo={backPath} onClose={() => setShowFinishedWall(false)} />
      )}
      {showPractice && practiceOptions.length > 0 && (
        <PracticeModal
          part={level}
          nextPart={level < audioTracks.length ? level + 1 : null}
          skipped={skippedOptions}
          onPickPart={openSkippedPart}
          options={practiceOptions}
          onPick={handlePickPractice}
          onClose={closePractice}
          locked={!hasListenedFully}
          footer={recordPromo("ink")}
        />
      )}
      {missed && !finish && (
        <MissedWindow
          part={level}
          missed={missed}
          milk={
            listening?.fullListens === 0
              ? scaled(economy, economy.listenMilk.first, difficulty)
              : listening?.fullListens === 1
                ? scaled(economy, economy.listenMilk.second, difficulty)
                : 0
          }
          onPlayMissed={() => giveOrder({ kind: "only", sentences: missed })}
          onClose={() => setMissed(null)}
        />
      )}
      {finish && (
        <FinishWindow
          part={level}
          finished={finish}
          guest={!user}
          quiz={quizCount > 0 && !quizPassed ? quizPays("audio") : null}
          againMilk={finish.listen === 1 ? scaled(economy, economy.listenMilk.second, difficulty) : 0}
          hasPractice={practiceOptions.length > 0}
          replayMilk={allRecorded ? recordingMilk : null}
          recordPromo={recordPromo("paper")}
          onQuiz={() => handlePickPractice("quiz")}
          onAgain={() => giveOrder({ kind: "restart" })}
          onReplay={() => handlePickPractice("voice")}
          onPractice={() => {
            setFinish(null);
            setShowPractice(true);
          }}
          onClose={() => setFinish(null)}
        />
      )}
      {playerVisible && !guide.open && <PenguinVisits place="player" heard={lastSentence?.id ?? 0} calm={!finish && !missed && !showPractice} canRecord={canRepeat && recordedCount === 0} />}
    </div>
  );
});

Player.displayName = "Player";
export default Player;