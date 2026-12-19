// components/PenguinGuide/ReviewGuide.tsx
//
// The penguin's tour of the word review (/review): hello, the play button that
// says the word, the translations to choose from, and the way to stop early.
// The parts carry data-guide names in components/Review/ReviewBoard.tsx; one
// that isn't on the page is skipped.

import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import PenguinGuide, { type GuideStep } from './PenguinGuide';

const PARTS = ['play', 'options', 'stop'] as const;

const ReviewGuide = ({ onClose }: { onClose: () => void }) => {
  const { t } = useTranslation();
  const steps = useMemo<GuideStep[]>(
    () => [
      { title: t('guide.review.hello.title'), body: t('guide.review.hello.body') },
      ...PARTS.filter((p) => document.querySelector(`[data-guide="${p}"]`)).map((p) => ({
        target: p,
        title: t(`guide.review.${p}.title`),
        body: t(`guide.review.${p}.body`),
      })),
    ],
    [t],
  );
  return (
    <PenguinGuide steps={steps} onClose={onClose} startLabel={t('guide.review.start')} laterLabel={t('guide.review.later')} />
  );
};

export default ReviewGuide;
