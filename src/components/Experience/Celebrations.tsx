// components/Experience/Celebrations.tsx
//
// The windows that are not tied to one page: a new level, a whole story done,
// a finished recording, and the one-time note that levels have changed. Mounted
// once in Layout. They come one at a time, and wait while the learner is
// listening or another window is open.
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { useExperience, useExperienceActions } from "../../context/ExperienceContext";
import { useAuth } from "../../context/AuthContext";
import { useLevelName } from "../../modules/experience/useLevelName";
import { playChime, playFanfare } from "../../utils/soundEffects";
import { levelPortraitUrl } from "../Penguin/portraits";
import { useUnlockNames } from "../../modules/experience/unlocks";
import Earned from "./Earned";
import PartyCard, { partyPrimary, partyQuiet, partySecondary } from "./PartyCard";

const LOOK_EVERY_MS = 600;

/** True once nothing else is on screen that a new window would cover. */
function useClearScreen(wanted: boolean): boolean {
  const [clear, setClear] = useState(false);
  useEffect(() => {
    if (!wanted) {
      setClear(false);
      return;
    }
    const timer = window.setInterval(() => {
      if (!document.querySelector('[role="dialog"][aria-modal="true"], [data-penguin-guide]')) {
        window.clearInterval(timer);
        setClear(true);
      }
    }, LOOK_EVERY_MS);
    return () => window.clearInterval(timer);
  }, [wanted]);
  return clear;
}

function LevelWindow({ level, onClose }: { level: number; onClose: () => void }) {
  const { t } = useTranslation();
  const { economy } = useExperience();
  const { user } = useAuth();
  const navigate = useNavigate();
  const levelName = useLevelName();
  const nameOf = useUnlockNames();
  useEffect(() => playFanfare(), []);
  const ids = economy.levels[level - 1]?.unlocks ?? [];
  const gifts = ids.map((id) => ({ id, ...nameOf(id) }));
  const clothes = gifts.some((g) => g.place === "wardrobe");
  const room = gifts.some((g) => g.place === "house");
  const go = (to: string, state?: object) => {
    onClose();
    navigate(to, { state });
  };
  return (
    <PartyCard
      eyebrow={t("xp.level.eyebrow", { n: level })}
      title={levelName(level)}
      onClose={onClose}
      hero={
        <img
          src={levelPortraitUrl(level)}
          alt=""
          className="mb-3 h-[128px] w-[128px] rounded-full border-[3px] border-ink bg-[#d8ebf6] object-cover shadow-[0_0_0_4px_#fff]"
        />
      }
    >
      <p className="m-0 mt-1.5 text-[15px] leading-relaxed text-ink">{t("xp.level.body")}</p>
      {gifts.length > 0 && (
        <div className="mt-3 rounded-[14px] border-2 border-ink bg-[#fff8e1] px-3 py-2.5">
          <p className="m-0 text-[13px] font-bold text-ink/70">{t("xp.level.opened")}</p>
          <p className="m-0 mt-0.5 text-[16px] font-extrabold text-ink">{gifts.map((g) => g.name).join(", ")}</p>
        </div>
      )}
      <div className="mt-3.5 flex flex-col gap-2">
        <button type="button" data-party-main onClick={onClose} className={partyPrimary}>
          {t("xp.level.ok")}
        </button>
        {user && clothes && (
          <button type="button" onClick={() => go("/dashboard", { openWardrobe: true })} className={partySecondary}>
            {t("xp.level.wear")}
          </button>
        )}
        {user && room && (
          <button type="button" onClick={() => go("/house")} className={partySecondary}>
            {t("xp.level.house")}
          </button>
        )}
      </div>
    </PartyCard>
  );
}

function MilkWindow({ kind, milk, onClose }: { kind: "set" | "recording"; milk: number; onClose: () => void }) {
  const { t } = useTranslation();
  useEffect(() => playFanfare(), []);
  return (
    <PartyCard title={t(`xp.${kind}Done.title`)} action={kind === "set" ? "dance" : "clap"} onClose={onClose}>
      <p className="m-0 mt-1.5 text-[15px] leading-relaxed text-ink">{t(`xp.${kind}Done.body`)}</p>
      <Earned milk={milk} />
      <div className="mt-3.5 flex flex-col">
        <button type="button" data-party-main onClick={onClose} className={partyPrimary}>
          {t("xp.level.ok")}
        </button>
      </div>
    </PartyCard>
  );
}

function LevelsNote({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const levelName = useLevelName();
  const { economy } = useExperience();
  const navigate = useNavigate();
  useEffect(() => playChime(), []);
  return (
    <PartyCard title={t("xp.note.title")} action="explain" onClose={onClose}>
      <p className="m-0 mt-2 text-[15px] leading-relaxed text-ink">
        {t("xp.note.body", { count: economy.levels.length, last: levelName(economy.levels.length) })}
      </p>
      <p className="m-0 mt-2 text-[15px] leading-relaxed text-ink">{t("xp.note.reset")}</p>
      <div className="mt-3.5 flex flex-col gap-1">
        <button type="button" data-party-main onClick={onClose} className={partyPrimary}>
          {t("xp.note.ok")}
        </button>
        <button
          type="button"
          onClick={() => {
            onClose();
            navigate("/dashboard");
          }}
          className={partyQuiet}
        >
          {t("xp.note.more")}
        </button>
      </div>
    </PartyCard>
  );
}

export default function Celebrations({ onPlayer }: { onPlayer: boolean }) {
  const { celebration, held, showLevelsNote } = useExperience();
  const { closeCelebration, closeLevelsNote } = useExperienceActions();
  // The note is for a calm page, not for someone who came to listen.
  const note = showLevelsNote && !onPlayer;
  const clear = useClearScreen((celebration !== null || note) && !held);
  // Once open a window stays, even though it is now itself a dialog on screen.
  if (!clear || held) return null;
  if (note) return <LevelsNote onClose={closeLevelsNote} />;
  if (!celebration) return null;
  return celebration.kind === "level" ? (
    <LevelWindow key={`l${celebration.level}`} level={celebration.level} onClose={closeCelebration} />
  ) : (
    <MilkWindow key={celebration.kind} kind={celebration.kind} milk={celebration.milk} onClose={closeCelebration} />
  );
}
