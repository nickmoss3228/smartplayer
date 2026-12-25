import React from 'react';
import { SHOP_ENABLED } from '../../config/features';
import { useLevelProgressPage } from './useLevelProgressPage';
import { LevelProgressHeader } from './LevelProgressHeader';
import { LevelSegments } from './LevelSegments';
import { LevelGrid } from './LevelGrid';
import { CongratsModal } from '../../modules/levelprogress/congratsModule';
import { LevelProgressSkeleton } from '../../modules/levelprogress/LevelProgressSkeleton';
import type { LevelProgressProps } from '../../types/LevelProgress';
import { PartPreview } from './PartPreview';
import { SignupWallSheet } from './SignupWallSheet';
import { PaywallModal } from '../Paywall/PaywallModal';
import { storyKey } from '../../config/priceCatalog';
import { useCatalog } from '../../context/CatalogContext';
import { CastStack } from '../../modules/cast/CastStack';
import { CastSheet } from '../../modules/cast/CastSheet';

const LevelProgress: React.FC<LevelProgressProps> = (props) => {
  const catalog = useCatalog();
  const {
    difficulty, storyTitle, theme,
    audioTracks, comics, completedLevels, totalLevels,
    lastListenedLevel, navigationState,
    isLoading, getLevelData, isPartLocked, getLevelHref,
    showCongrats, previewLevel, dbStory,
    handleLevelCardClick, handleStartListening,
    handleClosePreview, handleCloseCongrats,
    handleNextDifficulty,
    showPaywall,
    setShowPaywall,
    storyOwned,
    signupLock,
    catalogLoading,
    showSignupWall,
    setShowSignupWall,
    freeParts,
    previewSeconds,
    castCards,
    castReached,
    castFocus,
    handleOpenCast,
    handleCloseCast,
  } = useLevelProgressPage(props);
  const storySlug = props.storySlug ?? 'leo';

  if (isLoading) return <LevelProgressSkeleton />;

  // One screen, no scroll: the page is exactly the viewport under the
  // navbar (--navbar-h; none on a student's phone) and the grid takes whatever height the header and the
  // progress bar leave (LevelGrid). It scrolls only if the grid's minimum row
  // height cannot fit — a phone held sideways. Under the hub's tab bar the
  // screen ends at the bar (--tabbar-h, App.css; 0 wherever there is none), or
  // the bar covers the last row of parts.
  return (
    <div className="flex h-[calc(100dvh-var(--tabbar-h))] flex-col overflow-y-auto bg-room pt-(--navbar-h)">
      <div className="@container mx-auto flex w-full max-w-6xl flex-1 min-h-0 flex-col gap-3 px-4 pt-3 pb-4 md:gap-5 md:px-8 md:pt-7 md:pb-8">

        <LevelProgressHeader
          difficulty={difficulty}
          theme={theme}
          storyTitle={storyTitle}
          aside={<CastStack cards={castCards} accent={theme.accent} onOpen={handleOpenCast} />}
        />

        <LevelSegments
          totalLevels={totalLevels}
          completedLevels={completedLevels}
          lastListenedLevel={lastListenedLevel}
          accent={theme.accent}
        />

        <LevelGrid
          totalLevels={totalLevels}
          completedLevels={completedLevels}
          lastListenedLevel={lastListenedLevel}
          audioTracks={audioTracks}
          comics={comics}
          theme={theme}
          freeParts={storyOwned ? 0 : freeParts}
          previewSeconds={storyOwned ? null : previewSeconds}
          getLevelData={getLevelData}
          isPartLocked={isPartLocked}
          signupLock={signupLock}
          getLevelHref={getLevelHref}
          onLevelClick={handleLevelCardClick}
        />
      </div>

      <CongratsModal
        isOpen={showCongrats}
        onClose={handleCloseCongrats}
        difficulty={difficulty}
        theme={theme}
        onNextDifficulty={handleNextDifficulty}
        hasNextDifficulty={!!navigationState.nextDifficulty}
      />

      {castFocus !== undefined && (
        <CastSheet
          cards={castCards}
          reachedPart={castReached}
          focusKey={castFocus}
          accent={theme.accent}
          onClose={handleCloseCast}
        />
      )}

      {previewLevel !== null && dbStory && (
        <PartPreview
          difficulty={difficulty}
          story={dbStory}
          part={previewLevel}
          completed={completedLevels.includes(previewLevel)}
          onStart={handleStartListening}
          onClose={handleClosePreview}
        />
      )}

      {/* One gate for everyone. A guest sees the same offer and is asked to
          sign in at the moment they pick one (see PaywallModal). */}
      <PaywallModal
        // Never while the shop is off: there is nothing to offer, and the
        // guest has already been sent to sign up instead (useLevelProgressPage).
        isOpen={SHOP_ENABLED && showPaywall && !storyOwned && !catalogLoading && !signupLock}
        theme={theme}
        storyTitle={storyTitle}
        requiredSkus={catalog.skusGranting(storyKey(difficulty, storySlug))}
        onClose={() => setShowPaywall(false)}
      />

      {/* The same arrival flag (the player sends locked-part visitors back with
          openPaywall) shows the sign-up sheet while that is the only lock. */}
      {!catalogLoading && signupLock && (showSignupWall || showPaywall) && (
        <SignupWallSheet onClose={() => { setShowSignupWall(false); setShowPaywall(false); }} />
      )}
    </div>
  );
};

export default LevelProgress;
