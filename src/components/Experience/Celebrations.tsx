// components/Experience/Celebrations.tsx
//
// The windows that are not tied to one page: a new level, a whole story done,
// a finished recording, and the one-time note that levels have changed. Mounted
// once in Layout. They come one at a time, and wait while the learner is
// listening or another window is open.
import { Suspense, lazy, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { useExperience, useExperienceActions } from "../../context/ExperienceContext";
import { useAuth } from "../../context/AuthContext";
import { usePenguin } from "../../context/PenguinContext";
import { getWardrobeItem } from "../../config/wardrobeCatalog";
import { useLevelName } from "../../modules/experience/useLevelName";
import { playChime, playFanfare } from "../../utils/soundEffects";
import { itemPictureUrl, levelPortraitUrl } from "../Penguin/portraits";
import { useUnlockNames } from "../../modules/experience/unlocks";
import Earned from "./Earned";
import PartyCard, { partyPrimary, partyQuiet, partySecondary } from "./PartyCard";

const XpSheet = lazy(() => import("./XpSheet"));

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

/**
 * A new level and what it gives. A present for the penguin is put on right
 * here, and the window says where it is kept: "you got a scarf" alone left
 * people looking for it.
 */
function LevelWindow({ level, onClose, onExplain }: { level: number; onClose: () => void; onExplain: () => void }) {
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
  const { look, wear } = usePenguin();
  const [worn, setWorn] = useState<"no" | "busy" | "yes">("no");
  const putOn = async () => {
    const next = { ...look };
    for (const g of gifts) {
      const item = getWardrobeItem(g.id);
      if (item) next[item.slot] = item.id;
    }
    setWorn("busy");
    const res = await wear(next);
    if (res.ok) setWorn("yes");
    // Not saved: the wardrobe shows the thing and says what is wrong.
    else go("/home/shop", { item: gifts.find((g) => g.place === "wardrobe")?.id });
  };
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
          <div className="mt-1 flex items-center justify-center gap-2">
            {gifts.map((g) => {
              const picture = itemPictureUrl(g.id);
              return picture && <img key={g.id} src={picture} alt="" className="h-14 w-14 object-contain" />;
            })}
            <p className="m-0 text-[16px] font-extrabold text-ink">{gifts.map((g) => g.name).join(", ")}</p>
          </div>
          <p role="status" className="m-0 mt-1 text-[13px] leading-snug text-ink/80">
            {!user
              ? t("xp.level.guest")
              : worn === "yes"
                ? t("xp.level.worn")
                : [clothes && t("xp.level.whereClothes"), room && t("xp.level.whereRoom")].filter(Boolean).join(" ")}
          </p>
        </div>
      )}
      <div className="mt-3.5 flex flex-col gap-2">
        {user && clothes && worn !== "yes" && (
          <button type="button" data-party-main disabled={worn === "busy"} onClick={putOn} className={partyPrimary}>
            {t("xp.level.wear")}
          </button>
        )}
        {user && clothes && worn === "yes" && (
          <button type="button" onClick={() => go("/home/shop")} className={partySecondary}>
            {t("xp.level.shop")}
          </button>
        )}
        {user && room && (
          <button type="button" onClick={() => go("/house")} className={partySecondary}>
            {t("xp.level.house")}
          </button>
        )}
        <button
          type="button"
          data-party-main={user && clothes && worn !== "yes" ? undefined : true}
          onClick={onClose}
          className={user && clothes && worn !== "yes" ? partySecondary : partyPrimary}
        >
          {t("xp.level.ok")}
        </button>
        <button type="button" onClick={onExplain} className={partyQuiet}>
          {t("profile.xp.open")}
        </button>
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

function LevelsNote({ onClose, onExplain }: { onClose: () => void; onExplain: () => void }) {
  const { t } = useTranslation();
  const levelName = useLevelName();
  const { economy } = useExperience();
  useEffect(() => playChime(), []);
  return (
    <PartyCard title={t("xp.note.title")} action="explain" onClose={onClose}>
      <p className="m-0 mt-2 text-[15px] leading-relaxed text-ink">{t("xp.note.what")}</p>
      <p className="m-0 mt-2 text-[15px] leading-relaxed text-ink">
        {t("xp.note.body", { count: economy.levels.length, last: levelName(economy.levels.length) })}
      </p>
      <p className="m-0 mt-2 text-[15px] leading-relaxed text-ink">{t("xp.note.reset")}</p>
      <div className="mt-3.5 flex flex-col gap-1">
        <button type="button" data-party-main onClick={onClose} className={partyPrimary}>
          {t("xp.note.ok")}
        </button>
        <button type="button" onClick={onExplain} className={partyQuiet}>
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
  // What XP is, asked for from one of the windows, which closes first.
  const [explaining, setExplaining] = useState(false);
  const explainAfter = (close: () => void) => () => {
    close();
    setExplaining(true);
  };
  if (explaining) {
    return (
      <Suspense fallback={null}>
        <XpSheet onClose={() => setExplaining(false)} />
      </Suspense>
    );
  }
  // Once open a window stays, even though it is now itself a dialog on screen.
  if (!clear || held) return null;
  if (note) return <LevelsNote onClose={closeLevelsNote} onExplain={explainAfter(closeLevelsNote)} />;
  if (!celebration) return null;
  return celebration.kind === "level" ? (
    <LevelWindow key={`l${celebration.level}`} level={celebration.level} onClose={closeCelebration} onExplain={explainAfter(closeCelebration)} />
  ) : (
    <MilkWindow key={celebration.kind} kind={celebration.kind} milk={celebration.milk} onClose={closeCelebration} />
  );
}
