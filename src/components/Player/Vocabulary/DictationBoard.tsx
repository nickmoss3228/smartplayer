import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { IoBulbOutline, IoCheckmark, IoClose, IoPlay, IoVolumeHigh } from "react-icons/io5";
import { playChime } from "../../../utils/soundEffects";
import type { WindowWord } from "../../../modules/vocab/textShape";
import { judgeDictation, type DictationKind, type DictationVerdict } from "../../../modules/vocab/dictation";

interface DictationBoardProps {
  /** The part's words, the same list the word game uses. Words without a clip are not asked. */
  words: WindowWord[];
  onPlay: (audioKey: string, audioUrl: string) => HTMLAudioElement | null;
  /** The micro-label at the top: "Слова · часть 2". */
  eyebrow: string;
  /** «Готово»: leaving the round. */
  onClose: () => void;
}

interface Answer {
  key: string;
  kind: DictationKind;
  typed: string;
}

const shuffle = <T,>(list: readonly T[]): T[] => {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
};

// The word game's panel language (WordBoard): the dark ink card and its buttons.
const micro = "font-mono text-[10px] uppercase tracking-[0.16em] text-panel-dim";
const focus = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal";
const primaryOnInk = `min-h-12 rounded-[3px] bg-white px-5 text-[15px] font-semibold text-ink transition-opacity hover:opacity-90 disabled:opacity-40 ${focus}`;
const secondaryOnInk = `min-h-12 rounded-[3px] border border-panel-line px-5 text-[15px] font-semibold text-panel-text transition-colors hover:border-panel-dim ${focus}`;
const card =
  "relative flex min-h-0 w-full flex-1 flex-col overflow-y-auto rounded-card bg-ink px-4 pb-4 pt-5 text-left text-panel-text shadow-xl dialog-panel-in sm:px-6 md:mx-auto md:max-w-[680px]";

/** The right spelling, with the letter the learner missed lit up. */
const Spelled: React.FC<{ text: string; mark: number | null }> = ({ text, mark }) => (
  <>
    {text.split("").map((ch, i) =>
      i === mark ? (
        <span key={i} className="rounded-[2px] bg-white px-px text-ink">
          {ch}
        </span>
      ) : (
        <React.Fragment key={i}>{ch}</React.Fragment>
      ),
    )}
  </>
);

/**
 * «Диктант»: hear a word, type it. Over the part's vocabulary, nothing is
 * recorded and nothing is paid — it is practice for the eye, after the ear.
 * Exact is right; one letter off in a word of five or more is «Почти!» and
 * counts; anything else shows the right spelling and plays the word again.
 */
export const DictationBoard: React.FC<DictationBoardProps> = ({ words, onPlay, eyebrow, onClose }) => {
  const { t } = useTranslation();
  const asked = useMemo(() => words.filter((w) => w.audioUrl), [words]);
  const byKey = useMemo(() => new Map(asked.map((w) => [w.key, w])), [asked]);

  const [order, setOrder] = useState(() => shuffle(asked.map((w) => w.key)));
  const [index, setIndex] = useState(0);
  const [typed, setTyped] = useState("");
  const [verdict, setVerdict] = useState<DictationVerdict | null>(null);
  const [hint, setHint] = useState(false);
  const [answers, setAnswers] = useState<Answer[]>([]);
  const [playing, setPlaying] = useState(false);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const done = index >= order.length;
  const current = done ? null : (byKey.get(order[index]) ?? null);

  const say = useCallback(
    (key: string) => {
      const word = byKey.get(key);
      audioRef.current?.pause();
      setPlaying(false);
      const audio = word ? onPlay(word.audioKey, word.audioUrl) : null;
      if (!audio) return;
      audioRef.current = audio;
      audio.addEventListener("play", () => {
        if (audioRef.current === audio) setPlaying(true);
      });
      const stop = () => {
        if (audioRef.current === audio) setPlaying(false);
      };
      audio.addEventListener("ended", stop);
      audio.addEventListener("pause", stop);
      audio.addEventListener("error", stop);
    },
    [byKey, onPlay],
  );
  useEffect(() => () => audioRef.current?.pause(), []);

  // Every new word plays by itself, and the cursor waits in the box.
  useEffect(() => {
    const key = order[index];
    if (key === undefined) return;
    say(key);
    inputRef.current?.focus({ preventScroll: true });
  }, [order, index, say]);

  useEffect(() => {
    if (done && answers.length > 0) playChime();
    // Once, as the end screen appears.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [done]);

  const check = () => {
    if (!current || verdict || !typed.trim()) return;
    const result = judgeDictation(typed, current.audioKey);
    setVerdict(result);
    setAnswers((a) => [...a, { key: current.key, kind: result.kind, typed: typed.trim() }]);
    // A miss: the right spelling appears, and the word is said once more.
    if (result.kind === "wrong") say(current.key);
  };

  const next = () => {
    audioRef.current?.pause();
    setTyped("");
    setVerdict(null);
    setIndex((i) => i + 1);
  };

  const restart = () => {
    setOrder(shuffle(asked.map((w) => w.key)));
    setIndex(0);
    setTyped("");
    setVerdict(null);
    setAnswers([]);
  };

  const hear = (key: string) => say(key);

  // ── the end ──────────────────────────────────────────────────────────────
  if (done) {
    const right = answers.filter((a) => a.kind !== "wrong").length;
    return (
      <div className={card}>
        <span className={micro}>{eyebrow}</span>
        <p className="mt-4 text-center text-[50px] font-extrabold leading-none tracking-[-0.04em] tabular-nums">
          {right}
          <span className="text-[28px] text-panel-dim"> / {answers.length}</span>
        </p>
        <h2 className="mt-2.5 text-balance text-center text-[22px] font-extrabold leading-tight tracking-[-0.02em]">
          {t("dictation.score", { right, total: answers.length })}
        </h2>

        {answers.length > 0 && (
          <>
            <span className={`${micro} mt-5`}>{t("dictation.spellings")}</span>
            <ul className="mt-1.5 border-t border-panel-line">
              {answers.map((a) => {
                const word = byKey.get(a.key);
                if (!word) return null;
                const ok = a.kind !== "wrong";
                return (
                  <li key={a.key} className="flex min-h-12 items-center gap-2.5 border-b border-panel-line py-1.5">
                    <button
                      type="button"
                      onClick={() => hear(a.key)}
                      aria-label={t("wordGame.hear", { word: word.word })}
                      className={`grid h-9 w-9 shrink-0 place-items-center rounded-full bg-white text-ink ${focus}`}
                    >
                      <IoVolumeHigh size={15} />
                    </button>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[16px] font-extrabold">{word.audioKey}</span>
                      <span className="block truncate text-[12.5px] text-panel-dim">
                        {word.word}
                        {a.kind !== "exact" && ` · ${t("dictation.yourAnswer", { text: a.typed })}`}
                      </span>
                    </span>
                    <span
                      className={`grid h-6 w-6 shrink-0 place-items-center rounded-full ${ok ? "bg-green-500 text-white" : "bg-red-500/25 text-red-300"}`}
                    >
                      {ok ? <IoCheckmark size={14} aria-hidden="true" /> : <IoClose size={14} aria-hidden="true" />}
                      <span className="sr-only">{ok ? t("dictation.right") : t("dictation.wrong")}</span>
                    </span>
                  </li>
                );
              })}
            </ul>
          </>
        )}

        <div className="mt-auto flex flex-col gap-2 pt-5">
          <button type="button" onClick={restart} className={secondaryOnInk}>
            {t("dictation.again")}
          </button>
          <button type="button" onClick={onClose} className={primaryOnInk}>
            {t("dictation.done")}
          </button>
        </div>
      </div>
    );
  }

  if (!current) {
    // No word of this part has a clip: nothing to dictate.
    return (
      <div className={card}>
        <span className={micro}>{eyebrow}</span>
        <p className="mt-4 text-[15px] text-panel-dim">{t("dictation.noWords")}</p>
        <button type="button" onClick={onClose} className={`${primaryOnInk} mt-auto`}>
          {t("dictation.done")}
        </button>
      </div>
    );
  }

  // ── the round ────────────────────────────────────────────────────────────
  const answered = verdict !== null;
  const tone =
    verdict?.kind === "exact"
      ? "text-green-400"
      : verdict?.kind === "close"
        ? "text-amber-300"
        : "text-red-300";

  return (
    <div className={card}>
      <div className="flex items-center justify-between">
        <span className={micro}>{eyebrow}</span>
        <span className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-panel-dim">
          {t("dictation.progress", { n: index + 1, total: order.length })}
        </span>
      </div>

      <div className="mt-4 flex items-center gap-3.5">
        <button
          type="button"
          onClick={() => say(current.key)}
          aria-label={t("dictation.replay")}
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
          <b className="text-[17px] font-extrabold leading-snug">{t("dictation.ask")}</b>
          <span className="text-[13px] text-panel-dim">{t("dictation.askHint")}</span>
        </div>
      </div>

      <div className="mt-3 flex min-h-11 items-center gap-3">
        <button
          type="button"
          onClick={() => setHint((h) => !h)}
          aria-pressed={hint}
          className={`inline-flex min-h-11 items-center gap-1.5 rounded-[3px] border px-3 text-[13.5px] font-semibold ${
            hint ? "border-panel-text bg-panel-text text-ink" : "border-panel-line text-panel-text"
          } ${focus}`}
        >
          <IoBulbOutline size={16} aria-hidden="true" />
          {t("dictation.hint")}
        </button>
        {hint && <span className="min-w-0 text-[15px] text-panel-dim">{current.word}</span>}
      </div>

      <form
        className="mt-3 flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (answered) next();
          else check();
        }}
      >
        <input
          ref={inputRef}
          type="text"
          lang="en"
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          readOnly={answered}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
          enterKeyHint={answered ? "next" : "done"}
          aria-label={t("dictation.inputLabel")}
          placeholder={t("dictation.placeholder")}
          className={`h-12 w-full rounded-[3px] border bg-white/[0.06] px-3.5 text-[18px] font-semibold text-panel-text placeholder:font-normal placeholder:text-panel-dim ${
            verdict?.kind === "exact"
              ? "border-green-500"
              : verdict?.kind === "close"
                ? "border-amber-300"
                : answered
                  ? "border-red-500"
                  : "border-panel-line focus:border-panel-dim"
          } ${focus}`}
        />

        <div aria-live="polite">
          {verdict && (
            <div className="rounded-tile bg-white/[0.06] px-3.5 py-3">
              <span className={`flex items-center gap-1.5 text-[15px] font-extrabold ${tone}`}>
                {verdict.kind === "wrong" ? <IoClose size={17} aria-hidden="true" /> : <IoCheckmark size={17} aria-hidden="true" />}
                {verdict.kind === "exact" ? t("dictation.right") : verdict.kind === "close" ? t("dictation.almost") : t("dictation.wrong")}
              </span>
              {verdict.kind !== "exact" && (
                <span className="mt-1 block text-[12.5px] text-panel-dim">{t("dictation.correctIs")}</span>
              )}
              <span className="block text-[26px] font-extrabold leading-tight tracking-[-0.01em]">
                <Spelled text={current.audioKey} mark={verdict.mark} />
              </span>
              <span className="block text-[13px] text-panel-dim">{current.word}</span>
            </div>
          )}
        </div>

        <button type="submit" disabled={!answered && !typed.trim()} className={primaryOnInk}>
          {answered ? t("dictation.next") : t("dictation.check")}
        </button>
      </form>

      <button
        type="button"
        onClick={() => {
          audioRef.current?.pause();
          setIndex(order.length);
        }}
        className={`mt-auto min-h-11 self-center px-4 pt-3 text-sm font-semibold text-panel-dim hover:text-panel-text ${focus}`}
      >
        {t("wordGame.stop")}
      </button>
    </div>
  );
};

DictationBoard.displayName = "DictationBoard";
export default DictationBoard;
