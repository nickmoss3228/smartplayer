// modules/experience/unlocks.ts: what a level opens, in words.
import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { getWardrobeItem } from "../../config/wardrobeCatalog";

const ROOM = "room:";

/** The room's looks besides the first one (backend/src/config/unlocks.ts, ROOM_LOOKS). */
export const ROOM_LOOK_IDS = ["berry", "sea", "forest", "honey", "night"] as const;

export const isRoomUnlock = (id: string): boolean => id.startsWith(ROOM);

export interface UnlockName {
  name: string;
  /** Where the learner finds it. */
  place: "wardrobe" | "house";
}

export function useUnlockNames(): (id: string) => UnlockName {
  const { t } = useTranslation();
  return useCallback(
    (id: string) => {
      if (isRoomUnlock(id)) {
        return { name: t("xp.unlock.room", { look: t(`house.looks.${id.slice(ROOM.length)}`) }), place: "house" };
      }
      const item = t(`wardrobe.items.${id}`);
      return {
        name: getWardrobeItem(id)?.slot === "color" ? t("xp.unlock.color", { color: item.toLowerCase() }) : item,
        place: "wardrobe",
      };
    },
    [t],
  );
}
