import React, { useRef, useCallback, useEffect, useId, useMemo, useState } from "react";
import { WaveformPlayerProps } from "../../types";
import { useAppSelector } from "../../hooks/hooks";
import { useListeningTimer } from "../../hooks/useListeningTimer";

import { useWavesurferInit } from "./hooks/useWavesurferInit";
import { useSlowCopies } from "./hooks/useSlowCopies";
import { useSegmentEngine } from "./hooks/useSegmentEngine";
import { usePlayerControls } from "./hooks/usePlayerControls";
import { useVocabAudio } from "./hooks/useVocabAudio";
import { usePlaybackSettings } from "./hooks/usePlaybackSettings";
import { useEnhancedMode } from "./hooks/useEnhancedMode";
import { useMarkerNavigation } from "./hooks/useMarkerNavigation";
import { useTrackReset } from "./hooks/useTrackReset";
import { usePausableModal } from "./hooks/usePausableModal";
import { useVolumeControl } from "./hooks/useVolumeControl";

import HelpModal from "./HelpModal/HelpModal";
import FeedbackModal from "../Feedback/FeedbackModal";
import { WaveformDisplay } from "./WaveformDisplay";
import { PlayerControls } from "./Controls/PlayerControls";
import { VolumeControl } from "./Controls/VolumeControl";
import { WordRail } from "./Vocabulary/WordRail";
import { WordsButton } from "./Vocabulary/WordsButton";
import { WordWindow } from "./Vocabulary/WordWindow";
import Sheet from "../Sheet/Sheet";
import { wordKey, type WindowWord } from "../../modules/vocab/textShape";
import { useWordLook, wordPageClass } from "../../modules/vocab/wordLook";
import ComicsDisplay from "./Comics/ComicsDisplay";
import { useTranslation } from "react-i18next";
import {
  IoChevronForward,
  IoCreateOutline,
  IoEllipsisHorizontalOutline,
  IoGridOutline,
  IoListOutline,
  IoLockClosedOutline,
  IoMicOutline,
  IoVolumeHighOutline,
} from "react-icons/io5";
import type { PracticeKind } from "./Practice/PracticeModal";
import { useExperienceActions } from "../../context/ExperienceContext";
import XpBar from "../Experience/XpBar";
import { usePlayerPreview } from "../../context/PlayerPreviewContext";
import { reachGoalOnce } from "../../lib/metrika";

const WaveformPlayer: React.FC<WaveformPlayerProps> = React.memo(
  ({
    audioUrl,
    slowCopies,
    trackId,
    subtitles,
    timeMarkers,
    onAudioComplete,
    onWavesurferMount,
    difficulty,
    level,
    comicUrl,
    trackTitle,
    vocabulary,
    phrasalVerbs,
    textShape,
    storySlug,
    storyId,
    helpAudioUrls,
    hasListenedFully,
    practices = [],
    onOpenPractice,
    practicesDone = 0,
    learnedWords,
    repeatGate = null,
    onRepeatModeExit,
    xp,
  }) => {
    const waveformRef = useRef<HTMLDivElement>(null);
    const userPlaybackRateRef = useRef<number>(1.0);
    const { t } = useTranslation();
    const { hearWord } = useExperienceActions();
    const isPreview = usePlayerPreview() !== null;

    const {
      currentMarkerIndex,
      isPlaying,
      volume,
      isMuted,
      playbackRate,
      subtitlesVisible,
      currentTime,
      durationSeconds,
      duration,
      activeSubtitle,
    } = useAppSelector((state) => state.player);

    const { repeatCount, setRepeatCount, isControlledMode, setIsControlledMode } =
      usePlaybackSettings();
    const playbackRateRef = useRef(playbackRate);

    const {
      isEnhancedMode,
      isEnhancedSessionActive,
      setIsEnhancedSessionActive,
      handleToggleEnhancedMode,
    } = useEnhancedMode();

    // «Повтори за мной» waits between sentences, so it needs the sentence
    // engine: turning it on switches Free Play back to Enhanced, and picking
    // Free Play turns it off (otherwise the effect snaps the switch back).
    useEffect(() => {
      if (repeatGate && !isEnhancedMode) handleToggleEnhancedMode();
    }, [repeatGate, isEnhancedMode, handleToggleEnhancedMode]);

    // Metrika: one key per part, so repeated toggling counts once a session.
    const goalKey = `${difficulty}/${storyId ?? storySlug}/${level}`;
    const goalParams = { difficulty, storyId: String(storyId ?? storySlug), part: Number(level) };

    const toggleMode = () => {
      if (isEnhancedMode && repeatGate) onRepeatModeExit?.();
      // isEnhancedMode is the state before this toggle: false means it is being switched on.
      if (!isEnhancedMode && !isPreview) reachGoalOnce("enhanced_mode_on", goalKey, { ...goalParams, repeatCount });
      handleToggleEnhancedMode();
    };

    // ── Wrap onAudioComplete so completion resets the session ─────────────────
    // «Подряд» may have its last sentence still to report (endFreeRun).
    const endFreeRunRef = useRef<() => void>(() => {});
    const handleAudioComplete = useCallback(() => {
      setIsEnhancedSessionActive(false);
      endFreeRunRef.current();
      onlyRef.current = null;
      onAudioComplete?.();
    }, [onAudioComplete, setIsEnhancedSessionActive]);


    // ── Experience ──────────────────────────────────────────────────────────
    // A sentence reports itself once its repeats are done. With «Повтори за
    // мной» on, the page reports it instead, after the student has answered
    // (or not): only then is it known whether they said it too.
    const xpRef = useRef(xp);
    xpRef.current = xp;
    const durationRef = useRef(durationSeconds);
    durationRef.current = durationSeconds;
    /** Set while only the sentences missed in this listen are being played. */
    const onlyRef = useRef<number[] | null>(null);
    const handleSegmentRepeatComplete = useCallback(
      (repeats: number, index: number) => {
        if (repeatGate) return;
        xpRef.current?.onSentence({ index, repeats, duration: durationRef.current });
      },
      [repeatGate],
    );
    const handleFreeSentence = useCallback((index: number) => {
      xpRef.current?.onSentence({ index, repeats: 1, duration: durationRef.current });
    }, []);
    const nextSentence = useCallback((index: number): number | null => {
      if (onlyRef.current) return onlyRef.current.find((i) => i > index) ?? null;
      // The last sentence this listen was missing, wherever it is in the part.
      return xpRef.current?.endsListen(index) ? null : index + 1;
    }, []);

    // Reset marker/time/subtitle state (and the enhanced-mode session) on track change
    useTrackReset(audioUrl, setIsEnhancedSessionActive);

    const { wavesurfer, isInitialized, isLoading } = useWavesurferInit({
      audioUrl,
      waveformRef,
      volume,
      isMuted,
      playbackRate,
      onWavesurferMount,
      onAudioComplete: handleAudioComplete,
    });

    // Plays the part's PSOLA-slowed copies at 0.65x and 0.8x, with WaveSurfer
    // muted as the clock; the browser stretches the audio when there are none.
    const audible = useSlowCopies({ wavesurfer, isInitialized, copies: slowCopies, volume, isMuted, playbackRate });

    const {
      getSegmentBounds,
      currentRepeatRef,
      isSegmentTransitioningRef,
      currentMarkerIndexRef,
      repeatCountRef,
      timeMarkersRef,
      isEnhancedModeRef,
      endFreeRun,
    } = useSegmentEngine({
      wavesurfer,
      isInitialized,
      isPlaying,
      subtitles,
      timeMarkers,
      durationSeconds,
      currentMarkerIndex,
      repeatCount,
      isControlledMode,
      playbackRateRef,
      onAudioComplete: handleAudioComplete,
      isEnhancedMode,
      userPlaybackRateRef,
      onSegmentRepeatComplete: handleSegmentRepeatComplete,
      repeatGate,
      nextSentence,
      onFreeSentence: handleFreeSentence,
      audible,
    });
    endFreeRunRef.current = endFreeRun;

    const {
      handlePlayPause,
      handleMuteToggle,
      changePlaybackRate,
      handleSetRepeatCount,
      toggleControlledMode,
      handleMarkerClick,
    } = usePlayerControls({
      wavesurfer,
      isInitialized,
      isPlaying,
      isMuted,
      volume,
      playbackRateRef,
      currentMarkerIndexRef,
      repeatCountRef,
      timeMarkersRef,
      currentRepeatRef,
      isSegmentTransitioningRef,
      getSegmentBounds,
      repeatCount,
      setRepeatCount,
      setIsControlledMode,
      isControlledMode,
      isEnhancedModeRef,
      userPlaybackRateRef,
      onEnhancedSessionChange: setIsEnhancedSessionActive,
    });

    // «Послушать ещё раз» and «Дослушать пропущенное», from the windows over the player.
    const order = xp?.order ?? null;
    const doneOrder = useRef(order?.id ?? 0);
    useEffect(() => {
      if (!order || !isInitialized || order.id === doneOrder.current) return;
      doneOrder.current = order.id;
      const only = order.kind === "only" ? order.sentences : null;
      const first = only?.[0] ?? 0;
      onlyRef.current = only;
      // Missed sentences are picked out one by one, which «Подряд» cannot do.
      if (only && !isEnhancedMode) handleToggleEnhancedMode();
      const marker = timeMarkers[first];
      void handleMarkerClick(marker === undefined ? 0 : marker.time);
      if (only || isEnhancedMode) setIsEnhancedSessionActive(true);
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [order, isInitialized]);

    // Slow audio is any speed below 1x (the PSOLA copies play at 0.65x / 0.8x).
    const handleSpeedChange = useCallback(
      (rate: number) => {
        if (rate < 1 && !isPreview) reachGoalOnce("slow_audio_on", goalKey, { ...goalParams, rate });
        changePlaybackRate(rate);
      },
      // eslint-disable-next-line react-hooks/exhaustive-deps
      [changePlaybackRate, isPreview, goalKey],
    );

    // Playback actually started (the audio element reported "play").
    useEffect(() => {
      if (isPlaying && !isPreview) reachGoalOnce("part_started", goalKey, goalParams);
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isPlaying, isPreview, goalKey]);

    const { startTimer, stopTimer } = useListeningTimer();
    useEffect(() => {
      if (isPlaying && !isPreview) startTimer();
      else stopTimer();
    }, [isPlaying, isPreview, startTimer, stopTimer]);

    // Words arrive already resolved, from modules/story/resolveStory.ts. This
    // component used to look them up itself via useTrackVocabulary, which read
    // the STATIC table regardless of whether the story was DB-backed — so the
    // chips here and the Vocab Quiz in Player.tsx could show different word
    // lists for the same track, and editing vocabulary in the Story Builder
    // changed one but not the other.
    const { playVocabWord } = useVocabAudio(trackId);
    const currentVocabulary = vocabulary;
    const currentPhrasalVerbs = phrasalVerbs;

    // The word window's words: vocabulary then phrasal verbs, one entry per key.
    const windowWords = useMemo<WindowWord[]>(() => {
      const seen = new Set<string>();
      const out: WindowWord[] = [];
      const add = (list: typeof vocabulary, phrasal: boolean) => {
        for (const w of list) {
          const key = wordKey(w);
          if (seen.has(key)) continue;
          seen.add(key);
          out.push({ key, word: w.word, audioKey: w.audioKey, audioUrl: w.audioUrl, phrasal });
        }
      };
      add(vocabulary, false);
      add(phrasalVerbs, true);
      return out;
    }, [vocabulary, phrasalVerbs]);
    const markerStarts = useMemo(() => timeMarkers.map((m) => m.time), [timeMarkers]);
    const learnedInPart = windowWords.filter((w) => learnedWords?.has(w.key)).length;
    const wordSeed = `${storySlug}-${trackId}`;
    const [wordsOpen, setWordsOpen] = useState(false);
    const wordsTitleId = useId();
    const [wordLook] = useWordLook();

    const handleVolumeChange = useVolumeControl(wavesurfer);

    // Moving about by hand ends a run through the missed sentences.
    const goToMarker = useCallback(
      (time: number) => {
        onlyRef.current = null;
        void handleMarkerClick(time);
      },
      [handleMarkerClick],
    );
    const { canGoPrev, canGoNext, handlePrevMarker, handleNextMarker } =
      useMarkerNavigation(currentMarkerIndex, timeMarkers, goToMarker);

    // Seek WaveSurfer to a 0–1 progress value.
    // Works even though WaveSurfer is mounted on the hidden desktop div.
    const handleSeek = useCallback(
      (progress: number) => wavesurfer.current?.seekTo(progress),
      [], // wavesurfer is a stable ref
    );

    // Poll WaveSurfer's current position — used by MobileProgressBar's RAF loop.
    const getAudioTime = useCallback(
      () => wavesurfer.current?.getCurrentTime() ?? 0,
      [],
    );

    const help = usePausableModal(wavesurfer, setIsEnhancedSessionActive);
    const feedback = usePausableModal(wavesurfer, setIsEnhancedSessionActive);

    // Help is only ever as good as the per-marker explanation clips behind it.
    // A track with none — a Story Builder story published without them, or a
    // static one whose bucket folder is empty — used to open an empty modal
    // with a dead play button, which reads as a broken feature rather than as
    // an absent one. Grey the button out instead.
    //
    // .filter(Boolean): the array can be present but padded with "" for the
    // markers that were never recorded, and length alone would call that help.
    const hasHelpAudio = (helpAudioUrls ?? []).filter(Boolean).length > 0;

    // Once the part has been heard to the end, one button opens everything
    // there is to do with it — the quiz and the practice games — in the
    // practice window (Practice/PracticeModal.tsx), which also opens by itself
    // the moment the part ends. It used to be one button per game, and a
    // third game no longer fit a phone's width.
    const practiceIcon: Record<PracticeKind, React.ReactNode> = {
      quiz: <IoListOutline key="quiz" size={16} />,
      words: <IoVolumeHighOutline key="words" size={16} />,
      dictation: <IoCreateOutline key="dictation" size={16} />,
      gapFill: <IoEllipsisHorizontalOutline key="gapFill" size={16} />,
      comic: <IoGridOutline key="comic" size={16} />,
      voice: <IoMicOutline key="voice" size={16} />,
    };
    const hasPractices = practices.length > 0 && Boolean(onOpenPractice);
    // The phone's «Практика», beside the part's words from the start. Until the part is
    // heard it is dimmed, plainly not available yet beside the brighter words button;
    // it still opens, and the window then shows what will be there.
    const practiceButton = hasPractices && (
      <button
        type="button"
        data-guide="practice-m"
        onClick={onOpenPractice}
        aria-haspopup="dialog"
        className={`flex min-h-16 w-full flex-col items-start justify-center rounded-tile px-3 py-2.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white ${
          hasListenedFully ? "bg-ink text-panel-text shadow-lg" : "bg-white/[0.07] text-white/75"
        }`}
      >
        <b className="flex items-center gap-1.5 text-[15px] font-bold leading-snug">
          {!hasListenedFully && <IoLockClosedOutline size={15} className="shrink-0" aria-hidden="true" />}
          {t("practice.button")}
        </b>
        <span className={`text-[12.5px] leading-snug ${hasListenedFully ? "text-panel-dim" : ""}`}>
          {!hasListenedFully
            ? t("practice.lockedShort")
            : practicesDone > 0
              ? t("practice.cardProgress", { done: practicesDone, total: practices.length })
              : t("practice.cardCount", { count: practices.length })}
        </span>
      </button>
    );

    // ── Desktop pieces ────────────────────────────────────────────────────
    // Stable, so the rail's memoised rows don't redraw on every time tick.
    const playWord = useCallback(
      (_key: string, url: string) => {
        const audio = playVocabWord(url);
        // Paid once the word has been heard to its end; a new tap cuts it off.
        if (!isPreview) audio?.addEventListener("ended", hearWord, { once: true });
        return audio;
      },
      [playVocabWord, hearWord, isPreview],
    );

    const volumeControl = useMemo(
      () => (
        <VolumeControl
          isMuted={isMuted}
          volume={volume}
          onMuteToggle={handleMuteToggle}
          onVolumeChange={handleVolumeChange}
        />
      ),
      [isMuted, volume, handleMuteToggle, handleVolumeChange],
    );

    // Desktop keeps «Практика» in one place from the start: locked until the
    // part has been heard, then the way into the practice window. A part with
    // nothing to practise shows no card at all.
    const practiceIcons = practices.map((kind) => practiceIcon[kind]);
    const practiceCard = !hasPractices ? null : hasListenedFully ? (
      <button
        type="button"
        data-guide="practice-d"
        onClick={onOpenPractice}
        className="flex w-full cursor-pointer items-center gap-3.5 rounded-card bg-ink px-4 py-3.5 text-left text-panel-text shadow-lg transition-colors hover:bg-ink/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal"
      >
        <span className="inline-flex gap-1.5 text-panel-dim" aria-hidden="true">
          {practiceIcons}
        </span>
        <span className="flex min-w-0 flex-col gap-0.5">
          <span className="text-[15px] font-bold">{t("practice.button")}</span>
          <span className="font-mono text-[12px] uppercase tracking-[0.08em] text-panel-dim">
            {practicesDone > 0
              ? t("practice.cardProgress", { done: practicesDone, total: practices.length })
              : t("practice.cardCount", { count: practices.length })}
          </span>
        </span>
        <IoChevronForward size={18} className="ml-auto shrink-0 text-panel-dim" aria-hidden="true" />
      </button>
    ) : (
      <div
        aria-disabled="true"
        data-guide="practice-d"
        className="flex items-center gap-3.5 rounded-card bg-black/15 px-4 py-3.5 text-white/90"
      >
        <IoLockClosedOutline size={18} className="shrink-0" aria-hidden="true" />
        <span className="flex min-w-0 flex-col gap-0.5">
          <span className="text-[15px] font-bold">{t("practice.button")}</span>
          <span className="font-mono text-[12px] uppercase tracking-[0.08em] text-white/70">
            {t("practice.locked")}
          </span>
        </span>
        <span className="ml-auto inline-flex gap-1.5 text-white/60" aria-hidden="true">
          {practiceIcons}
        </span>
      </div>
    );

    const hasRail = currentVocabulary.length + currentPhrasalVerbs.length > 0 || practiceCard !== null;

    return (
      <div className="waveform-overlay h-full min-h-0">
        <div className="md:hidden flex flex-col h-full min-h-0">
          {/* MIDDLE ZONE — scrollable content, no more huge bottom padding.
              The comic takes whatever height is left, so no empty bands sit round it on a
              tall screen, and it is the first to shrink on a short one (its min-h
              overrides the flex default, which would pin it to its content). */}
          <div className="flex-1 min-h-0 flex flex-col justify-between gap-3 px-4 pb-4 overflow-x-hidden overflow-y-auto [scrollbar-width:none]">
            {/* As wide as the row of buttons under it and as tall as the screen can spare,
                up to the whole page (they are 2:3 sheets). */}
            {comicUrl && <div
              className="mx-auto w-full max-w-[520px] min-h-[56px] max-h-[min(780px,calc((100vw-32px)*1.5))] flex-1 pb-1 pt-2"
            >
              <ComicsDisplay
                storyIndex={Number(trackId)}
                src={comicUrl}
                title={trackTitle}
                difficulty={difficulty}
              />
            </div>}

            <div className="shrink-0 flex flex-col gap-2">
              {/* The part's words and its practice, side by side: what to do with it. */}
              {(windowWords.length > 0 || hasPractices) && (
                <div className={`grid shrink-0 gap-2 ${windowWords.length > 0 && hasPractices ? "grid-cols-2" : "grid-cols-1"}`}>
                  {windowWords.length > 0 && (
                    <div data-guide="words-m">
                      <WordsButton compact={hasPractices} total={windowWords.length} learned={learnedInPart} onOpen={() => {
                        if (!isPreview) reachGoalOnce("vocab_opened", goalKey, goalParams);
                        setWordsOpen(true);
                      }} />
                    </div>
                  )}
                  {practiceButton}
                </div>
              )}

              <div className="shrink-0" data-milk-origin>
                <WaveformDisplay
                  waveformRef={waveformRef}
                  isLoading={isLoading}
                  isInitialized={isInitialized}
                  currentTime={currentTime}
                  duration={duration}
                  durationSeconds={durationSeconds}
                  timeMarkers={timeMarkers}
                  subtitlesVisible={subtitlesVisible}
                  activeSubtitle={activeSubtitle}
                  onMarkerClick={goToMarker}
                  onSeek={handleSeek}
                  getAudioTime={getAudioTime}
                  isMobile
                  sentences={xp?.sentences}
                />
              </div>
            </div>
          </div>

          {/* BOTTOM ZONE — normal flex child now, sits right under the content, no more fixed positioning */}
          <div
            className="shrink-0
       px-4 pt-[clamp(0.25rem,1vh,0.75rem)]
       pb-[max(1.5rem,env(safe-area-inset-bottom))]
       flex flex-col"
          >
            <PlayerControls
              isPlaying={isPlaying}
              isControlledMode={isControlledMode}
              onPlayPause={handlePlayPause}
              onToggleControlledMode={toggleControlledMode}
              repeatCount={repeatCount}
              onRepeatCountChange={handleSetRepeatCount}
              playbackRate={playbackRate}
              onSpeedChange={handleSpeedChange}
              isEnhancedMode={isEnhancedMode}
              onToggleEnhancedMode={toggleMode}
              isEnhancedSessionActive={isEnhancedSessionActive}
              layout="mobile"
              onPrev={handlePrevMarker}
              onNext={handleNextMarker}
              canGoPrev={canGoPrev}
              canGoNext={canGoNext}
              onOpenHelp={help.open}
              hasHelpAudio={hasHelpAudio}
              onOpenFeedback={feedback.open}
            />
            {xp && <XpBar explains guide="xp-m" markers={markerStarts} duration={durationSeconds} className="mt-4" />}
          </div>
        </div>

        {/* ═══════════ DESKTOP LAYOUT (≥ md) ═══════════
            From lg: the player on the left (comic, waveform, controls) and the
            word rail on the right, each fitting the panel's height — the rail's
            list scrolls inside itself, so a long part never runs off screen.
            Between md and lg the two stack and the whole area scrolls. */}
        <div className="hidden md:flex h-full min-h-0 flex-col text-left">
          <div
            className={`flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto lg:grid lg:grid-rows-[minmax(0,1fr)] lg:gap-8 lg:overflow-visible ${
              hasRail
                ? "lg:grid-cols-[minmax(0,1fr)_360px]"
                : "lg:mx-auto lg:w-full lg:max-w-[720px] lg:grid-cols-1"
            }`}
          >
            {/* With a comic the column starts level with the rail; without
                one, the waveform and controls sit in the middle instead of
                hugging the top over empty space. */}
            <div className={`flex shrink-0 flex-col gap-4 lg:min-h-0 ${comicUrl ? "lg:justify-start" : "lg:justify-center"}`}>
              {comicUrl && (
                <div
                  className="h-[clamp(120px,20vh,200px)] shrink-0 lg:h-auto lg:min-h-24 lg:max-h-[236px] lg:flex-1 lg:shrink"
                >
                  <ComicsDisplay variant="banner" src={comicUrl} title={trackTitle} />
                </div>
              )}

              <div className="shrink-0" data-milk-origin>
                <WaveformDisplay
                  waveformRef={waveformRef}
                  isLoading={isLoading}
                  isInitialized={isInitialized}
                  currentTime={currentTime}
                  duration={duration}
                  durationSeconds={durationSeconds}
                  timeMarkers={timeMarkers}
                  subtitlesVisible={subtitlesVisible}
                  activeSubtitle={activeSubtitle}
                  onMarkerClick={goToMarker}
                  activeMarkerIndex={isEnhancedMode ? currentMarkerIndex : null}
                  sentences={xp?.sentences}
                />
              </div>

              <div className="shrink-0">
                <PlayerControls
                  isPlaying={isPlaying}
                  isControlledMode={isControlledMode}
                  onPlayPause={handlePlayPause}
                  onToggleControlledMode={toggleControlledMode}
                  repeatCount={repeatCount}
                  onRepeatCountChange={handleSetRepeatCount}
                  playbackRate={playbackRate}
                  onSpeedChange={handleSpeedChange}
                  isEnhancedMode={isEnhancedMode}
                  onToggleEnhancedMode={toggleMode}
                  isEnhancedSessionActive={isEnhancedSessionActive}
                  layout="desktop"
                  onPrev={handlePrevMarker}
                  onNext={handleNextMarker}
                  canGoPrev={canGoPrev}
                  canGoNext={canGoNext}
                  onOpenHelp={help.open}
                  hasHelpAudio={hasHelpAudio}
                  volumeControl={volumeControl}
                />
                {xp && <XpBar explains guide="xp-d" markers={markerStarts} duration={durationSeconds} className="mt-4" />}
              </div>
            </div>

            {hasRail && (
              <aside data-guide="words-d" className="flex min-h-[280px] flex-1 flex-col lg:min-h-0 lg:border-l lg:border-white/25 lg:pl-7">
                <WordRail
                  vocabulary={currentVocabulary}
                  phrasalVerbs={currentPhrasalVerbs}
                  words={windowWords}
                  shape={textShape}
                  seed={wordSeed}
                  partNumber={Number(trackId)}
                  onPlay={playWord}
                  volume={isMuted ? 0 : volume}
                  learnedWords={learnedWords}
                  footer={practiceCard}
                />
              </aside>
            )}
          </div>
        </div>

        <HelpModal
          isOpen={help.isOpen}
          onClose={help.close}
          helpAudioUrls={helpAudioUrls}
          timeMarkers={timeMarkers}
          initialMarkerIndex={currentMarkerIndex}
          sos={xp?.sos}
        />

        {feedback.isOpen && <FeedbackModal onClose={feedback.close} />}

        {wordsOpen && (
          <Sheet
            onClose={() => setWordsOpen(false)}
            labelledBy={wordsTitleId}
            widthClass="sm:max-w-xl"
            panelClass={`${wordPageClass(wordLook)} rounded-t-[20px] sm:rounded-card h-[88dvh] sm:h-[80vh]`}
            handleClass={wordLook === "ink" ? "bg-white/25" : "bg-black/20"}
          >
            <WordWindow
              variant="sheet"
              words={windowWords}
              shape={textShape}
              seed={wordSeed}
              partNumber={Number(trackId)}
              learnedWords={learnedWords}
              onPlay={playWord}
              volume={isMuted ? 0 : volume}
              onClose={() => setWordsOpen(false)}
              titleId={wordsTitleId}
            />
          </Sheet>
        )}
      </div>
    );
  },
);

WaveformPlayer.displayName = "WaveformPlayer";
export default WaveformPlayer;
