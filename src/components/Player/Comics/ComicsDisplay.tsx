import React, { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { IoExpandOutline } from "react-icons/io5";
import { ComicsModal } from "./ComicsModal";
import { imageCors } from "../../../services/preload";

// ─── Preview card ─────────────────────────────────────────────────────────────
interface ComicsDisplayProps {
  /** Kept so existing callers compile; neither selects the page any more. */
  storyIndex?: number;
  difficulty?: string;
  title?: string;
  /** card: the phone's frame. banner: the desktop column's, left out when there is no page. */
  variant?: "card" | "banner";
  /**
   * The page to show, already resolved by modules/story/resolveStory.ts.
   *
   * This component used to fall back to comicsData’s manifest when no src was
   * given, but that manifest is keyed by DIFFICULTY alone, so it always
   * returned the level’s built-in character’s pages — any second story on the
   * same level silently displayed the wrong artwork. Resolution now happens in
   * one place that knows which story owns those pages.
   */
  src?: string | null;
}

export const ComicsDisplay: React.FC<ComicsDisplayProps> = ({
  title,
  src,
  variant = "card",
}) => {
  const [open, setOpen] = useState(false);
  // More of the page below the frame's edge: a shade there says so.
  const frameRef = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState(false);
  // Our own thin mark of the place in the page: the browser's bar covered a strip of the drawing.
  const thumbRef = useRef<HTMLSpanElement>(null);
  const look = useCallback(() => {
    const el = frameRef.current;
    if (!el) return;
    setMore(el.scrollHeight - el.scrollTop - el.clientHeight > 8);
    const thumb = thumbRef.current;
    if (!thumb) return;
    const share = el.scrollHeight > 0 ? el.clientHeight / el.scrollHeight : 1;
    thumb.style.display = share < 0.98 ? "block" : "none";
    thumb.style.height = `${share * 100}%`;
    thumb.style.transform = `translateY(${el.clientHeight > 0 ? (el.scrollTop / el.clientHeight) * 100 : 0}%)`;
  }, []);
  useEffect(() => {
    // Another part's page starts from its top.
    frameRef.current?.scrollTo({ top: 0 });
  }, [src]);
  const { t } = useTranslation();

  const handleOpen = useCallback(() => setOpen(true), []);
  const handleClose = useCallback(() => setOpen(false), []);

  // ── empty-state ────────────────────────────────────────────────
  if (!src) {
    // The desktop column simply leaves the banner out when there is no page.
    if (variant === "banner") return null;
    return (
      <div
        className="w-[70%] max-w-[280px] aspect-square mx-auto rounded-[24px]
                      bg-white/10 border border-white/15 flex items-center justify-center"
      >
        <span
          className="text-white/40 text-[12px] uppercase tracking-[0.08em] font-mono"
        >
          Comics
        </span>
      </div>
    );
  }

  // The page is as wide as its frame and scrolls inside it, so the whole comic
  // can be read here; the button opens it full screen, where it zooms.
  return (
    <>
      <div className="relative h-full w-full overflow-hidden rounded-[24px] border border-white/15 bg-white/10">
        <div
          ref={frameRef}
          onScroll={look}
          tabIndex={0}
          role="group"
          aria-label={title ? `${t("player.aria.comic")}: ${title}` : t("player.aria.comic")}
          className="h-full w-full overflow-y-auto overscroll-y-contain [scrollbar-width:none] focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-signal"
        >
          <img
            crossOrigin={imageCors(src)}
            src={src}
            alt={title ?? ""}
            draggable={false}
            onLoad={look}
            className="block h-auto min-h-full w-full select-none object-cover object-top"
          />
        </div>
        <span
          aria-hidden="true"
          className={`pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/45 to-transparent transition-opacity duration-300 ${more ? "opacity-100" : "opacity-0"}`}
        />
        <span aria-hidden="true" className="pointer-events-none absolute bottom-5 right-1.5 top-5 w-1">
          <span ref={thumbRef} className="hidden w-full rounded-full bg-white/85 shadow-[0_0_3px_rgba(0,0,0,0.6)]" />
        </span>
        <button
          type="button"
          onClick={handleOpen}
          aria-label={t("player.wholeComic")}
          className="absolute bottom-2 right-2 inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center gap-1.5 rounded-[3px] bg-black/75 px-3 text-[13px] font-semibold text-white transition-colors hover:bg-black focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal"
        >
          <IoExpandOutline size={17} aria-hidden="true" />
          {variant === "banner" && t("player.wholeComic")}
        </button>
      </div>
      {open && <ComicsModal src={src} title={title} onClose={handleClose} />}
    </>
  );
};

export default ComicsDisplay;
