// components/PenguinGuide/PlayerGuide.tsx
//
// The penguin's tour of the story player: hello, the phrase controls, the
// phrase-by-phrase switch, the speeds, the repeats (the phone's buttons carry no
// captions, so this is where they are explained), SOS, the part's words, and the practice. The phone and the desktop
// layouts both sit in the page and one of them is hidden, so every part has two
// data-guide names ("controls-m", "controls-d"); a step lights up whichever of
// the two is on screen, and is skipped when neither is (a part with no words,
// no help clip, nothing to practise).

import { useLayoutEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import PenguinGuide, { type GuideStep } from './PenguinGuide';

const PARTS = ['controls', 'mode', 'speed', 'repeat', 'xp', 'sos', 'words', 'practice'] as const;

/** The data-guide name of the layout that is actually drawn, if any. */
const visibleTarget = (part: string): string | null => {
  for (const name of [`${part}-m`, `${part}-d`]) {
    const el = document.querySelector<HTMLElement>(`[data-guide="${name}"]`);
    if (!el) continue;
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) return name;
  }
  return null;
};

const PlayerGuide = ({ onClose }: { onClose: () => void }) => {
  const { t } = useTranslation();
  // Worked out once the page is drawn, not while rendering: on a first visit the
  // tour opens in the same render as the player, before its buttons exist. It found
  // none of them, so the hello was its only step and «Покажи» closed it.
  const [steps, setSteps] = useState<GuideStep[] | null>(null);
  useLayoutEffect(() => {
    setSteps([
      { title: t('guide.player.hello.title'), body: t('guide.player.hello.body') },
      ...PARTS.flatMap((p) => {
        const target = visibleTarget(p);
        return target ? [{ target, title: t(`guide.player.${p}.title`), body: t(`guide.player.${p}.body`) }] : [];
      }),
    ]);
  }, [t]);
  if (!steps) return null;
  return (
    <PenguinGuide steps={steps} onClose={onClose} startLabel={t('guide.player.start')} laterLabel={t('guide.player.later')} />
  );
};

export default PlayerGuide;
