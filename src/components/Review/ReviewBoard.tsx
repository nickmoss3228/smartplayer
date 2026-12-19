import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { IoCheckmark, IoClose, IoPlay } from "react-icons/io5";
import { buildOptions, collectFirstAnswers, type ReviewCard, type ReviewResult } from "../../modules/vocab/reviewSession";
import { englishSpelling } from "../../modules/vocab/spelling";

interface ReviewBoardProps {
  /** Words to ask, each with at least two meanings to choose between. */
  cards: ReviewCard[];
  /** Plays a clip; the page's useVocabAudio. */
  onPlay: (audioUrl: string) => HTMLAudioElement | null;
  /** The session is over (or stopped): the first answer per word. */
  onFinish: (results: ReviewResult[]) => void;
}

// The word game's panel language, as in DictationBoard: the dark ink card and its buttons.
const micro = "font-mono text-[10px] uppercase tracking-[0.16em] text-panel-dim";
const focus = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal";
const primaryOnInk = `min-h-12 rounded-[3px] bg-white px-5 text-[15px] font-semibold text-ink transition-opacity hover:opacity-90 disabled:opacity-40 ${focus}`;
const card =
  "relative flex min-h-0 w-full flex-1 flex-col overflow-y-auto rounded-card bg-ink px-4 pb-4 pt-5 text-left text-panel-text shadow-xl dialog-panel-in sm:px-6 md:mx-auto md:max-w-[680px]";

/**
 * «Повторить»: hear a word from the копилка, pick its Russian meaning. One
 * answer per word counts; the page sends them all at the end.
 */
export const ReviewBoard: React.FC<ReviewBoardProps> = ({ cards, onPlay, onFinish }) => {
  const { t } = useTranslation();
  const [index, setIndex] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const [answers, setAnswers] = useState<ReviewResult[]>([]);
  const finished = useRef(false);

  const current = cards[index] ?? null;
  const options = useMemo(() => (current ? buildOptions(current, cards) : []), [current, cards]);

  const say = useCallback(
    (audioUrl: string | null) => {
      if (audioUrl) onPlay(audioUrl);
    },
    [onPlay],
  );

  // Every new word plays by itself.
  useEffect(() => {
    if (current) say(current.audioUrl);
    // Only when the word changes, not when the player callback does.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index]);

  const finish = (list: ReviewResult[]) => {
    if (finished.current) return;
    finished.current = true;
    onFinish(collectFirstAnswers(list));
  };

  const pick = (meaning: string) => {
    if (!current || picked !== null) return;
    setPicked(meaning);
    setAnswers((a) => [...a, { word: current.key, correct: meaning === current.meaning }]);
  };

  const next = () => {
    if (index + 1 >= cards.length) {
      finish(answers);
      return;
    }
    setPicked(null);
    setIndex((i) => i + 1);
  };

  if (!current) return null;

  const answered = picked !== null;
  const right = answered && picked === current.meaning;
  const spelled = englishSpelling(current.key) ?? current.key;

  return (
    <div className={card}>
      <div className="flex items-center justify-between">
        <span className={micro}>{t("review.eyebrow")}</span>
        <span className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-panel-dim">
          {t("review.progress", { n: index + 1, total: cards.length })}
        </span>
      </div>

      <div className="mt-4 flex items-center gap-3.5">
        <button
          type="button"
          data-guide="play"
          onClick={() => say(current.audioUrl)}
          disabled={!current.audioUrl}
          aria-label={t("review.replay")}
          className={`grid h-[72px] w-[72px] shrink-0 place-items-center rounded-full bg-white text-ink transition-transform active:scale-95 disabled:opacity-40 ${focus}`}
        >
          <IoPlay size={28} aria-hidden="true" />
        </button>
        <div className="flex min-w-0 flex-col gap-0.5">
          <b className="text-[17px] font-extrabold leading-snug">{t("review.ask")}</b>
          <span className="text-[13px] text-panel-dim">{t("review.askHint")}</span>
        </div>
      </div>

      <ul data-guide="options" className="m-0 mt-4 flex list-none flex-col gap-2 p-0">
        {options.map((meaning) => {
          const isRight = meaning === current.meaning;
          const isPicked = meaning === picked;
          const tone = !answered
            ? "border-panel-line hover:border-panel-dim"
            : isRight
              ? "border-green-500 bg-green-500/10"
              : isPicked
                ? "border-red-500 bg-red-500/10"
                : "border-panel-line opacity-50";
          return (
            <li key={meaning}>
              <button
                type="button"
                onClick={() => pick(meaning)}
                disabled={answered}
                className={`flex min-h-12 w-full items-center justify-between gap-2 rounded-[3px] border px-4 text-left text-[16px] font-semibold text-panel-text transition-colors ${tone} ${focus}`}
              >
                <span className="min-w-0">{meaning}</span>
                {answered && isRight && <IoCheckmark size={18} className="shrink-0 text-green-400" aria-hidden="true" />}
                {answered && isPicked && !isRight && <IoClose size={18} className="shrink-0 text-red-300" aria-hidden="true" />}
              </button>
            </li>
          );
        })}
      </ul>

      <div aria-live="polite" className="mt-3">
        {answered && (
          <div className="rounded-tile bg-white/[0.06] px-3.5 py-3">
            <span
              className={`flex items-center gap-1.5 text-[15px] font-extrabold ${right ? "text-green-400" : "text-red-300"}`}
            >
              {right ? <IoCheckmark size={17} aria-hidden="true" /> : <IoClose size={17} aria-hidden="true" />}
              {right ? t("review.right") : t("review.wrong")}
            </span>
            {!right && <span className="mt-1 block text-[12.5px] text-panel-dim">{t("review.correctIs")}</span>}
            <span className="block text-[26px] font-extrabold leading-tight tracking-[-0.01em]">{spelled}</span>
            <span className="block text-[13px] text-panel-dim">{current.meaning}</span>
          </div>
        )}
      </div>

      <div className="mt-auto flex flex-col gap-2 pt-4">
        <button type="button" onClick={next} disabled={!answered} className={primaryOnInk}>
          {index + 1 >= cards.length ? t("review.finish") : t("review.next")}
        </button>
        <button
          type="button"
          data-guide="stop"
          onClick={() => finish(answers)}
          className={`min-h-11 self-center px-4 text-sm font-semibold text-panel-dim hover:text-panel-text ${focus}`}
        >
          {t("review.stop")}
        </button>
      </div>
    </div>
  );
};

ReviewBoard.displayName = "ReviewBoard";
export default ReviewBoard;
