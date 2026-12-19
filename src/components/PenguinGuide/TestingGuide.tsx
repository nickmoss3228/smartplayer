// components/PenguinGuide/TestingGuide.tsx
//
// The penguin's tour of the listening tests (/testing): hello, the three rules
// every test shares, then the level line that opens a level's rules. The parts
// carry data-guide names in pages/Testing.tsx; one that isn't on the page is
// skipped.

import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import PenguinGuide, { type GuideStep } from './PenguinGuide';

const PARTS = ['rules', 'levels'] as const;

const TestingGuide = ({ onClose }: { onClose: () => void }) => {
  const { t } = useTranslation();
  const steps = useMemo<GuideStep[]>(
    () => [
      { title: t('guide.testing.hello.title'), body: t('guide.testing.hello.body') },
      ...PARTS.filter((p) => document.querySelector(`[data-guide="${p}"]`)).map((p) => ({
        target: p,
        title: t(`guide.testing.${p}.title`),
        body: t(`guide.testing.${p}.body`),
      })),
    ],
    [t],
  );
  return (
    <PenguinGuide steps={steps} onClose={onClose} startLabel={t('guide.testing.start')} laterLabel={t('guide.testing.later')} />
  );
};

export default TestingGuide;
