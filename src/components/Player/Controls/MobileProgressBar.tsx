import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { TimeMarker } from "../../../types";
import SentenceBurst from "../../Experience/SentenceBurst";
import type { SentenceProgress } from "../WaveformDisplay";
import "../../Experience/experience.css";

interface MobileProgressBarProps {
  getAudioTime: () => number;  // polls wavesurfer.getCurrentTime()
  durationSeconds: number;
  timeMarkers: TimeMarker[];
  onSeek: (progress: number) => void;  // 0 – 1
  onMarkerClick: (time: number) => void;
  currentTime: string; // formatted "M:SS" for display
  duration: string;
  isLoading: boolean;
  /** How well each sentence has been listened to, and the one just finished. */
  sentences?: SentenceProgress;
}

/** A finger that moved less than this tapped; one that moved more is dragging. */
const TAP_PX = 6;

/** Heard once, repeated twice, repeated three times (or a plain track that was not heard yet). */
const TONE: Record<number, string> = {
  0: "bg-white/20",
  1: "bg-white/65",
  2: "bg-[linear-gradient(to_bottom,#ffd75a,#f7b111)]",
  3: "bg-[linear-gradient(to_bottom,#fff3b0,#ffd029)] shadow-[0_0_8px_rgba(255,221,87,0.8)]",
};

/**
 * The phone's progress bar: one rounded piece per sentence. The piece being
 * played stands taller and fills up; finished ones keep the colour of how often
 * they were repeated. A tap plays the sentence under the finger, a drag moves
 * through the audio.
 */
export const MobileProgressBar: React.FC<MobileProgressBarProps> = ({
  getAudioTime,
  durationSeconds,
  timeMarkers,
  onSeek,
  onMarkerClick,
  currentTime,
  duration,
  isLoading,
  sentences,
}) => {
  const { t } = useTranslation();
  const [isDragging, setIsDragging] = useState(false);
  const [current, setCurrent] = useState(0);
  const barRef = useRef<HTMLDivElement>(null);
  const railRef = useRef<HTMLDivElement>(null);
  const headRef = useRef<HTMLDivElement>(null);
  const pressRef = useRef<{ x: number; dragging: boolean } | null>(null);

  const pieces = useMemo(() => {
    const starts = timeMarkers.map((m) => (typeof m === "object" ? m.time : (m as unknown as number)));
    // The first piece reaches back to 0: a part may open with a moment of silence.
    return (starts.length > 0 ? starts : [0]).map((start, i) => ({
      start,
      from: i === 0 ? 0 : start,
      to: starts[i + 1] ?? durationSeconds,
    }));
  }, [timeMarkers, durationSeconds]);
  const pieceAt = useCallback(
    (time: number) => {
      let at = 0;
      while (at + 1 < pieces.length && time >= pieces[at + 1].from) at += 1;
      return at;
    },
    [pieces],
  );

  // ── ~60fps sync with WaveSurfer position ─────────────────────────────────
  // The playhead and the fill of the piece under it are written straight to the
  // DOM and only transformed: state per frame re-rendered the whole bar, and
  // moving things by `width`/`left` re-ran layout, which stuttered on phones.
  // React hears about it only when another sentence starts.
  useEffect(() => {
    let frame = 0;
    let last = -1;
    let lastWidth = -1;
    let lastPiece = -1;
    let lastHead: HTMLDivElement | null = null;
    const tick = () => {
      const rail = railRef.current;
      if (durationSeconds > 0 && rail) {
        const time = Math.min(durationSeconds, Math.max(0, getAudioTime()));
        // Read before any write this frame, so it never forces a layout; it also
        // re-places a paused playhead when the bar changes width or mounts again.
        const width = rail.offsetWidth;
        if (time !== last || width !== lastWidth || headRef.current !== lastHead) {
          last = time;
          lastWidth = width;
          lastHead = headRef.current;
          const at = pieceAt(time);
          const { from, to } = pieces[at];
          const fills = rail.querySelectorAll<HTMLElement>("[data-fill]");
          fills[at]?.style.setProperty("transform", `scaleX(${to > from ? (time - from) / (to - from) : 0})`);
          if (at !== lastPiece) {
            fills.forEach((fill, i) => {
              if (i !== at) fill.style.transform = `scaleX(${i < at ? 1 : 0})`;
            });
            lastPiece = at;
            setCurrent(at);
          }
          if (headRef.current) headRef.current.style.transform = `translateX(${(time / durationSeconds) * width}px)`;
          barRef.current?.setAttribute("aria-valuenow", String(Math.round((time / durationSeconds) * 100)));
        }
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [durationSeconds, getAudioTime, pieces, pieceAt]);

  const progressAt = (clientX: number) => {
    const box = railRef.current?.getBoundingClientRect();
    return box && box.width > 0 ? Math.max(0, Math.min(1, (clientX - box.left) / box.width)) : 0;
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    pressRef.current = { x: e.clientX, dragging: false };
  };
  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const press = pressRef.current;
    if (!press) return;
    if (!press.dragging && Math.abs(e.clientX - press.x) < TAP_PX) return;
    if (!press.dragging) {
      press.dragging = true;
      setIsDragging(true);
    }
    onSeek(progressAt(e.clientX));
  };
  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const press = pressRef.current;
    pressRef.current = null;
    setIsDragging(false);
    if (!press || press.dragging) return;
    const progress = progressAt(e.clientX);
    if (timeMarkers.length > 0) onMarkerClick(pieces[pieceAt(progress * durationSeconds)].start);
    else onSeek(progress);
  };
  const handlePointerCancel = () => {
    pressRef.current = null;
    setIsDragging(false);
  };
  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    const next = pieces[current + step];
    if (step === 0 || !next) return;
    // The page's own arrows would move once more.
    e.preventDefault();
    e.stopPropagation();
    onMarkerClick(next.start);
  };

  if (isLoading) {
    return (
      <div className="w-full flex items-center justify-center gap-2 py-6">
        <div className="w-5 h-5 border-2 border-white/50 border-t-white rounded-full animate-spin" />
        <span className="text-white/80 text-xs">{t("player.loadingAudio")}</span>
      </div>
    );
  }

  const last = sentences?.last ?? null;
  const phrase = timeMarkers.length > 1 ? t("player.phraseOf", { n: current + 1, total: timeMarkers.length }) : "";

  return (
    <div className="w-full select-none">
      {/* Taller than the bar, so a thumb hits it; touch-none keeps the drag from scrolling the page. */}
      <div
        ref={barRef}
        role="slider"
        aria-label={t("player.aria.audioProgress")}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={0}
        aria-valuetext={phrase ? `${currentTime}, ${phrase}` : currentTime}
        tabIndex={0}
        className="relative w-full cursor-pointer touch-none rounded-[3px] py-3.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-ink"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerCancel}
        onKeyDown={handleKeyDown}
      >
        <div ref={railRef} className="relative h-4 w-full">
          {/* The groove: gold on the orange level's gradient needs something dark behind it. */}
          <span aria-hidden="true" className="absolute -inset-x-[3px] inset-y-0 rounded-full bg-black/35" />
          {durationSeconds > 0 &&
            pieces.map(({ from, to }, i) => {
              const isLast = i === pieces.length - 1;
              const missed = sentences?.missed.includes(i) ?? false;
              return (
                <span
                  key={i}
                  data-sentence-tone={sentences?.best[i] ?? 0}
                  className={`absolute overflow-hidden rounded-full transition-[top,bottom] duration-200 ease-out ${
                    i === current ? "inset-y-[1px]" : "inset-y-[4px]"
                  } ${missed ? "bg-white ring-2 ring-inset ring-signal" : TONE[sentences?.best[i] ?? 0]}`}
                  style={{
                    left: `${(from / durationSeconds) * 100}%`,
                    width: `max(3px, calc(${((to - from) / durationSeconds) * 100}% - ${isLast ? 0 : 3}px))`,
                  }}
                >
                  {last?.index === i && (
                    <span key={last.id} className="xp-piece-done absolute inset-0 bg-white" />
                  )}
                  {/* Played: this piece only where the colours count the hearing, everything before it on a plain bar. */}
                  <span
                    data-fill=""
                    className={`absolute inset-0 origin-left bg-white will-change-transform ${
                      sentences ? (i === current ? "opacity-75" : "opacity-0") : "opacity-90"
                    }`}
                    style={{ transform: "scaleX(0)" }}
                  />
                </span>
              );
            })}

          {/* ── Playhead ── a track of no width at the rail's left edge, moved in pixels. */}
          <div
            ref={headRef}
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 left-0 z-20 w-0 will-change-transform"
          >
            {last && <SentenceBurst key={`b${last.id}`} gold={last.repeats > 1} />}
            <div
              key={`d${last?.id ?? 0}`}
              className={`absolute -left-[3px] top-1/2 -mt-3 h-6 w-1.5 rounded-full bg-white shadow-[0_1px_5px_rgba(0,0,0,0.45)] ${
                last ? "xp-dot-aside" : ""
              }`}
            >
              {isDragging && <span className="absolute -inset-x-2 -inset-y-1 rounded-full bg-white/40" />}
            </div>
          </div>
        </div>
      </div>

      <div className="-mt-1 grid grid-cols-[1fr_auto_1fr] text-[12px] font-semibold tabular-nums text-white">
        <span className="text-left">{currentTime}</span>
        <span>{phrase}</span>
        <span className="text-right">{duration}</span>
      </div>
    </div>
  );
};
