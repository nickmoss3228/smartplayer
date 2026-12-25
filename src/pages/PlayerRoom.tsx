// pages/PlayerRoom.tsx — read-only visit to another player's Dream School.
//
// Kept at the same route and filename so existing links from the players list
// keep working; it renders the new isometric campus instead of the dollhouse.
//
// Read-only in the literal sense: SchoolCanvas is given interactive={false},
// which makes the people ignore taps and the chalkboard ignore them too. Pan
// and zoom stay on, because looking around IS the visit. What is deliberately
// missing is their vocabulary — the bubbles fall back to generic chatter, since
// which words somebody has learned is theirs, not a thing to browse.

import { lazy, Suspense } from "react";
import { useTranslation } from "react-i18next";
import { useParams } from "react-router-dom";
import { useGoBack } from "../hooks/useBackNav";
import { IoChevronBack } from "react-icons/io5";
import { ClockBadge } from "../modules/school/ClockBadge";
import { usePhraseBook } from "../modules/school/phraseBook";
import { usePlayerSchool } from "../modules/players/usePlayerSchool";
import { buildableRooms, stageFor } from "../config/schoolCatalog";

const SchoolCanvas = lazy(() =>
  import("../modules/school/SchoolCanvas").then((m) => ({ default: m.SchoolCanvas })),
);

const PlayerRoom = () => {
  const { t } = useTranslation();
  const goBack = useGoBack();
  const { userId } = useParams<{ userId: string }>();
  const { school, character, nickname, loading, error } = usePlayerSchool(userId);
  // Their school, but it talks in YOUR language.
  const phrases = usePhraseBook();

  if (loading) {
    return (
      <div className="flex justify-center items-center min-h-dvh pt-14">
        <div className="animate-spin rounded-full h-16 w-16 border-b-2 border-gray-900" />
      </div>
    );
  }

  if (error || !school) {
    return (
      <div className="flex justify-center items-center min-h-dvh pt-14 px-6 text-center text-black/50">
        {t("players.roomLoadFailed")}
      </div>
    );
  }

  const stage = stageFor(school.ownedRoomIds, school.levelFloor);
  // How far along THEIR campus is, not yours — the total is the size of the
  // variant they were assigned, which is not always the size of yours.
  const total = school.ownedRoomIds.length + buildableRooms(school.variantId, school.ownedRoomIds).length;

  return (
    <div className="fixed inset-x-0 top-(--navbar-h) bottom-(--tabbar-h) overflow-hidden bg-[#d8ebf6]">
      <Suspense
        fallback={
          <div className="w-full h-full flex items-center justify-center">
            <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-gray-900" />
          </div>
        }
      >
        <SchoolCanvas
          className="w-full h-full"
          school={school}
          character={character}
          learnedWords={[]}
          phrases={phrases}
          interactive={false}
          // Their sign over their gate — the one thing about a school its
          // owner writes for other people to read.
          schoolName={school.name ?? t("school.exterior.defaultName")}
          // The figure at the front desk is the host, as they made themselves.
          playerName={nickname || undefined}
        />
      </Suspense>

      <button
        onClick={goBack}
        title={t("players.back")}
        className="absolute left-3 top-3 flex items-center gap-1 text-xs font-semibold text-black/70 bg-white/90 rounded-full pl-2 pr-3 py-2 shadow-sm active:scale-95 transition-transform"
      >
        <IoChevronBack className="w-4 h-4" />
        {t("players.back")}
      </button>

      <div className="absolute right-3 top-3 flex flex-col items-end gap-2 pointer-events-none">
        <div className="bg-white/90 rounded-[3px] px-3.5 py-1.5 shadow-sm text-right">
          <div className="text-[13px] font-bold text-black/80 leading-tight">{nickname}</div>
          <div className="text-[10px] font-semibold text-black/40 leading-tight">
            {t(`school.stages.${stage.id}.name`, stage.name)} ·{" "}
            {t("school.roomsOf", { current: school.ownedRoomIds.length, total })}
          </div>
        </div>
        {/* School time is the same for everybody, so a visitor sees the
            hour their host does. */}
        <ClockBadge />
      </div>
    </div>
  );
};

export default PlayerRoom;
