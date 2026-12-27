// components/Experience/RecordPromo.tsx
//
// The nudge to record yourself: the practice that teaches most, and so pays
// most. Used in the finish window (paper) and the practice window (ink).
import { useTranslation } from "react-i18next";
import { IoMicOutline } from "react-icons/io5";

interface RecordPromoProps {
  /** XP for a sentence said aloud, as a multiple of hearing it. */
  times: number;
  /** Glasses for the whole recording; 0 once they are paid. */
  milk: number;
  recorded: number;
  total: number;
  onRecord: () => void;
  tone: "paper" | "ink";
}

export default function RecordPromo({ times, milk, recorded, total, onRecord, tone }: RecordPromoProps) {
  const { t, i18n } = useTranslation();
  const ink = tone === "ink";
  const started = recorded > 0 && recorded < total;
  return (
    <button
      type="button"
      onClick={onRecord}
      className={`flex w-full cursor-pointer items-center gap-3 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal ${
        ink
          ? "rounded-tile border border-[var(--xp-gold,#ffc42e)]/60 bg-[#ffc42e]/10 p-3 hover:border-[#ffc42e]"
          : "rounded-[14px] border-2 border-dashed border-ink bg-[#fff8e1] p-3 hover:bg-[#fff3c9]"
      }`}
    >
      <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-signal text-white">
        <IoMicOutline size={23} aria-hidden="true" />
      </span>
      <span className="flex min-w-0 flex-col gap-0.5">
        <span className={`text-[15px] font-extrabold leading-snug ${ink ? "text-panel-text" : "text-ink"}`}>
          {started ? t("xp.record.go_on") : t("xp.record.title")}
        </span>
        <span className={`text-[13px] leading-snug ${ink ? "text-panel-dim" : "text-ink/75"}`}>
          {started ? t("xp.record.progress", { done: recorded, total }) : t("xp.record.body")}{" "}
          <b className={ink ? "text-[#ffd45e]" : "text-ink"}>
            {t("xp.record.times", { times: times.toLocaleString(i18n.language) })}
            {milk > 0 && ` + ${t("xp.milk", { count: milk })}`}
          </b>
        </span>
      </span>
    </button>
  );
}
