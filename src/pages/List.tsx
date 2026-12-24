import { Link, useLocation, useParams, useNavigate } from 'react-router-dom';
import { useAppLocale, useStoryGroupsWithStatus, DifficultySlug, StoryGroup } from '../types/storyGroups';
import { useProgress } from '../context/ProgressContext';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { IoCloseOutline, IoSearchOutline, IoSyncOutline } from 'react-icons/io5';
import { useTranslation } from 'react-i18next';
import { themes } from '../modules/levelprogress/themes.levelprogress';
import { saveLastListened } from '../modules/levelprogress/levelprogress.module';
import ComicStoryCard from '../components/Stories/ComicStoryCard';
import { ComicShelf, ComicShelfSkeleton } from '../components/Stories/ComicShelf';
import { LONG_STORY } from '../components/Stories/comicPage';
import { useShelfCongrats } from '../components/Stories/useShelfCongrats';
import { PartPreview } from '../components/LevelProgress/PartPreview';
import { SignupWallSheet } from '../components/LevelProgress/SignupWallSheet';
import { CastSheet } from '../modules/cast/CastSheet';
import { CastStack } from '../modules/cast/CastStack';
import { castCards, reachedPart } from '../modules/cast/castReveal';
import { CongratsModal } from '../modules/levelprogress/congratsModule';
import { getNavigationState } from '../modules/levelprogress/levelprogress.module';
import { savePlayerFromShelf } from '../services/playerBack';
import { fetchPublishedStory, type PublishedStory } from '../services/storyServices';
import { useCatalog } from '../context/CatalogContext';
import { getGuestStoryProgress } from '../services/guestProgress';
import { useAuth } from '../context/AuthContext';
import { HUB_ENABLED } from '../config/features';
import { readShelfBack } from '../services/shelfBack';

/**
 * One level's shelf, reached from the level picker: every story on the level,
 * each drawn as a comic page with one panel per part (ComicStoryCard).
 *
 * The page header is the level name and the story count, and that is all.
 *
 * EVERY story on the level is listed, and that is the whole rule. There is no
 * price and no buy button here: selling is switched off for now
 * (config/features.ts). What a signed-out visitor cannot yet HEAR is still
 * shown, with a padlock on the part itself; pressing one asks them to sign up,
 * which is the point of showing it.
 *
 * Nothing here renders until the server's story list has arrived, so padlocks,
 * counts and cards never change under the reader. On a repeat visit there is
 * no skeleton at all, because useStoryGroupsWithStatus already has the list
 * (see its cache).
 */
const categoryOrder: StoryGroup['category'][] = ['general', 'news'];

const List = () => {
  const { difficulty } = useParams<{ difficulty: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const { getStoryData, storyProgress, refreshStoryProgress, isInitialLoad } = useProgress();
  const { paywallEnabled, signupWallEnabled } = useCatalog();
  const { t } = useTranslation();
  const locale = useAppLocale();
  const { user, loading: authLoading } = useAuth();
  // Back returns to the way in: the hub's levels card or the picker (the
  // «Уровни» tab). See services/shelfBack.ts. Guests have no hub.
  const [backToHub] = useState(() => HUB_ENABLED && !!user && readShelfBack() === '/home');

  // Arrived from the end of /welcome, which opened the level the student's
  // own answer suggested — say so once, so landing here is not a mystery and
  // the way to another level is right there. Consumed, like the paywall flag,
  // so a reload or a back-navigation does not repeat it.
  const [pickNote] = useState(
    () => (location.state as { onboardingPick?: DifficultySlug } | null)?.onboardingPick ?? null,
  );
  const [pickNoteOpen, setPickNoteOpen] = useState(pickNote !== null);
  useEffect(() => {
    if ((location.state as { onboardingPick?: unknown } | null)?.onboardingPick) {
      navigate(location.pathname, { replace: true, state: null });
    }
  }, [location.state, location.pathname, navigate]);

  const diff = (difficulty || 'easy') as DifficultySlug;
  const { stories, loading } = useStoryGroupsWithStatus(diff);
  const theme = themes[diff] || themes.easy;

  // Every category that has a story in it. No filtering: the shelf is the
  // level's full contents, in the order the categories are declared.
  const groupedStories = useMemo(() => {
    const byCategory = new Map<StoryGroup['category'], StoryGroup[]>();
    for (const story of stories) {
      byCategory.set(story.category, [...(byCategory.get(story.category) ?? []), story]);
    }
    return categoryOrder
      .filter(cat => (byCategory.get(cat)?.length ?? 0) > 0)
      .map(cat => ({ category: cat, stories: byCategory.get(cat)! }));
  }, [stories]);

  // ProgressContext preloads only the built-in stories. Any other one (the
  // news, a Story Builder story) is asked for here, once, or its passed parts
  // would read as untouched until the learner opened it.
  const asked = useRef(new Set<string>());
  useEffect(() => {
    if (!user || loading || isInitialLoad) return;
    for (const { slug } of stories) {
      const key = `${user.id}:${diff}:${slug}`;
      if (storyProgress[`${diff}:${slug}`] || asked.current.has(key)) continue;
      asked.current.add(key);
      void refreshStoryProgress(diff, slug);
    }
  }, [user, loading, isInitialLoad, stories, storyProgress, diff, refreshStoryProgress]);

  // A guest's progress lives in this browser.
  const progressOf = (story: StoryGroup) =>
    user ? getStoryData(diff, story.slug) : getGuestStoryProgress(diff, story.slug);
  const completedOf = (story: StoryGroup): number[] => progressOf(story).completedParts;

  // One filled button on the page: the long story already under way, or the first.
  const unfinished = groupedStories
    .flatMap((group) => group.stories)
    .filter((story) => story.totalTracks >= LONG_STORY && completedOf(story).length < story.totalTracks);
  const leadSlug = (unfinished.find((story) => completedOf(story).length > 0) ?? unfinished[0])?.slug;

  // While nothing is sold, an account is all a locked part needs. With the
  // shop on, the story's own page makes the offer.
  const signupLock = !paywallEnabled && !user && signupWallEnabled;
  const [signupOpen, setSignupOpen] = useState(false);
  const openLocked = (story: StoryGroup) => {
    if (signupLock) setSignupOpen(true);
    else navigate(`/levels/${diff}/${story.slug}`, { state: { openPaywall: true } });
  };

  /** Into the player, remembering that its back button leads here. */
  const enterPlayer = (story: StoryGroup, part: number) => {
    saveLastListened(diff, part);
    savePlayerFromShelf(diff, story.slug);
  };

  // ── The card before a part ────────────────────────────────────────────
  // It needs the whole story, which the shelf's list does not carry. Asked for
  // as the learner reaches for a panel, so it is usually here by the press;
  // kept per account, because the server decides what is open from who asks.
  const fullStories = useRef(new Map<string, Promise<PublishedStory | null>>());
  const fullStory = (slug: string) => {
    const key = `${user?.id ?? 'guest'}:${diff}:${slug}`;
    let request = fullStories.current.get(key);
    if (!request) {
      request = fetchPublishedStory(diff, slug).then((story) => {
        // A failed request must not stick.
        if (!story) fullStories.current.delete(key);
        return story;
      });
      fullStories.current.set(key, request);
    }
    return request;
  };
  const [preview, setPreview] = useState<{ story: StoryGroup; part: number; full: PublishedStory | null } | null>(null);
  const startPart = (story: StoryGroup, part: number) => {
    enterPlayer(story, part);
    navigate(`/levels/${diff}/${story.slug}/${part}`);
  };
  // The press being answered: a slow answer to an earlier one is dropped.
  const pressed = useRef<object | null>(null);
  const closePreview = () => {
    pressed.current = null;
    setPreview(null);
  };
  const openPreview = async (story: StoryGroup, part: number) => {
    const press = {};
    pressed.current = press;
    setPreview({ story, part, full: null });
    const full = await fullStory(story.slug);
    if (pressed.current !== press) return;
    if (full) return setPreview({ story, part, full });
    // No card to show: the player loads the story itself and explains a failure.
    closePreview();
    startPart(story, part);
  };
  // Leaving the page while the story loads must not open the player later.
  useEffect(() => () => { pressed.current = null; }, []);

  // ── The characters ────────────────────────────────────────────────────
  const castOf = (story: StoryGroup) => {
    const { completedParts, currentPart } = progressOf(story);
    const reached = reachedPart({ completedParts, currentPart, totalParts: story.totalTracks });
    return { reached, cards: castCards(story.cast ?? [], reached, locale) };
  };
  const [castStory, setCastStory] = useState<StoryGroup | null>(null);
  const openCast = castStory && castOf(castStory);
  // Stable: the sheet moves focus whenever its onClose changes.
  const closeCast = useCallback(() => setCastStory(null), []);

  // ── Finishing a story ─────────────────────────────────────────────────
  const progressKnown = !loading && !authLoading && !(user && isInitialLoad);
  const congrats = useShelfCongrats(
    diff,
    user?.id,
    progressKnown
      ? stories
          .filter((story) => !user || storyProgress[`${diff}:${story.slug}`])
          .map((story) => ({
            slug: story.slug,
            finished:
              story.totalTracks > 0 &&
              completedOf(story).filter((part) => part <= story.totalTracks).length >= story.totalTracks,
          }))
      : [],
  );
  const { nextDifficulty } = getNavigationState(diff);

  const libraryCount = groupedStories.reduce((n, g) => n + g.stories.length, 0);

  return (
    <div className="min-h-screen bg-gray-50 text-gray-900">

      <div className="max-w-5xl pt-20 mx-auto px-4 sm:px-6">
        <div className="flex items-center justify-between gap-2 sm:gap-4 mb-4 animate-fade-in">
          <Link
            // Back to the hub when the shelf was opened from it, otherwise to
            // the level picker.
            to={backToHub ? '/home' : '/levels'}
            className="flex items-center cursor-pointer gap-2 text-gray-500 hover:text-gray-800 transition-colors text-sm flex-shrink-0"
            aria-label={backToHub ? t('tabs.home') : t('levels.title')}
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              className="h-4 w-4"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={2}
              aria-hidden="true"
            >
              <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
            </svg>
          </Link>

          <div className="text-center flex-1 min-w-0 px-2">
            <div className="text-xl sm:text-2xl font-bold text-gray-800 tracking-wide">
              {t(`list.difficultyTitle.${diff}`)}
            </div>
            {/* min-h, not a conditional line: the count appearing must not
                push the shelf down a row once it resolves. */}
            <p className="text-gray-400 text-sm mt-1 min-h-[1.25rem]">
              {loading ? (
                <span className="inline-block h-3 w-24 rounded-[3px] bg-gray-200 align-middle animate-pulse" />
              ) : (
                <>
                  {t('list.storiesCount', { count: libraryCount })}
                </>
              )}
            </p>
          </div>

          <div className="w-4 flex-shrink-0" />
        </div>
      </div>

      <div className="max-w-5xl mx-auto px-4 sm:px-6 pb-16 space-y-8">
        {pickNote && pickNoteOpen && (
          <div
            role="status"
            className="flex items-start gap-3 rounded-card border border-line bg-white px-4 py-3 animate-fade-in"
          >
            <p className="m-0 flex-1 text-sm leading-snug text-dim">
              {t('onboarding.pick.note', { level: t(`levels.${pickNote}`) })}{' '}
              <Link to="/levels" className="font-semibold text-ink underline underline-offset-2">
                {t('onboarding.pick.change')}
              </Link>
            </p>
            <button
              type="button"
              onClick={() => setPickNoteOpen(false)}
              aria-label={t('onboarding.pick.dismiss')}
              className="-m-2 flex h-11 w-11 flex-none items-center justify-center rounded-[3px] text-muted transition hover:text-ink"
            >
              <IoCloseOutline className="h-5 w-5" aria-hidden />
            </button>
          </div>
        )}
        {loading ? (
          <ComicShelfSkeleton />
        ) : groupedStories.length > 0 ? (
          groupedStories.map(({ category, stories: groupStories }) => (
            <div key={category}>
              {groupedStories.length > 1 && (
                <h2 className="font-mono text-[12px] text-gray-500 uppercase tracking-[0.08em] mb-2 px-1 animate-fade-in-delay-2">
                  {t(`list.category.${category}`)}
                </h2>
              )}
              <ComicShelf stories={groupStories}>
                {(story, slot, index) => (
                  <ComicStoryCard
                    story={story}
                    difficulty={diff}
                    accent={theme.accent}
                    completed={completedOf(story)}
                    slot={slot}
                    index={index}
                    lead={story.slug === leadSlug}
                    signupLock={signupLock}
                    cast={
                      <CastStack
                        compact
                        cards={castOf(story).cards}
                        accent={theme.accent}
                        onOpen={() => setCastStory(story)}
                      />
                    }
                    onOpenPart={(part) => enterPlayer(story, part)}
                    onPreviewPart={(part) => void openPreview(story, part)}
                    onNearPanel={() => void fullStory(story.slug)}
                    onLockedPart={() => openLocked(story)}
                  />
                )}
              </ComicShelf>
            </div>
          ))
        ) : (
          <div className="bg-white rounded-card border border-gray-200 overflow-hidden">
            <div className="text-center py-16 text-gray-400">
              <IoSearchOutline size={32} className="mx-auto mb-3 opacity-40" aria-hidden="true" />
            </div>
          </div>
        )}

      </div>

      {preview && !preview.full && (
        <div
          role="status"
          aria-label={t('common.loading')}
          onClick={closePreview}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 dialog-backdrop-in"
        >
          <IoSyncOutline className="h-8 w-8 animate-spin text-white" aria-hidden />
        </div>
      )}
      {preview?.full && (
        <PartPreview
          difficulty={diff}
          story={preview.full}
          part={preview.part}
          completed={completedOf(preview.story).includes(preview.part)}
          onStart={() => startPart(preview.story, preview.part)}
          onClose={closePreview}
        />
      )}
      {openCast && (
        <CastSheet
          cards={openCast.cards}
          reachedPart={openCast.reached}
          focusKey={null}
          accent={theme.accent}
          onClose={closeCast}
        />
      )}
      <CongratsModal
        isOpen={congrats.slug !== null}
        storyTitle={stories.find((story) => story.slug === congrats.slug)?.title}
        onClose={congrats.close}
        difficulty={diff}
        theme={theme}
        onNextDifficulty={() => nextDifficulty && navigate(`/levels/${nextDifficulty}`)}
        hasNextDifficulty={Boolean(nextDifficulty)}
      />
      {signupOpen && <SignupWallSheet onClose={() => setSignupOpen(false)} />}
    </div>
  );
};

export default List;
