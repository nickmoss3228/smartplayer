// components/PenguinGuide/ProfileGuide.tsx
//
// The penguin's tour of the Profile page (/dashboard): hello, then the level,
// the streak, the badges, the wardrobe and the settings. The cards carry
// data-guide names in auth/Dashboard/ProfileCards.tsx; a card that isn't on
// the page is skipped.

import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import PenguinGuide, { type GuideStep } from './PenguinGuide';

const CARDS = ['level', 'streak', 'badges', 'wardrobe', 'settings'] as const;

const ProfileGuide = ({ onClose }: { onClose: () => void }) => {
  const { t } = useTranslation();
  const steps = useMemo<GuideStep[]>(
    () => [
      { title: t('profile.guide.hello.title'), body: t('profile.guide.hello.body') },
      ...CARDS.filter((c) => document.querySelector(`[data-guide="${c}"]`)).map((c) => ({
        target: c,
        title: t(`profile.guide.${c}.title`),
        body: t(`profile.guide.${c}.body`),
      })),
    ],
    [t],
  );
  return (
    <PenguinGuide steps={steps} onClose={onClose} startLabel={t('guide.home.start')} laterLabel={t('guide.home.later')} />
  );
};

export default ProfileGuide;
