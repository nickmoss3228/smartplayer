// components/Player/HelpModal/SosProgress.tsx
//
// The SOS window's rewards: a star for every sentence with a clip, gold once
// its clip was heard to the end, and the glass of milk that waits for all of
// them. `SosBurst` is the moment itself, over the play button.

import { useTranslation } from "react-i18next";
import { IoStar } from "react-icons/io5";
import type { PlayerSos } from "../../../types";
import { MilkIcon } from "../../ui/MilkIcon";
import SentenceBurst from "../../Experience/SentenceBurst";
import "../../Experience/experience.css";

interface Props {
  sos: PlayerSos;
  /** The sentences that have a clip. */
  clips: readonly number[];
  current: number;
}

export default function SosProgress({ sos, clips, current }: Props) {
  const { t } = useTranslation();
  const done = clips.filter((i) => sos.heard.includes(i)).length;
  const justPaid = sos.last !== null && sos.last.milk > 0;

  return (
    <div className="flex flex-col items-center gap-2.5 rounded-[14px] bg-[#fff8e1] px-3 py-3 text-ink">
      <div role="img" aria-label={t("helpModal.stars", { done, total: clips.length })} className="flex flex-wrap justify-center gap-1">
        {clips.map((i) => {
          const heard = sos.heard.includes(i);
          return (
            <span
              // Re-keyed as it turns gold, so the hop plays then.
              key={`${i}-${heard}`}
              className={`grid h-7 w-7 place-items-center rounded-full ${i === current ? "bg-white shadow-[0_0_0_2px_var(--color-ink)]" : ""} ${
                sos.last?.index === i && heard ? "xp-hop" : ""
              }`}
            >
              <IoStar size={18} className={heard ? "text-[#f2a900]" : "text-ink/20"} aria-hidden="true" />
            </span>
          );
        })}
      </div>
      <p key={sos.paid ? "paid" : "waiting"} role="status" className={`m-0 flex items-center gap-1.5 text-center text-[13px] font-semibold leading-snug ${justPaid ? "xp-hop" : ""}`}>
        {sos.milk > 0 && <MilkIcon size={20} className="shrink-0" aria-hidden="true" />}
        <span>
          {justPaid
            ? t("helpModal.milkNow", { milk: t("xp.milk", { count: sos.last!.milk }) })
            : sos.paid
              ? t("helpModal.milkPaid")
              : sos.milk > 0
                ? t("helpModal.milkWaits", { milk: t("xp.milk", { count: sos.milk }) })
                : t("helpModal.stars", { done, total: clips.length })}
        </span>
      </p>
    </div>
  );
}

/** The star that opens over the play button, and the XP that floats up from it. */
export function SosBurst({ last }: { last: PlayerSos["last"] }) {
  const { i18n } = useTranslation();
  if (!last || last.xp <= 0) return null;
  return (
    <span key={last.id} className="pointer-events-none absolute inset-0">
      <span className="absolute left-1/2 top-0 h-full">
        <SentenceBurst gold />
      </span>
      <span className="absolute bottom-full left-1/2 mb-1.5 -translate-x-1/2">
        <span className="xp-pop block whitespace-nowrap rounded-full bg-ink px-3 py-1 text-[15px] font-extrabold tabular-nums text-[var(--xp-gold)] shadow-[0_4px_12px_rgba(0,0,0,0.25)]">
          +{last.xp.toLocaleString(i18n.language)} XP
        </span>
      </span>
    </span>
  );
}
