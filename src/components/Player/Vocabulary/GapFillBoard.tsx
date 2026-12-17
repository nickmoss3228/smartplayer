import React, { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { IoCheckmark, IoClose, IoPlay } from "react-icons/io5";
import { playChime } from "../../../utils/soundEffects";
import { usePhraseReplay } from "../../Quiz/usePhraseReplay";
import { isRightPick } from "../../../modules/vocab/gapFill";
import type { GapFillItem } from "../../../services/gapFillServices";

interface GapFillBoardProps {
  items: GapFillItem[];
  /** The part's own audio; each item's start and end are seconds in it. */
  audioSrc: string;
  /** The micro-label at the top: "Слова · часть 2". */
  eyebrow: string;
  /** «Готово»: leaving the round. */
  onClose: () => void;
}

// The word game's panel language (WordBoard): the dark ink card and its buttons.
const micro = "font-mono text-[10px] uppercase tracking-[0.16em] text-panel-dim";
const focus = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal";
const primaryOnInk = `min-h-12 rounded-[3px] bg-white px-5 text-[15px] font-semibold text-ink transition-opacity hover:opacity-90 disabled:opacity-40 ${focus}`;
const secondaryOnInk = `min-h-12 rounded-[3px] border border-panel-line px-5 text-[15px] font-semibold text-panel-text transition-colors hover:border-panel-dim ${focus}`;
const card =
  "relative flex min-h-0 w-full flex-1 flex-col overflow-y-auto rounded-card bg-ink px-4 pb-4 pt-5 text-left text-panel-text shadow-xl dialog-panel-in sm:px-6 md:mx-auto md:max-w-[680px]";

/**
 * «Пропуски»: hear a phrase of the part, read it with one word missing, pick
 * the word from four. Nothing is recorded and nothing is paid. A miss shows the
 * right word in the blank and plays the phrase once more.
 */
export const GapFillBoard: React.FC<GapFillBoardProps> = ({ items, audioSrc, eyebrow, onClose }) => {
  const { t } = useTranslation();
  const { play, stop, playing } = usePhraseReplay(audioSrc);

  const [index, setIndex] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const [rightCount, setRightCount] = useState(0);
  const [total, setTotal] = useState(0);

  const done = index >= items.length;
  const current = done ? null : items[index];

  // Every new phrase plays by itself.
  useEffect(() => {
    if (!current) return;
    play({ start: current.start, end: current.end });
    return stop;
    // `current` changes with `index` (or the item list); play and stop are stable per src.
  }, [current, play, stop]);

  useEffect(() => {
    if (done && total > 0) playChime();
    // Once, as the end screen appears.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [done]);

  const pick = (option: string) => {
    if (!current || picked !== null) return;
    const right = isRightPick(option, current.answer);
    setPicked(option);
    setTotal((n) => n + 1);
    if (right) setRightCount((n) => n + 1);
    else play({ start: current.start, end: current.end });
  };

  const next = () => {
    stop();
    setPicked(null);
    setIndex((i) => i + 1);
  };

  const restart = () => {
    setIndex(0);
    setPicked(null);
    setRightCount(0);
    setTotal(0);
  };

  // ── the end ──────────────────────────────────────────────────────────────
  if (done) {
    return (
      <div className={card}>
        <span className={micro}>{eyebrow}</span>
        <p className="mt-4 text-center text-[50px] font-extrabold leading-none tracking-[-0.04em] tabular-nums">
          {rightCount}
          <span className="text-[28px] text-panel-dim"> / {total}</span>
        </p>
        <h2 className="mt-2.5 text-balance text-center text-[22px] font-extrabold leading-tight tracking-[-0.02em]">
          {t("gapFill.score", { right: rightCount, total: total })}
        </h2>

        <div className="mt-auto flex flex-col gap-2 pt-5">
          <button type="button" onClick={restart} className={secondaryOnInk}>
            {t("gapFill.again")}
          </button>
          <button type="button" onClick={onClose} className={primaryOnInk}>
            {t("gapFill.done")}
          </button>
        </div>
      </div>
    );
  }

  if (!current) return null;

  // ── the round ────────────────────────────────────────────────────────────
  const answered = picked !== null;
  const gotRight = picked !== null && isRightPick(picked, current.answer);
  const rightOption = current.answer.toLowerCase();

  return (
    <div className={card}>
      <div className="flex items-center justify-between">
        <span className={micro}>{eyebrow}</span>
        <span className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-panel-dim">
          {t("gapFill.progress", { n: index + 1, total: items.length })}
        </span>
      </div>

      <div className="mt-4 flex items-center gap-3.5">
        <button
          type="button"
          onClick={() => play({ start: current.start, end: current.end })}
          aria-label={t("gapFill.replay")}
          className={`relative grid h-[72px] w-[72px] shrink-0 place-items-center rounded-full bg-white text-ink transition-transform active:scale-95 ${focus}`}
        >
          {playing ? (
            <span className="flex h-7 items-center gap-1" aria-hidden="true">
              {[0, 1, 2, 3].map((i) => (
                <span key={i} className="quiz-eq-bar w-[4px] rounded-full bg-ink" style={{ animationDelay: `${i * 0.15}s` }} />
              ))}
            </span>
          ) : (
            <IoPlay size={28} aria-hidden="true" />
          )}
        </button>
        <div className="flex min-w-0 flex-col gap-0.5">
          <b className="text-[17px] font-extrabold leading-snug">{t("gapFill.ask")}</b>
          <span className="text-[13px] text-panel-dim">{t("gapFill.askHint")}</span>
        </div>
      </div>

      <div className="mt-5 rounded-tile bg-white/[0.06] px-3.5 py-4" aria-live="polite">
        <p lang="en" className="text-[22px] font-bold leading-snug tracking-[-0.01em]">
          {current.before}
          {answered ? (
            <span className={`font-extrabold ${gotRight ? "text-green-400" : "text-green-400 underline decoration-red-400 decoration-2 underline-offset-4"}`}>
              {current.answer}
            </span>
          ) : (
            <span
              className="mx-0.5 inline-block h-[1.1em] w-24 translate-y-[0.2em] border-b-2 border-panel-text align-baseline"
              role="img"
              aria-label={t("gapFill.blank")}
            />
          )}
          {current.after}
        </p>
        {gotRight && <p className="mt-2 text-[13px] text-panel-dim">{current.meaning}</p>}
        {answered && (
          <span
            className={`mt-2 flex items-center gap-1.5 text-[15px] font-extrabold ${gotRight ? "text-green-400" : "text-red-300"}`}
          >
            {gotRight ? <IoCheckmark size={17} aria-hidden="true" /> : <IoClose size={17} aria-hidden="true" />}
            {gotRight ? t("gapFill.right") : t("gapFill.wrong")}
          </span>
        )}
      </div>

      <div className="mt-4 grid grid-cols-2 gap-2">
        {current.options.map((option) => {
          const isPick = picked === option;
          const isRight = option === rightOption;
          const state = !answered
            ? "border-panel-line text-panel-text hover:border-panel-dim"
            : isRight
              ? "border-green-500 bg-green-500/10 text-green-300"
              : isPick
                ? "border-red-500 bg-red-500/10 text-red-300"
                : "border-panel-line text-panel-dim opacity-60";
          return (
            <button
              key={option}
              type="button"
              lang="en"
              disabled={answered}
              onClick={() => pick(option)}
              className={`min-h-12 rounded-[3px] border px-3 text-[16px] font-semibold transition-colors ${state} ${focus}`}
            >
              {option}
            </button>
          );
        })}
      </div>

      {answered && (
        <button type="button" onClick={next} className={`${primaryOnInk} mt-4`}>
          {t("gapFill.next")}
        </button>
      )}

      <button
        type="button"
        onClick={() => {
          stop();
          setIndex(items.length);
        }}
        className={`mt-auto min-h-11 self-center px-4 pt-3 text-sm font-semibold text-panel-dim hover:text-panel-text ${focus}`}
      >
        {t("wordGame.stop")}
      </button>
    </div>
  );
};

GapFillBoard.displayName = "GapFillBoard";
export default GapFillBoard;
