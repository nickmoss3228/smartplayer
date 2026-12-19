// components/PenguinGuide/LevelsGuide.tsx
//
// The penguin's tour of the level choice (/levels): hello, the shelf of three
// glasses, then the easiest and the hardest glass. The parts carry data-guide
// names in pages/Levels.tsx; one that isn't on the page is skipped.

import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import PenguinGuide, { type GuideStep } from './PenguinGuide';

const PARTS = ['shelf', 'easy', 'hard'] as const;

const LevelsGuide = ({ onClose }: { onClose: () => void }) => {
  const { t } = useTranslation();
  const steps = useMemo<GuideStep[]>(
    () => [
      { title: t('guide.levels.hello.title'), body: t('guide.levels.hello.body') },
      ...PARTS.filter((p) => document.querySelector(`[data-guide="${p}"]`)).map((p) => ({
        target: p,
        title: t(`guide.levels.${p}.title`),
        body: t(`guide.levels.${p}.body`),
      })),
    ],
    [t],
  );
  return (
    <PenguinGuide steps={steps} onClose={onClose} startLabel={t('guide.levels.start')} laterLabel={t('guide.levels.later')} />
  );
};

export default LevelsGuide;
