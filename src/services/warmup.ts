// services/warmup.ts
//
// Gets the next pages ready while the student is still on this one, so a tap on
// a tab or a level opens it finished: first the code of the other pages, then
// each level's list of stories, then their pictures. The level the student is
// on comes first. Pictures are cached for a year by the browser, so this
// downloads them once per device; on later visits it only reads them into memory.
//
// Nothing here can fail loudly: whatever does not arrive is simply loaded by the
// page itself, as before.

import { coverFor, warmStoryList, type DifficultySlug } from '../types/storyGroups';
import { warmComicFocus } from '../modules/comics/useComicFocus';
import { preloadImages, whenImageLoaded } from './preload';

const PAGES: (() => Promise<unknown>)[] = [
  () => import('../pages/Levels'),
  () => import('../pages/List'),
  () => import('../pages/Player'),
  () => import('../pages/Home'),
  () => import('../modules/levelprogress/DifficultyDetail'),
  () => import('../pages/Kopilka'),
  () => import('../pages/Testing'),
  () => import('../auth/Dashboard/Dashboard'),
];
// Last: it brings three.js and starts the room's 3D model downloading.
const HOUSE = () => import('../pages/PenguinHouse');

const LEVELS: DifficultySlug[] = ['easy', 'medium', 'hard'];

const saveData = () =>
  (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true;

const warmedFor = new Set<string>();

export async function warmUp(userId: string | undefined, currentLevel: DifficultySlug | null): Promise<void> {
  const who = userId ?? 'guest';
  if (warmedFor.has(who)) return;
  warmedFor.add(who);

  await Promise.allSettled(PAGES.map((load) => load()));

  const levels = currentLevel ? [currentLevel, ...LEVELS.filter((l) => l !== currentLevel)] : LEVELS;
  for (const level of levels) {
    const stories = await warmStoryList(userId, level);
    if (!stories || saveData()) continue;
    const pages = stories.flatMap((s) => (s.parts ?? []).map((p) => p.comicUrl)).filter((url) => url !== null);
    // The shelf shows one panel of each page; found here, the card has no wait for it.
    // After the picture itself, so the finder reads it from the cache.
    for (const url of pages) whenImageLoaded(url, () => warmComicFocus(url));
    preloadImages([
      ...stories.map((s) => coverFor(level, s.category ?? 'general', s.coverUrl ?? undefined)),
      ...pages,
      ...stories.flatMap((s) => (s.cast ?? []).map((c) => c.imageUrl)),
    ]);
  }
  if (userId && !saveData()) await HOUSE().catch(() => {});
}
