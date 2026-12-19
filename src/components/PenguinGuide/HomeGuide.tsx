// components/PenguinGuide/HomeGuide.tsx
//
// The penguin's tour of the hub (/home): hello, then each card in the order
// the page shows them. The cards carry data-guide names in pages/Home.tsx; a
// card that isn't on the page is skipped.

import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import PenguinGuide, { type GuideStep } from './PenguinGuide';

const CARDS = ['continue', 'house', 'levels', 'week', 'kopilka', 'testing'] as const;

const HomeGuide = ({ onClose }: { onClose: () => void }) => {
  const { t } = useTranslation();
  const steps = useMemo<GuideStep[]>(
    () => [
      { title: t('guide.home.hello.title'), body: t('guide.home.hello.body') },
      ...CARDS.filter((c) => document.querySelector(`[data-guide="${c}"]`)).map((c) => ({
        target: c,
        title: t(`guide.home.${c}.title`),
        body: t(`guide.home.${c}.body`),
      })),
    ],
    [t],
  );
  return (
    <PenguinGuide steps={steps} onClose={onClose} startLabel={t('guide.home.start')} laterLabel={t('guide.home.later')} />
  );
};

export default HomeGuide;
