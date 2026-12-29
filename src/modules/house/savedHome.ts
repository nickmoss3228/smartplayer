// modules/house/savedHome.ts: the home last seen on this device.
//
// /house opens in it while the server is asked, so the room neither waits every
// time nor starts as one house and turns into another. One entry, for one account.
import type { HouseState } from '@api/house';
import type { Placed } from '@api/houseShop';

export interface SavedHome {
  owned: string[];
  placed: Placed;
}

const KEY = 'malako.house.home';

export function readHome(userId: string | undefined): SavedHome | null {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null') as (SavedHome & { user: string }) | null;
    return saved && userId && saved.user === userId ? { owned: saved.owned, placed: saved.placed } : null;
  } catch {
    return null;
  }
}

export function rememberHome(userId: string | undefined, house: Pick<HouseState, 'owned' | 'placed'>): void {
  if (!userId || !house.owned || !house.placed) return;
  try {
    localStorage.setItem(KEY, JSON.stringify({ user: userId, owned: house.owned, placed: house.placed }));
  } catch {
    // Private mode: the room waits for the server each time.
  }
}
