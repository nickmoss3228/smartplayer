// components/Experience/PenguinVisits.tsx
//
// Now and then the penguin drops by, out of nowhere, says something kind and
// goes. In the player he comes after a handful of finished sentences (never
// over a window); on the calm pages, once in a while. A tap sends him off, and
// nothing under him stops working.

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import Mascot, { type MascotAction, type MascotExpression } from "../Mascot/Mascot";
import { usePenguin } from "../../context/PenguinContext";
import {
  VISIT_GAP_MS,
  nextPageVisitMs,
  nextPlayerVisit,
  pickLine,
  visitedAt,
  noteVisit,
} from "../../modules/experience/visits";
import "./experience.css";

const STAY_MS = 6000;
const LEAVE_MS = 260;

const MOVES: { action: MascotAction; expression: MascotExpression }[] = [
  { action: "wave", expression: "smiling" },
  { action: "clap", expression: "excited" },
  { action: "happy", expression: "smiling" },
  { action: "cheer", expression: "excited" },
];

interface Visit {
  line: string;
  side: "left" | "right";
  move: (typeof MOVES)[number];
}

type PenguinVisitsProps =
  | {
      place: "player";
      /** Changes with every finished sentence; 0 before the first. */
      heard: number;
      /** False while a window is open. */
      calm: boolean;
      /** The part can be recorded and has not been yet: he may suggest it. */
      canRecord: boolean;
    }
  | { place: "page" };

const windowOpen = () => document.querySelector('[role="dialog"][aria-modal="true"], [data-penguin-guide]') !== null;

export default function PenguinVisits(props: PenguinVisitsProps) {
  const { t } = useTranslation();
  const { look } = usePenguin();
  const [visit, setVisit] = useState<Visit | null>(null);
  const [leaving, setLeaving] = useState(false);
  const player = props.place === "player" ? props : null;

  const come = useCallback(
    (kind: "player" | "record" | "page") => {
      if (windowOpen()) return false;
      const lines = t(`xp.visit.${kind}`, { returnObjects: true }) as unknown;
      const line = Array.isArray(lines) ? pickLine(kind, lines as string[]) : null;
      if (!line) return false;
      noteVisit();
      setLeaving(false);
      setVisit({
        line,
        side: Math.random() < 0.5 ? "left" : "right",
        move: MOVES[Math.floor(Math.random() * MOVES.length)],
      });
      return true;
    },
    [t],
  );
  const leave = useCallback(() => setLeaving(true), []);

  // In the player: after so many sentences.
  const heard = player?.heard ?? 0;
  const calm = player?.calm ?? true;
  const canRecord = player?.canRecord ?? false;
  const target = useRef(nextPlayerVisit());
  const count = useRef(0);
  const lastHeard = useRef(heard);
  useEffect(() => {
    if (heard === lastHeard.current) return;
    lastHeard.current = heard;
    if (heard === 0) return;
    count.current += 1;
    if (count.current < target.current || !calm || Date.now() - visitedAt() < VISIT_GAP_MS.player) return;
    if (come(canRecord && Math.random() < 0.4 ? "record" : "player")) {
      count.current = 0;
      target.current = nextPlayerVisit();
    }
  }, [heard, calm, canRecord, come]);

  // On a page: some time after arriving, if he has not been lately.
  const onPage = props.place === "page";
  useEffect(() => {
    if (!onPage) return;
    let timer = 0;
    const plan = () => {
      timer = window.setTimeout(() => {
        if (document.visibilityState === "visible" && Date.now() - visitedAt() >= VISIT_GAP_MS.page) come("page");
        plan();
      }, nextPageVisitMs());
    };
    plan();
    return () => window.clearTimeout(timer);
  }, [onPage, come]);

  useEffect(() => {
    if (!visit) return;
    const timer = leaving
      ? window.setTimeout(() => setVisit(null), LEAVE_MS)
      : window.setTimeout(leave, STAY_MS);
    return () => window.clearTimeout(timer);
  }, [visit, leaving, leave]);

  // A window that opens takes the stage.
  useEffect(() => {
    if (!calm) setVisit(null);
  }, [calm]);

  if (!visit) return null;
  const left = visit.side === "left";
  return createPortal(
    <div
      className={`pointer-events-none fixed z-[45] flex max-w-[min(340px,calc(100vw-16px))] items-end gap-1 ${
        left ? "left-2" : "right-2 flex-row-reverse"
      } ${player ? "top-[84px] md:bottom-4 md:top-auto" : "bottom-[calc(88px+env(safe-area-inset-bottom))] md:bottom-4"}`}
    >
      <div className={leaving ? "visit-out" : left ? "visit-in-left" : "visit-in-right"}>
        <Mascot action={visit.move.action} expression={visit.move.expression} look={look} className="w-[104px] md:w-[132px]" />
      </div>
      <button
        type="button"
        role="status"
        onClick={leave}
        className={`pointer-events-auto mb-8 cursor-pointer rounded-[16px] border-2 border-ink bg-white px-3.5 py-2.5 text-left text-[14px] font-bold leading-snug text-ink shadow-lg ${
          left ? "rounded-bl-[4px]" : "rounded-br-[4px]"
        } ${leaving ? "visit-out" : "guide-pop"}`}
      >
        {visit.line}
      </button>
    </div>,
    document.body,
  );
}
