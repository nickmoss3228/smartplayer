// components/Experience/SentenceTrack.tsx
//
// The part's sentences along the progress bar, coloured by how well each was
// ever listened to: a soft white once heard, gold when repeated twice, a
// brighter gold at three times. Sentences missed in this listen are outlined
// in red when the learner has reached the end without them.
import type { FinishedSentence } from "../../modules/experience/usePartListening";
import "./experience.css";

interface SentenceTrackProps {
  /** Sentence starts, seconds. */
  markers: readonly number[];
  duration: number;
  best: readonly number[];
  missed?: readonly number[];
  last: FinishedSentence | null;
  /** Fills the height of the waveform instead of a thin rail. */
  tall?: boolean;
  className?: string;
}

const TONE: Record<number, string> = {
  1: "bg-white/55",
  2: "bg-[var(--xp-gold)]",
  3: "bg-[var(--xp-gold-bright)] shadow-[0_0_8px_1px_rgba(255,214,64,0.95)]",
};

const TALL_TONE: Record<number, string> = {
  1: "bg-white/25",
  2: "bg-[linear-gradient(to_bottom,#ffd75a,#f2a900)]",
  3: "bg-[linear-gradient(to_bottom,#fff0a3,#ffc400)] shadow-[inset_0_0_0_2px_#fff6cf]",
};

export default function SentenceTrack({ markers, duration, best, missed = [], last, tall = false, className = "" }: SentenceTrackProps) {
  if (!(duration > 0)) return null;
  const starts = markers.length > 0 ? markers : [0];
  return (
    <div aria-hidden="true" className={`pointer-events-none absolute inset-0 ${className}`}>
      {starts.map((start, i) => {
        const tone = (tall ? TALL_TONE : TONE)[best[i] ?? 0];
        const isMissed = missed.includes(i);
        if (!tone && !isMissed) return null;
        const end = starts[i + 1] ?? duration;
        return (
          <span
            key={last?.index === i ? `${i}-${last.id}` : i}
            data-sentence-tone={best[i] ?? 0}
            className={`absolute inset-y-0 ${tall ? "rounded-[5px]" : "rounded-full"} ${isMissed ? (tall ? "ring-2 ring-inset ring-signal" : "ring-2 ring-signal") : ""} ${tone ?? ""} ${
              last?.index === i ? "xp-segment-in" : ""
            }`}
            // A hair short of the next one, so neighbours read as separate.
            style={{ left: `${(start / duration) * 100}%`, width: `max(3px, calc(${((end - start) / duration) * 100}% - 2px))` }}
          />
        );
      })}
    </div>
  );
}
