// components/Experience/FinishWindow.tsx
//
// Every sentence of the part has been heard: what it earned, and what earns
// more. It comes before the practice window, which used to open by itself here.
import { useTranslation } from "react-i18next";
import { useEffect } from "react";
import type { FinishedListen } from "../../modules/experience/usePartListening";
import { playFanfare } from "../../utils/soundEffects";
import Earned from "./Earned";
import PartyCard, { partyPrimary, partyQuiet, partySecondary } from "./PartyCard";

interface FinishWindowProps {
  part: number;
  finished: FinishedListen;
  /** A guest's milk waits for an account. */
  guest: boolean;
  /** The part's quiz: what it still pays, or null when there is none or it is passed. */
  quiz: { xp: number; milk: number } | null;
  /** Milk for one more full listen; 0 when there is none to earn. */
  againMilk: number;
  hasPractice: boolean;
  /** Set when every sentence is recorded and only listening back is left. */
  replayMilk: number | null;
  recordPromo?: React.ReactNode;
  onQuiz: () => void;
  onAgain: () => void;
  onReplay: () => void;
  onPractice: () => void;
  onClose: () => void;
}

export default function FinishWindow({
  part,
  finished,
  guest,
  quiz,
  againMilk,
  hasPractice,
  replayMilk,
  recordPromo,
  onQuiz,
  onAgain,
  onReplay,
  onPractice,
  onClose,
}: FinishWindowProps) {
  const { t } = useTranslation();
  useEffect(() => playFanfare(), []);

  const reward = (xp: number, milk: number) =>
    [xp > 0 ? `+${xp} XP` : "", milk > 0 ? t("xp.milk", { count: milk }) : ""].filter(Boolean).join(" + ");
  const sub = "mt-0.5 text-[13px] font-semibold opacity-80";
  const title =
    finished.listen === 1 ? t("xp.finish.first") : finished.listen === 2 ? t("xp.finish.second") : t("xp.finish.again");

  // One main button: listening back when that is all that is left, else the quiz.
  const main = replayMilk !== null ? "replay" : quiz ? "quiz" : hasPractice ? "practice" : "again";

  return (
    <PartyCard eyebrow={t("xp.finish.eyebrow", { n: part })} title={title} onClose={onClose}>
      <Earned xp={finished.xp} milk={finished.milk} />
      {guest && finished.milk > 0 && (
        <p className="m-0 mt-2 text-[13px] leading-snug text-ink/70">{t("xp.finish.guestMilk")}</p>
      )}

      <div className="mt-3.5 flex flex-col gap-2">
        {main === "replay" && (
          <button type="button" data-party-main onClick={onReplay} className={partyPrimary}>
            {t("xp.finish.replay")}
            {!!replayMilk && <span className={sub}>+{t("xp.milk", { count: replayMilk })}</span>}
          </button>
        )}
        {quiz && (
          <button
            type="button"
            {...(main === "quiz" ? { "data-party-main": true } : {})}
            onClick={onQuiz}
            className={main === "quiz" ? partyPrimary : partySecondary}
          >
            {t("xp.finish.quiz")}
            {reward(quiz.xp, quiz.milk) && (
              <span className={sub}>
                {quiz.milk > 0
                  ? t("xp.finish.quizReward", { reward: reward(quiz.xp, quiz.milk) })
                  : reward(quiz.xp, 0)}
              </span>
            )}
          </button>
        )}
        {main === "practice" && (
          <button type="button" data-party-main onClick={onPractice} className={partyPrimary}>
            {t("practice.button")}
          </button>
        )}
        <button
          type="button"
          {...(main === "again" ? { "data-party-main": true } : {})}
          onClick={onAgain}
          className={partySecondary}
        >
          {t("xp.finish.listenAgain")}
          {againMilk > 0 && <span className={sub}>{t("xp.finish.againMilk", { milk: t("xp.milk", { count: againMilk }) })}</span>}
        </button>
        {recordPromo}
        {hasPractice && main !== "practice" ? (
          <button type="button" onClick={onPractice} className={partyQuiet}>
            {t("xp.finish.allPractice")}
          </button>
        ) : (
          <button type="button" onClick={onClose} className={partyQuiet}>
            {t("xp.later")}
          </button>
        )}
      </div>
    </PartyCard>
  );
}
