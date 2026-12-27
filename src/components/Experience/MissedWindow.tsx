// components/Experience/MissedWindow.tsx
//
// The end of the part with some sentences skipped: which ones, and a button
// that plays just those. The milk is for the whole part.
import { useTranslation } from "react-i18next";
import { sentenceList } from "../../modules/experience/sentenceList";
import PartyCard, { partyPrimary, partyQuiet } from "./PartyCard";

interface MissedWindowProps {
  part: number;
  missed: number[];
  /** Milk waiting for the whole part; 0 when it was already paid. */
  milk: number;
  onPlayMissed: () => void;
  onClose: () => void;
}

export default function MissedWindow({ part, missed, milk, onPlayMissed, onClose }: MissedWindowProps) {
  const { t } = useTranslation();
  return (
    <PartyCard eyebrow={t("xp.finish.eyebrow", { n: part })} title={t("xp.missed.title")} action="plead" onClose={onClose}>
      <p className="m-0 mt-2 text-[15px] leading-relaxed text-ink">
        {t("xp.missed.body", { count: missed.length, list: sentenceList(missed) })}{" "}
        {milk > 0 && t("xp.missed.milk", { milk: t("xp.milk", { count: milk }) })}
      </p>
      <div className="mt-3.5 flex flex-col gap-2">
        <button type="button" data-party-main onClick={onPlayMissed} className={partyPrimary}>
          {t("xp.missed.play", { count: missed.length })}
        </button>
        <button type="button" onClick={onClose} className={partyQuiet}>
          {t("xp.later")}
        </button>
      </div>
    </PartyCard>
  );
}
