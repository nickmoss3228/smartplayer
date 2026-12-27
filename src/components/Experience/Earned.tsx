// components/Experience/Earned.tsx: what was just earned, as two big numbers.
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { getPrefs } from "../../modules/settings/preferences";
import { MilkIcon } from "../ui/MilkIcon";

const COUNT_MS = 900;

/** Counts up from 0 once, unless motion is off. */
function useCountUp(target: number): number {
  const still =
    getPrefs().reduceMotion || Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
  const [n, setN] = useState(still ? target : 0);
  useEffect(() => {
    if (still) {
      setN(target);
      return;
    }
    let raf = 0;
    const began = performance.now();
    const step = (now: number) => {
      const p = Math.min(1, (now - began) / COUNT_MS);
      setN(Math.round(target * (1 - (1 - p) ** 3)));
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target, still]);
  return n;
}

export default function Earned({ xp = 0, milk = 0 }: { xp?: number; milk?: number }) {
  const { t, i18n } = useTranslation();
  const shown = useCountUp(xp);
  if (xp <= 0 && milk <= 0) return null;
  const tile = "flex flex-1 flex-col items-center gap-0.5 rounded-[14px] border-2 border-ink px-2 py-2.5";
  return (
    <div className="mt-3 flex gap-2">
      {xp > 0 && (
        <div className={`${tile} bg-[#fff3c9]`}>
          <b className="text-[26px] font-black leading-none tabular-nums text-ink" aria-hidden="true">
            +{shown.toLocaleString(i18n.language)}
          </b>
          <span className="sr-only">{`+${xp}`}</span>
          <span className="text-[13px] font-bold text-ink/75">XP</span>
        </div>
      )}
      {milk > 0 && (
        <div className={`${tile} bg-[#e8f3fa]`}>
          <b className="flex items-center gap-1 text-[26px] font-black leading-none tabular-nums text-ink">
            <MilkIcon size={26} className="text-ink" />+{milk}
          </b>
          <span className="text-[13px] font-bold text-ink/75">{t("xp.glasses", { count: milk })}</span>
        </div>
      )}
    </div>
  );
}
