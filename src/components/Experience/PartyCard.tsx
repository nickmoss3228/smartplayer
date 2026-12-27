// components/Experience/PartyCard.tsx
//
// The shell of every "well done" window: the comic-book card of the new-badge
// window (BadgePop) with rays behind the penguin, who cheers. What was earned
// and what to do next go inside.

import { useEffect, useId, useRef } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { IoClose } from "react-icons/io5";
import Mascot, { type MascotAction } from "../Mascot/Mascot";
import { usePenguin } from "../../context/PenguinContext";
import { useBackLayer } from "../../hooks/useBackNav";

interface PartyCardProps {
  eyebrow?: string;
  title: string;
  onClose: () => void;
  action?: MascotAction;
  /** Shown in place of the penguin, e.g. a level's avatar. */
  hero?: React.ReactNode;
  children: React.ReactNode;
}

export const partyPrimary =
  "flex min-h-[52px] w-full cursor-pointer flex-col items-center justify-center rounded-[14px] border-2 border-ink bg-ink px-4 py-2 text-[16px] font-extrabold leading-tight text-white transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal";
export const partySecondary =
  "flex min-h-[48px] w-full cursor-pointer flex-col items-center justify-center rounded-[14px] border-2 border-ink bg-white px-4 py-2 text-[15px] font-extrabold leading-tight text-ink transition-colors hover:bg-black/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal";
export const partyQuiet =
  "min-h-11 cursor-pointer self-center px-4 text-[14px] font-semibold text-dim transition-colors hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal";

export default function PartyCard({ eyebrow, title, onClose, action = "cheer", hero, children }: PartyCardProps) {
  const { t } = useTranslation();
  const { look } = usePenguin();
  const titleId = useId();
  const cardRef = useRef<HTMLDivElement>(null);
  useBackLayer(true, onClose);

  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    // The main button, so Enter does the obvious thing.
    cardRef.current?.querySelector<HTMLElement>("[data-party-main]")?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeRef.current();
      // The player listens for the space bar and arrows behind this window.
      if (["Space", "ArrowRight", "KeyR"].includes(e.code)) e.stopPropagation();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  return createPortal(
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-3 sm:p-4">
      <div className="absolute inset-0 bg-[rgba(10,12,14,0.66)] dialog-backdrop-in" onClick={onClose} />
      <div
        ref={cardRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="guide-pop relative flex max-h-full w-full max-w-[400px] flex-col overflow-hidden rounded-[24px] border-[3px] border-ink bg-white text-center"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label={t("xp.close")}
          className="absolute right-1.5 top-1.5 z-10 grid h-11 w-11 cursor-pointer place-items-center rounded-full text-ink/60 hover:text-ink focus-visible:outline-2 focus-visible:outline-signal"
        >
          <IoClose size={22} />
        </button>
        <div className="min-h-0 overflow-y-auto">
          <div className="relative h-[172px] overflow-hidden">
            <span
              aria-hidden="true"
              className="absolute -inset-[140px]"
              style={{ background: "repeating-conic-gradient(#ffc42e 0 9deg, #ffe169 9deg 18deg)" }}
            />
            <div className="absolute inset-x-0 bottom-0 flex justify-center">
              {hero ?? <Mascot action={action} expression="excited" look={look} className="w-[126px]" />}
            </div>
          </div>
          <div className="border-t-[3px] border-ink px-4 pb-3 pt-4">
            {eyebrow && <p className="m-0 text-[12px] font-extrabold uppercase tracking-[0.12em] text-dim">{eyebrow}</p>}
            <h2 id={titleId} className="m-0 mt-0.5 text-balance text-[25px] font-black leading-tight text-ink">
              {title}
            </h2>
            {children}
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
