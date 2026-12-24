import { useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../context/AuthContext';
import { usePreloadStoryAssets } from '../../hooks/usePreloadStoryAssets';
import { downloadPartHandout } from '../../modules/handout/downloadHandout';
import type { HandoutLabels } from '../../modules/handout/handoutModel';
import { themes } from '../../modules/levelprogress/themes.levelprogress';
import { resolveStory, withLocalizedTitles } from '../../modules/story/resolveStory';
import { StoryPreviewModal } from '../../modules/storypreview/StoryPreviewModal';
import { partPreviewCard, type StoryPreview } from '../../modules/storypreview/partPreview';
import type { PublishedStory } from '../../services/storyServices';
import type { DifficultyType } from '../../types/Progress';
import { useAppLocale } from '../../types/storyGroups';

/** Just past the preview dialog's 320ms entrance (App.css dialog-panel-in). */
const PRELOAD_AFTER_OPEN_MS = 400;

interface Props {
  difficulty: DifficultyType;
  story: PublishedStory;
  part: number;
  /** This learner has passed the part's quiz. */
  completed: boolean;
  onStart: () => void;
  onClose: () => void;
}

/**
 * The card a learner reads before a part: what it is about, its grammar, a
 * tip, and the PDF once the part is passed. Opened from the story's page and
 * from the level's shelf, so both show the same thing.
 */
export const PartPreview = ({ difficulty, story, part: partNumber, completed, onStart, onClose }: Props) => {
  const { t } = useTranslation();
  const locale = useAppLocale();
  const { user } = useAuth();

  const tracks = useMemo(
    () => withLocalizedTitles(resolveStory(difficulty, story.storyId, story), story, locale),
    [difficulty, story, locale],
  );
  const part = story.parts.find((p) => p.partNumber === partNumber);

  // Derived, so it follows the language switch. Built from what the admin wrote
  // (partPreview.ts), with the grid's name and picture for the part, so the
  // card and the tile that was tapped agree.
  const preview = useMemo<StoryPreview | null>(() => {
    if (!part) return null;
    const track = tracks.find((tr) => tr.id === String(partNumber));
    return partPreviewCard({
      difficulty,
      story,
      part: { ...part, title: part.title?.trim() || track?.title, comicUrl: track?.comicUrl ?? part.comicUrl },
      locale,
      t,
    });
  }, [part, partNumber, story, tracks, difficulty, locale, t]);

  // Warm the audio only once the dialog has finished opening: the preload
  // creates an <audio> element per clip at once, and doing that in the click
  // frame is what made the dialog's entrance stutter on phones.
  const { preloadAudioAssets } = usePreloadStoryAssets(tracks);
  useEffect(() => {
    const timer = window.setTimeout(() => preloadAudioAssets(partNumber), PRELOAD_AFTER_OPEN_MS);
    return () => window.clearTimeout(timer);
  }, [preloadAudioAssets, partNumber]);

  // The PDF carries the part's text, so it is offered only where the server
  // will hand it out: an owned story or a free part, never the timed preview.
  const pdfAvailable = part !== undefined && !part.locked && !part.preview;
  // Ear first: the text comes after the part has been heard, which means its
  // quiz was passed. The server checks that against its own progress record
  // (getPartHandout), so a guest, whose progress lives in this browser, is
  // asked to sign in; a learner sees "after the quiz" until they pass it.
  const canDownloadPdf = pdfAvailable && Boolean(user) && completed;
  const pdfNote = !pdfAvailable || canDownloadPdf ? undefined : user ? ('quiz' as const) : ('signIn' as const);

  const handleDownloadPdf = async () => {
    const label = (key: string) => t(`handout.${key}`);
    const labels: HandoutLabels = {
      site: label('site'),
      level: t(`levelProgress.${difficulty}Title`),
      fat: t(`levels.fat${difficulty.charAt(0).toUpperCase()}${difficulty.slice(1)}`),
      part: label('part'),
      grammar: label('grammar'),
      tip: label('tip'),
      text: label('text'),
      vocabulary: label('vocabulary'),
      phrasal: label('phrasal'),
      english: label('english'),
      russian: label('russian'),
    };
    await downloadPartHandout({ difficulty, storyId: story.storyId, partNumber, locale, labels });
  };

  return (
    <StoryPreviewModal
      isOpen
      onClose={onClose}
      onStart={onStart}
      preview={preview}
      theme={themes[difficulty] || themes.easy}
      onDownloadPdf={canDownloadPdf ? handleDownloadPdf : undefined}
      pdfNote={pdfNote}
    />
  );
};
