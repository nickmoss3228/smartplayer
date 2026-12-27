// config/unlocks.ts
//
// What a level can open: pieces of the penguin's wardrobe, by their catalog id,
// and looks for his room, as "room:<id>". Which level opens what is set in the
// admin panel (Economy.levels[].unlocks); this file says what exists.
//
// A wardrobe piece that a level opens is a gift: it is free from that level on
// and is not sold before it. A piece no level opens is still bought.

import { unlockedBy, type Economy } from "../api/economyMath.js";
import { getWardrobeItem } from "./wardrobeCatalog.js";

/** The room's looks: the colours of its cloth and walls (src/components/Room/roomLooks.ts). */
export const DEFAULT_ROOM_LOOK = "classic";
export const ROOM_LOOKS: readonly string[] = Object.freeze([DEFAULT_ROOM_LOOK, "berry", "sea", "forest", "honey", "night"]);

const ROOM = "room:";

export function isUnlockable(id: string): boolean {
  if (id.startsWith(ROOM)) {
    const look = id.slice(ROOM.length);
    return look !== DEFAULT_ROOM_LOOK && ROOM_LOOKS.includes(look);
  }
  const item = getWardrobeItem(id);
  return item !== null && !item.starter;
}

/** Wardrobe pieces a learner of this level has been given. */
export function wardrobeFromLevel(e: Economy, level: number): string[] {
  return unlockedBy(e, level).filter((id) => !id.startsWith(ROOM));
}

/** True for a look the learner may use: the first one, one no level holds, or one they reached. */
export function roomLookOpen(e: Economy, level: number, look: string): boolean {
  if (look === DEFAULT_ROOM_LOOK) return true;
  const id = ROOM + look;
  const held = e.levels.some((l) => l.unlocks.includes(id));
  return ROOM_LOOKS.includes(look) && (!held || unlockedBy(e, level).includes(id));
}

/** True when a level gives this piece, so the shop does not sell it. */
export function isLevelGift(e: Economy, itemId: string): boolean {
  return e.levels.some((l) => l.unlocks.includes(itemId));
}
