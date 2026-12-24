// services/playerBack.ts
//
// Where the player goes back to. A part is opened either from the story's own
// page or straight from the level's shelf (/levels/:difficulty), and back
// should return to whichever it was, not to a page the learner never saw. It
// still should after moving on to the next part, which drops router state, so
// the way in is kept for the browser tab, like services/shelfBack.ts.

const KEY = 'malako:playerFromShelf';
const storyKey = (difficulty: string, storySlug: string) => `${difficulty}/${storySlug}`;

/** The learner is opening a part of this story from the shelf. */
export function savePlayerFromShelf(difficulty: string, storySlug: string): void {
  try {
    sessionStorage.setItem(KEY, storyKey(difficulty, storySlug));
  } catch {
    // Storage blocked: the player goes back to the story's page.
  }
}

/** The learner is on a story's own page, so that is where back leads now. */
export function clearPlayerFromShelf(): void {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // Nothing was stored either.
  }
}

/** The path the player's back button leads to for this story. */
export function playerBackPath(difficulty: string, storySlug: string): string {
  const shelf = `/levels/${difficulty}`;
  try {
    if (sessionStorage.getItem(KEY) === storyKey(difficulty, storySlug)) return shelf;
  } catch {
    // Fall through to the story's page.
  }
  return `${shelf}/${storySlug}`;
}
