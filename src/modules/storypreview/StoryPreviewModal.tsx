// StoryPreviewModal.tsx
import { IoBulbOutline, IoChevronDown, IoClose, IoDownloadOutline, IoHeadsetOutline, IoLockClosedOutline } from 'react-icons/io5';
import React, { useEffect, useState } from "react";
import { HandoutLockedError } from "../handout/handoutApi";
import { Theme } from "../../types/LevelProgress.ts";
import type { StoryPreview } from "./partPreview";
import { useTranslation } from "react-i18next";
import { useExperience } from "../../context/ExperienceContext";
import { scaled } from "../experience/math";
import { MilkIcon } from "../../components/ui/MilkIcon";
import { imageCors } from '../../services/preload';
import { useBackLayer } from '../../hooks/useBackNav';

interface StoryPreviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  onStart: () => void;
  startLabel?: string;
  preview: StoryPreview | null;
  theme: Theme;
  /**
   * Makes and saves the part's PDF (modules/handout). Absent when the part
   * cannot have one — a timed preview, or the Builder's card preview — and the
   * button is not drawn.
   */
  onDownloadPdf?: () => Promise<void>;
  /**
   * The part has a PDF but it is not open yet, so a quiet note stands where
   * the button would be: "quiz" until its quiz is passed, "signIn" for a
   * guest (the server only hands it to a signed-in learner who passed).
   */
  pdfNote?: "quiz" | "signIn";
}

type PdfState = "idle" | "working" | "locked" | "failed";

export const StoryPreviewModal: React.FC<StoryPreviewModalProps> = ({
  preview, theme, isOpen, onClose, onStart, startLabel, onDownloadPdf, pdfNote,
}) => {
  const { t } = useTranslation();  // ← use hook, not standalone t import
  const { economy } = useExperience();
  const [showDetails, setShowDetails] = useState(false);
  const [pdfState, setPdfState] = useState<PdfState>("idle");
  useBackLayer(isOpen && preview !== null, onClose);

  // A message about the last part's PDF must not greet the next part.
  const previewId = preview?.id;
  useEffect(() => setPdfState("idle"), [previewId]);

  const handleDownloadPdf = async () => {
    if (!onDownloadPdf || pdfState === "working") return;
    setPdfState("working");
    try {
      await onDownloadPdf();
      setPdfState("idle");
    } catch (error) {
      setPdfState(error instanceof HandoutLockedError ? "locked" : "failed");
    }
  };

  if (!isOpen || !preview) return null;
  const level = (["easy", "medium", "hard"] as const).find((d) => d === preview.difficulty.toLowerCase()) ?? "easy";

  // Every card is built by partPreview.ts and is already in the reader's language.
  const { title, description, tip, difficulty, duration } = preview;
  const safeGrammarPoints: string[] = Array.isArray(preview.grammar) ? preview.grammar : [];
  // A Builder card can leave both out; the toggle then has nothing to open.
  const hasDetails = safeGrammarPoints.length > 0 || Boolean(tip);

  return (
    /*
      Opening used to stutter on phones. Three things piled onto the same
      frames: a backdrop-blur behind a full-screen layer whose opacity was
      animating (the blur is re-rendered every frame), a second blur on the
      close button over a scaling image, and the audio preloads the click
      fired — one <audio> per vocab clip, each dispatching load events. The
      blurs are gone, the preloads wait until the dialog has landed
      (useLevelProgressPage), and the entrance is two composite-only
      animations (App.css: dialog-backdrop-in / dialog-panel-in).
    */
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 dialog-backdrop-in"
      onClick={onClose}
    >
      {/*
        ── Modal shell ─────────────────────────────────────────────────────────
        flex-col + max-h-[90vh] on mobile so it never grows past the viewport.
        On sm+ we keep the familiar look with max-h-[85vh] just as a safety net.
      */}
      <div
        className="relative w-full max-w-[680px] bg-gray-900 border border-white/10
                   rounded-card shadow-xl overflow-hidden dialog-panel-in
                   flex flex-col max-h-[90vh] sm:max-h-[85vh]"
        onClick={(e) => e.stopPropagation()}
      >

        {/* ── Header image — flex-shrink-0 so it never gets squished ── */}
        <div className="relative h-52 w-full overflow-hidden flex-shrink-0">
          {preview.image ? (
            <img
              crossOrigin={imageCors(preview.image)}
              src={preview.image}
              alt={title}
              className="w-full h-full object-cover transition-transform duration-700 hover:scale-105"
            />
          ) : (
            // No picture anywhere yet (no preview image, comic page or cover):
            // the level colour and a listening icon, not a broken-image icon.
            <div
              className={`w-full h-full bg-gradient-to-br ${theme.progressGradient} opacity-60
                          flex items-center justify-center text-white/80`}
              aria-hidden
            >
              <IoHeadsetOutline size={64} />
            </div>
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-gray-900 via-gray-900/40 to-transparent" />
          <div className={`absolute top-0 left-0 right-0 h-1 bg-gradient-to-r ${theme.progressGradient}`} />
          <button
            onClick={onClose}
            className="absolute top-3 right-3 w-8 h-8 rounded-full bg-black/60
                       text-white/70 hover:text-white hover:bg-black/80 transition-colors
                       flex items-center justify-center text-sm leading-none"
            aria-label={t("storyModal.back")}
          >
            <IoClose size={18} aria-hidden />
          </button>
        </div>

        {/* ── Scrollable body — flex-1 + overflow-y-auto ── */}
        <div className="flex-1 overflow-y-auto px-6 pt-6 pb-2 space-y-4
                        [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">

          {/* Title + meta — earn-currency icons share the same line as
              difficulty/duration to keep this compact for the grammar dropdown below */}
          <div>
            <div className="flex items-center justify-between gap-2 mb-1">
              <p className="font-mono text-[12px] text-white/45 uppercase tracking-[0.08em]">
                {duration ? `${difficulty} · ${duration}` : difficulty}
              </p>
              <div className="flex items-center gap-3 shrink-0">
                <span className="text-xs font-semibold tabular-nums text-amber-300">
                  {t("xp.quizPays", { xp: scaled(economy, economy.quizXp.audio, level) })}
                </span>
                <span className="flex items-center gap-1 text-xs font-semibold text-amber-300">
                  <MilkIcon size={14} />+{scaled(economy, economy.listenMilk.first, level)}
                  <span className="sr-only">
                    {t("xp.glasses", { count: scaled(economy, economy.listenMilk.first, level) })}
                  </span>
                </span>
              </div>
            </div>
            <h2 className="text-2xl font-bold text-white leading-snug">
      {title}
    </h2>
          </div>

          {/* Description */}
          <p className="text-white/70 text-sm leading-relaxed">
      {description}
    </p>

          {/* Expandable details */}
          {hasDetails && (
          <div
            className={`overflow-hidden transition-all duration-500 ease-in-out ${
              showDetails ? "max-h-[500px] opacity-100" : "max-h-0 opacity-0"
            }`}
          >
            <div className="space-y-4 pt-1">

              {/* Grammar points — smaller text on mobile */}
              {safeGrammarPoints.length > 0 && (
              <div>
                <p className="font-mono text-[12px] text-white/60 uppercase tracking-[0.08em] mb-2">
                  {t("storyModal.grammarFocus")}
                </p>
                <div className="flex flex-col gap-2">
                  {safeGrammarPoints.map((point, i) => (
                    <div key={i} className="flex items-start gap-2">
                      <span className="mt-0.5 flex-shrink-0 w-4 h-4 sm:w-5 sm:h-5 rounded-full
                                       bg-white/10 text-white/80 text-[12px] sm:text-[12px]
                                       font-bold flex items-center justify-center border border-white/20">
                        {i + 1}
                      </span>
                      {/* text-xs on mobile, text-sm on sm+ */}
                      <p className="text-white/75 text-xs sm:text-sm leading-snug">{point}</p>
                    </div>
                  ))}
                </div>
              </div>
              )}

              {/* Tip — hidden on mobile, visible on sm+ */}
              {tip && (
              <div className="hidden sm:flex gap-3 bg-white/5 border border-white/10 rounded-tile p-4">
                <IoBulbOutline size={20} className="flex-shrink-0 text-white/70" aria-hidden />
                <p className="text-white/65 text-sm leading-relaxed">
                  <span className="text-white font-semibold">{t("storyModal.tip") + ": "}</span>
                  {tip}
                </p>
              </div>
              )}

            </div>
          </div>
          )}

          {/* Toggle, with the PDF beside it: on a phone a third button in the
              footer squeezed "Back" and "Start listening", and this line
              has room without adding height. */}
          {(hasDetails || onDownloadPdf || pdfNote) && (
          <div className="flex items-center justify-between gap-3">
            {hasDetails ? (
              <button
                onClick={() => setShowDetails((prev) => !prev)}
                className="py-2 text-xs font-medium text-white/35 hover:text-white/60
                           transition-colors flex items-center gap-1.5"
              >
                <IoChevronDown
                  size={14}
                  aria-hidden
                  className={`transition-transform duration-300 ${showDetails ? "rotate-180" : "rotate-0"}`}
                />
                {showDetails ? t("storyModal.hideDetails") : t("storyModal.grammarAndTips")}
              </button>
            ) : <span />}
            {onDownloadPdf && (
              <button
                onClick={handleDownloadPdf}
                disabled={pdfState === "working"}
                aria-label={t("storyModal.downloadPdfLabel")}
                title={t("storyModal.downloadPdfLabel")}
                aria-busy={pdfState === "working"}
                className="shrink-0 px-3 py-1.5 rounded-full border border-white/20 text-white/75
                           hover:text-white hover:border-white/40 transition-all text-xs font-medium
                           flex items-center gap-1.5 disabled:opacity-60 disabled:cursor-wait"
              >
                {pdfState === "working" ? (
                  <span className="w-3.5 h-3.5 rounded-full border-2 border-white/25 border-t-white animate-spin" aria-hidden />
                ) : (
                  <IoDownloadOutline size={14} aria-hidden />
                )}
                {pdfState === "working" ? t("storyModal.preparingPdf") : t("storyModal.downloadPdf")}
              </button>
            )}
            {!onDownloadPdf && pdfNote && (
              <span
                title={t(pdfNote === "signIn" ? "storyModal.pdfSignInHint" : "storyModal.pdfAfterQuizHint")}
                className="shrink-0 px-3 py-1.5 rounded-full border border-dashed border-white/15
                           text-white/45 text-xs font-medium flex items-center gap-1.5"
              >
                <IoLockClosedOutline size={13} aria-hidden />
                {t(pdfNote === "signIn" ? "storyModal.pdfSignIn" : "storyModal.pdfAfterQuiz")}
              </span>
            )}
          </div>
          )}
          {(pdfState === "locked" || pdfState === "failed") && (
            <p role="status" className="text-xs text-white/60 text-right -mt-2">
              {t(pdfState === "locked" ? "storyModal.pdfLocked" : "storyModal.pdfFailed")}
            </p>
          )}
        </div>

        {/* ── Action buttons — flex-shrink-0 keeps them ALWAYS visible ── */}
        <div className="flex-shrink-0 px-6 pb-6 pt-3 border-t border-white/5">
          <div className="flex gap-3">
            <button
              onClick={onClose}
              className="flex-1 py-3 rounded-[3px] border border-white/15 text-white/55
                         hover:text-white hover:border-white/30 transition-all text-sm font-medium"
            >
              {t("storyModal.back")}
            </button>
            <button
              onClick={onStart}
              className={`flex-1 py-3 rounded-[3px] bg-gradient-to-r ${theme.progressGradient}
                          text-white font-semibold text-sm
                          hover:opacity-90 active:scale-[0.98] transition-all`}
            >
              {startLabel ?? t("storyModal.startListening")}
            </button>
          </div>
        </div>

      </div>
    </div>
  );
};
