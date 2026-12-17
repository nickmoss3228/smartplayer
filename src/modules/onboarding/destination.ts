import { forwardedState, returnPathFrom, type AuthReturnState } from '../../auth/returnTo';
import type { DifficultySlug } from '../../types/storyGroups';
import { nextUndonePart, skippedParts } from '../hub/remainingParts';

const DIFFICULTIES: readonly string[] = ['easy', 'medium', 'hard'];

/** Router state the level shelf reads to say "we picked this from your answer". */
export interface OnboardingPickState {
  onboardingPick: DifficultySlug;
}

/**
 * Where the last slide's button goes.
 *
 * Someone who was on their way somewhere specific — the paywall of a story,
 * a deep link — is sent on there, with the paywall flag intact. Everyone else
 * (sign-up's default is the level picker) lands straight on the shelf their
 * answer suggested, which is the point of asking.
 */
export const onboardingDestination = (
  routerState: unknown,
  suggested: DifficultySlug,
): { to: string; state: AuthReturnState | OnboardingPickState | undefined } => {
  const path = returnPathFrom(routerState);
  // '/home' is the sign-in default while the hub is on (auth/returnTo.ts). The
  // first session should be spent listening, not browsing, so it is treated as
  // "nowhere specific" too.
  if (path === '/levels' || path === '/' || path === '/welcome' || path === '/home') {
    return { to: `/levels/${suggested}`, state: { onboardingPick: suggested } };
  }
  return { to: path, state: forwardedState(routerState) };
};

/**
 * Where «Пропустить» goes: wherever the student was headed, and otherwise the
 * hub. No suggested shelf — someone who skipped chose to look around first.
 */
export const skipDestination = (
  routerState: unknown,
): { to: string; state: AuthReturnState | undefined } => {
  const path = returnPathFrom(routerState);
  if (path === '/welcome' || path === '/') return { to: '/home', state: undefined };
  return { to: path, state: forwardedState(routerState) };
};

/** `/levels/:difficulty/:storyId/:part` (query and hash ignored), else null. */
export const parsePartPath = (
  path: string,
): { difficulty: DifficultySlug; storyId: string; part: number } | null => {
  const m = /^\/levels\/(easy|medium|hard)\/([^/?#]+)\/(\d+)\/?(?:[?#].*)?$/.exec(path);
  return m ? { difficulty: m[1] as DifficultySlug, storyId: m[2], part: Number(m[3]) } : null;
};

/** `/levels/:difficulty/:storyId` or a part of it, else null. */
export const parseStoryPath = (path: string): { difficulty: DifficultySlug; storyId: string } | null => {
  const m = /^\/levels\/(easy|medium|hard)\/([^/?#]+)(?:\/\d+)?\/?(?:[?#].*)?$/.exec(path);
  return m ? { difficulty: m[1] as DifficultySlug, storyId: m[2] } : null;
};

/**
 * The level a guest already chose, if any: the level of the story they were on
 * (the return path of the sign-up), else the last level this browser opened
 * (services/lastLevel.ts, written the moment a glass is tapped on /levels).
 * Null for someone who never picked one.
 */
export const guestDifficulty = (routerState: unknown, lastLevel: string | null): DifficultySlug | null => {
  const story = parseStoryPath(returnPathFrom(routerState));
  if (story) return story.difficulty;
  return lastLevel && DIFFICULTIES.includes(lastLevel) ? (lastLevel as DifficultySlug) : null;
};

/** What is known of the story the person came from; `completed` null = unknown. */
export interface StoryCompletion {
  completed: number[] | null;
  totalParts: number | null;
}

/**
 * Where to go instead of `to` when `to` is a story part that is already
 * finished: the next part not completed (after it, else the first one left
 * behind). When completion is unknown, or nothing is left, the story page.
 * Anything that is not a story part is returned untouched.
 */
export const afterFinishedPart = (to: string, info: StoryCompletion | null): string => {
  const target = parsePartPath(to);
  if (!target) return to;
  const storyPage = `/levels/${target.difficulty}/${target.storyId}`;
  if (!info || info.completed === null) return storyPage;
  if (!info.completed.includes(target.part)) return to;
  if (!info.totalParts) return storyPage;
  const next =
    nextUndonePart(info.completed, target.part, info.totalParts) ??
    skippedParts(info.completed, target.part)[0] ??
    null;
  return next === null ? storyPage : `${storyPage}/${next}`;
};
