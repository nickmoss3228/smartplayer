import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { IoChevronBack, IoCheckmarkCircle } from "react-icons/io5";
import { CURRENCIES } from "../config/currencies";
import { useWallet } from "../context/WalletContext";
import { useVocabAudio } from "../components/Player/hooks/useVocabAudio";
import ReviewBoard from "../components/Review/ReviewBoard";
import { dueText } from "../components/Review/dueText";
import {
  fetchVocabReview,
  lookupVocabPlaces,
  submitVocabReview,
  type VocabReviewResult,
} from "../services/vocabProgressServices";
import { buttonPrimary, buttonSecondary } from "../components/ui/buttonStyles";
import { buildOptions, cardsFromPlaces, type ReviewCard, type ReviewResult } from "../modules/vocab/reviewSession";
import { useGuide } from "../components/PenguinGuide/useGuide";
import GuideButton from "../components/PenguinGuide/GuideButton";
import ReviewGuide from "../components/PenguinGuide/ReviewGuide";

type Phase =
  | { name: "loading" }
  | { name: "error" }
  | { name: "empty"; nextDueAt: string | null; tooFew: boolean }
  | { name: "session"; cards: ReviewCard[] }
  | { name: "sending"; results: ReviewResult[] }
  | { name: "sendError"; results: ReviewResult[] }
  | { name: "done"; result: VocabReviewResult };

const MilkIcon = CURRENCIES[0].icon;
const CreamIcon = CURRENCIES[1].icon;
const panel = "rounded-card border border-line bg-white p-4 sm:p-6";

const Review: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { setWalletDirect } = useWallet();
  const { playVocabWord } = useVocabAudio("review");
  const [phase, setPhase] = useState<Phase>({ name: "loading" });
  // The penguin's tour, once per device, when there is a word to point at.
  const guide = useGuide("review", phase.name === "session");

  useEffect(() => {
    let alive = true;
    (async () => {
      const token = localStorage.getItem("token");
      if (!token) {
        setPhase({ name: "error" });
        return;
      }
      try {
        const session = await fetchVocabReview(token);
        if (!alive) return;
        if (session.words.length === 0) {
          setPhase({ name: "empty", nextDueAt: session.nextDueAt, tooFew: false });
          return;
        }
        const keys = session.words.map((w) => w.word);
        const places = await lookupVocabPlaces(keys, token);
        if (!alive) return;
        // Words with no place are skipped; so are words with no second meaning to set beside them.
        const all = cardsFromPlaces(keys, places);
        const cards = all.filter((c) => buildOptions(c, all).length > 0);
        setPhase(
          cards.length === 0
            ? { name: "empty", nextDueAt: session.nextDueAt, tooFew: session.due > 0 }
            : { name: "session", cards },
        );
      } catch {
        if (alive) setPhase({ name: "error" });
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  const send = useCallback(
    async (results: ReviewResult[]) => {
      setPhase({ name: "sending", results });
      try {
        const token = localStorage.getItem("token") ?? "";
        const result = await submitVocabReview(token, results);
        if (result.wallet) setWalletDirect(result.wallet);
        setPhase({ name: "done", result });
      } catch {
        setPhase({ name: "sendError", results });
      }
    },
    [setWalletDirect],
  );

  const onFinish = useCallback(
    (results: ReviewResult[]) => {
      // Stopped before any answer: nothing to send.
      if (results.length === 0) navigate("/kopilka");
      else void send(results);
    },
    [navigate, send],
  );

  const header = (
    <div className="mb-4 flex items-center gap-2">
      <button
        type="button"
        onClick={() => navigate(-1)}
        aria-label={t("kopilka.back")}
        className="flex h-11 w-11 items-center justify-center rounded-full text-ink hover:bg-black/5"
      >
        <IoChevronBack size={22} />
      </button>
      <h1 className="m-0 text-2xl font-extrabold text-ink">{t("review.title")}</h1>
      {phase.name === "session" && (!guide.seen || guide.open) && (
        <span className="ml-auto">
          <GuideButton onClick={guide.show} label={t("guide.review.again")} />
        </span>
      )}
    </div>
  );

  const body = useMemo(() => {
    switch (phase.name) {
      case "loading":
        return <p className="m-0 text-[14px] text-dim">{t("review.loading")}</p>;
      case "error":
        return (
          <p role="alert" className="m-0 text-[14px] text-dim">
            {t("review.loadError")}
          </p>
        );
      case "sending":
        return <p className="m-0 text-[14px] text-dim">{t("review.sending")}</p>;
      case "sendError":
        return (
          <div role="alert">
            <p className="m-0 text-[14px] text-dim">{t("review.sendError")}</p>
            <button type="button" onClick={() => void send(phase.results)} className={`${buttonPrimary} mt-4 w-full sm:w-auto sm:px-8`}>
              {t("review.retry")}
            </button>
          </div>
        );
      case "empty": {
        const when = dueText(t, phase.nextDueAt);
        return (
          <div>
            <p className="m-0 text-lg font-extrabold text-ink">{t("review.emptyTitle")}</p>
            <p className="m-0 mt-1.5 text-[14px] text-dim">
              {phase.tooFew ? t("review.tooFew") : when ? t("review.emptyNext", { when }) : t("review.emptyNone")}
            </p>
            <Link to="/kopilka" className={`${buttonSecondary} mt-4 w-full sm:w-auto sm:px-8`}>
              {t("review.toKopilka")}
            </Link>
          </div>
        );
      }
      case "done": {
        const { result } = phase;
        const when = dueText(t, result.nextDueAt);
        return (
          <div>
            <p className="m-0 flex items-center gap-2 text-xl font-extrabold text-ink">
              <IoCheckmarkCircle size={24} className="text-green-500" aria-hidden="true" />
              {t("review.resultTitle")}
            </p>
            <ul className="m-0 mt-4 flex list-none flex-col gap-2 p-0 text-[15px] text-ink">
              <li>{t("review.reviewed", { count: result.reviewed })}</li>
              {result.milk > 0 && (
                <li className="flex items-center gap-1.5 font-bold">
                  <MilkIcon size={18} className={CURRENCIES[0].textClasses} aria-hidden="true" />
                  {t("review.milk", { count: result.milk })}
                </li>
              )}
              {result.cream > 0 && (
                <li className="flex items-center gap-1.5 font-bold">
                  <CreamIcon size={18} className={CURRENCIES[1].textClasses} aria-hidden="true" />
                  {t("review.cream", { count: result.cream })}
                </li>
              )}
              <li>{t("review.mastered", { count: result.mastered })}</li>
              <li className="text-dim">{when ? t("review.nextDue", { when }) : t("review.nextNone")}</li>
            </ul>
            <div className="mt-5 flex flex-col gap-2 sm:flex-row">
              {result.due > 0 && (
                <button type="button" onClick={() => navigate(0)} className={`${buttonPrimary} w-full sm:w-auto sm:px-8`}>
                  {t("review.again", { count: result.due })}
                </button>
              )}
              <Link to="/kopilka" className={`${buttonSecondary} w-full sm:w-auto sm:px-8`}>
                {t("review.toKopilka")}
              </Link>
            </div>
          </div>
        );
      }
      default:
        return null;
    }
  }, [phase, t, send, navigate]);

  return (
    <div className="min-h-screen bg-room px-3 pb-10 pt-20 sm:px-6">
      <div className={`mx-auto flex max-w-2xl flex-col ${phase.name === "session" ? "h-[calc(100dvh-6rem)]" : ""}`}>
        {header}
        {phase.name === "session" ? (
          <ReviewBoard cards={phase.cards} onPlay={playVocabWord} onFinish={onFinish} />
        ) : (
          <div className={panel}>{body}</div>
        )}
      </div>
      {guide.open && phase.name === "session" && <ReviewGuide onClose={guide.close} />}
    </div>
  );
};

export default Review;
