// components/Experience/RewardToast.tsx
//
// What a quiz has just paid, at the top of the screen. Sentences and words show
// theirs on the level bar, and bigger things have windows of their own.
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useExperience, type Gain } from "../../context/ExperienceContext";
import { MilkIcon } from "../ui/MilkIcon";

const STAY_MS = 3800;

export default function RewardToast() {
  const { t, i18n } = useTranslation();
  const { gain } = useExperience();
  const [shown, setShown] = useState<Gain | null>(null);

  useEffect(() => {
    if (!gain || gain.kind !== "quiz") return;
    setShown(gain);
    const timer = window.setTimeout(() => setShown(null), STAY_MS);
    return () => window.clearTimeout(timer);
  }, [gain]);

  if (!shown) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 top-4 z-[1000] flex justify-center px-4">
      <button
        key={shown.id}
        type="button"
        role="status"
        onClick={() => setShown(null)}
        className="bonus-toast-in pointer-events-auto flex cursor-pointer items-center gap-3 rounded-full border-2 border-ink bg-white px-5 py-2.5 text-[18px] font-black tabular-nums text-ink shadow-lg motion-reduce:animate-none"
      >
        {shown.xp > 0 && <span>+{shown.xp.toLocaleString(i18n.language)} XP</span>}
        {shown.milk > 0 && (
          <span className="inline-flex items-center gap-1">
            <MilkIcon size={20} aria-hidden="true" />+{shown.milk}
            <span className="sr-only">{t("xp.glasses", { count: shown.milk })}</span>
          </span>
        )}
      </button>
    </div>
  );
}
