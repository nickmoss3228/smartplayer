// components/Experience/XpBar.tsx
//
// The level bar under the player's controls: the penguin and the learner's
// level on the left, the next level on the right, XP in between. XP from a
// finished sentence pops up over that sentence on the progress bar and flies
// in here; the bar grows as it lands. A word's +1 pops over the bar itself.

import { Suspense, lazy, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { IoInformationCircleOutline } from "react-icons/io5";
import { useExperience, type Gain } from "../../context/ExperienceContext";
import { levelInfo } from "../../modules/experience/math";
import { useLevelName } from "../../modules/experience/useLevelName";
import { getPrefs } from "../../modules/settings/preferences";
import { levelPortraitUrl } from "../Penguin/portraits";
import "./experience.css";

const XpSheet = lazy(() => import("./XpSheet"));

const FLIGHT_MS = 1250;
const POP_MS = 1000;
/** How long the full bar stands before the next level's empty one. */
const LEVEL_MS = 700;

interface Flight {
  id: number;
  xp: number;
  gold: boolean;
  x: number;
  y: number;
  dx: number;
  dy: number;
}

const wantsLessMotion = () =>
  getPrefs().reduceMotion || Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);

/** The progress bar on screen: the phone and desktop layouts each have one, one of them hidden. */
const visibleOrigin = (): DOMRect | null => {
  for (const el of document.querySelectorAll("[data-milk-origin]")) {
    const rect = el.getBoundingClientRect();
    if (rect.width > 0) return rect;
  }
  return null;
};

interface XpBarProps {
  /** Sentence starts and the length of the audio, to find where on the bar the XP was earned. */
  markers: readonly number[];
  duration: number;
  /** The tour's name for this copy of the bar (PlayerGuide). */
  guide?: string;
  className?: string;
  /** Tapping the bar says what XP is (XpSheet). */
  explains?: boolean;
}

export default function XpBar({ markers, duration, guide, className = "", explains = false }: XpBarProps) {
  const { t, i18n } = useTranslation();
  const { economy, xp, gain } = useExperience();
  const levelName = useLevelName();
  const [explaining, setExplaining] = useState(false);

  const barRef = useRef<HTMLDivElement>(null);
  const seen = useRef<number | null>(gain?.id ?? null);
  const timers = useRef(new Set<number>());

  // XP already counted whose chip is still in the air.
  const [inAir, setInAir] = useState(0);
  const [flights, setFlights] = useState<Flight[]>([]);
  const [pops, setPops] = useState<{ id: number; xp: number }[]>([]);
  const [landings, setLandings] = useState(0);

  const place = useRef({ markers, duration });
  place.current = { markers, duration };

  // Before paint, so the total never jumps ahead of its chip.
  useLayoutEffect(() => {
    if (!gain || gain.id === seen.current) return;
    seen.current = gain.id;
    if (gain.xp <= 0) return;
    const bar = barRef.current?.getBoundingClientRect();
    // The other layout's bar (phone or desktop) is hidden and shows nothing.
    if (!bar || bar.width === 0) return;
    const after = (ms: number, run: () => void) => {
      const timer = window.setTimeout(() => {
        timers.current.delete(timer);
        run();
      }, ms);
      timers.current.add(timer);
    };
    const { id, xp: earned } = gain as Gain;
    const from = gain.sentence === undefined || wantsLessMotion() ? null : visibleOrigin();
    if (!from) {
      setPops((list) => [...list, { id, xp: earned }]);
      setLandings((n) => n + 1);
      after(POP_MS, () => setPops((list) => list.filter((p) => p.id !== id)));
      return;
    }
    const { markers: starts, duration: length } = place.current;
    const start = starts[gain.sentence!] ?? 0;
    const end = starts[gain.sentence! + 1] ?? length;
    const middle = length > 0 ? Math.min(0.92, Math.max(0.08, (start + end) / 2 / length)) : 0.5;
    const x = from.left + from.width * middle;
    const y = from.top;
    const target = levelInfo(economy, (xp ?? 0)).progress;
    setInAir((n) => n + earned);
    setFlights((list) => [
      ...list,
      {
        id,
        xp: earned,
        gold: gain.kind === "recording" || earned >= 20,
        x,
        y,
        dx: bar.left + bar.width * Math.max(0.03, target) - x,
        dy: bar.top + bar.height / 2 - y,
      },
    ]);
    after(FLIGHT_MS, () => {
      setInAir((n) => n - earned);
      setFlights((list) => list.filter((f) => f.id !== id));
      setLandings((n) => n + 1);
    });
  }, [gain, economy, xp]);

  useEffect(() => {
    const pending = timers.current;
    return () => {
      pending.forEach((timer) => window.clearTimeout(timer));
      pending.clear();
    };
  }, []);

  const info = levelInfo(economy, Math.max(0, (xp ?? 0) - inAir));

  // A new level: the bar fills to the end first, then starts over.
  const [shown, setShown] = useState({ level: info.level, reset: false });
  const filling = info.level > shown.level;
  useEffect(() => {
    if (info.level === shown.level) return;
    if (info.level < shown.level || xp === null) {
      setShown({ level: info.level, reset: true });
      return;
    }
    const timer = window.setTimeout(() => setShown({ level: info.level, reset: true }), LEVEL_MS);
    return () => window.clearTimeout(timer);
  }, [info.level, shown.level, xp]);
  useEffect(() => {
    if (!shown.reset) return;
    const frame = requestAnimationFrame(() => setShown((s) => ({ ...s, reset: false })));
    return () => cancelAnimationFrame(frame);
  }, [shown.reset]);

  const level = shown.level;
  const fill = filling ? 1 : shown.reset ? 0 : info.progress;
  const number = (n: number) => n.toLocaleString(i18n.language);
  const label = info.isMax
    ? t("xp.barMax", { n: level, name: levelName(level) })
    : t("xp.barLabel", { n: level, name: levelName(level), left: number(info.needed - info.into) });

  return (
    <div
      data-guide={guide}
      role="group"
      aria-label={label}
      title={label}
      className={`relative flex items-center gap-2.5 text-left ${xp === null ? "opacity-60" : ""} ${className}`}
    >
      <span key={`p${landings}`} className={`relative shrink-0 ${landings > 0 ? "xp-hop" : ""}`}>
        <img
          src={levelPortraitUrl(level)}
          alt=""
          width={42}
          height={42}
          draggable={false}
          className="h-[42px] w-[42px] rounded-full border-2 border-white bg-[#d8ebf6] object-cover"
        />
        <span className="absolute -bottom-1 -right-1.5 grid h-[22px] min-w-[22px] place-items-center rounded-full border-2 border-white bg-ink px-1 text-[12px] font-extrabold tabular-nums leading-none text-white">
          {level}
        </span>
      </span>

      <div className="min-w-0 flex-1">
        <div className="mb-1 flex items-baseline justify-between gap-2 text-[12px] font-semibold leading-none text-white">
          <span className="flex min-w-0 items-center gap-1">
            <span className="truncate">{levelName(level)}</span>
            {explains && <IoInformationCircleOutline size={15} aria-hidden="true" className="-my-0.5 shrink-0 opacity-80" />}
          </span>
          <span className="shrink-0 tabular-nums">
            {info.isMax ? `${number((xp ?? 0) - inAir)} XP` : `${number(info.into)} / ${number(info.needed)} XP`}
          </span>
        </div>
        <div ref={barRef} className="relative h-3 rounded-full bg-black/30">
          <div className="absolute inset-0 overflow-hidden rounded-full">
            <div
              className={`xp-fill h-full w-full origin-left rounded-full bg-[linear-gradient(to_bottom,#ffd75a,#f7b111)] ${shown.reset ? "is-reset" : ""}`}
              style={{ transform: `scaleX(${fill})` }}
            />
            {landings > 0 && (
              <span key={`s${landings}`} className="xp-shine absolute inset-y-0 left-0 w-1/4 bg-white/50 blur-[3px]" />
            )}
          </div>
          {pops.map((p) => (
            <span
              key={p.id}
              className="xp-pop absolute bottom-full mb-1 -translate-x-1/2 rounded-full bg-ink px-2 py-0.5 text-[12px] font-extrabold tabular-nums text-white"
              style={{ left: `${Math.min(92, Math.max(8, info.progress * 100))}%` }}
            >
              +{number(p.xp)}
            </span>
          ))}
        </div>
      </div>

      {!info.isMax && (
        <span
          className="grid h-[34px] w-[34px] shrink-0 place-items-center rounded-full bg-white/20 text-[14px] font-extrabold tabular-nums text-white"
          aria-hidden="true"
        >
          {level + 1}
        </span>
      )}

      {/* On <body>: the player's panel clips its overflow. Under the sheets (z-50). */}
      {flights.length > 0 &&
        createPortal(
          <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-40 overflow-hidden">
            {flights.map((f) => (
              <span
                key={f.id}
                className="xp-fly-x absolute"
                style={
                  {
                    left: f.x,
                    top: f.y,
                    "--xp-dx": `${f.dx}px`,
                    "--xp-dy": `${f.dy}px`,
                    "--xp-ms": `${FLIGHT_MS}ms`,
                  } as React.CSSProperties
                }
              >
                <span className="xp-fly-y block">
                  {/* Centred on the point by a box of no size. */}
                  <span className="grid h-0 w-0 place-items-center">
                    <span
                      className={`xp-fly-chip whitespace-nowrap rounded-full bg-ink px-3 py-1 text-[16px] font-extrabold tabular-nums shadow-[0_4px_12px_rgba(0,0,0,0.3)] ${
                        f.gold ? "text-[var(--xp-gold)]" : "text-white"
                      }`}
                    >
                      +{number(f.xp)} XP
                    </span>
                  </span>
                </span>
              </span>
            ))}
          </div>,
          document.body,
        )}

      {explains && (
        <button
          type="button"
          onClick={() => setExplaining(true)}
          aria-haspopup="dialog"
          aria-label={t("profile.xp.open")}
          className="absolute -inset-1.5 cursor-pointer rounded-[14px] border-0 bg-transparent transition-colors hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-white"
        />
      )}
      {explaining && (
        <Suspense fallback={null}>
          <XpSheet onClose={() => setExplaining(false)} />
        </Suspense>
      )}
    </div>
  );
}
