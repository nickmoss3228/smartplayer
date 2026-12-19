// components/Kopilka/KopilkaHowItWorks.tsx
//
// The penguin explains the копилка, at the top of its page: how a word gets
// in, the reviews that bring milk, what the stage circles mean, and the word
// window. Open by itself on the first visit; «Понятно» folds it away, and the
// penguin button in the page's header (GuideButton) brings it back.

import { useEffect, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import Mascot from '../Mascot/Mascot';
import { usePenguin } from '../../context/PenguinContext';

const STEPS = ['hear', 'review', 'master', 'tap'] as const;
const TALK_MS = 2600;

const KopilkaHowItWorks = ({ onClose }: { onClose: () => void }) => {
  const { t } = useTranslation();
  const { look } = usePenguin();
  const titleId = useId();
  const [talking, setTalking] = useState(true);

  useEffect(() => {
    const id = window.setTimeout(() => setTalking(false), TALK_MS);
    return () => window.clearTimeout(id);
  }, []);

  return (
    <section aria-labelledby={titleId} className="guide-pop mb-3 rounded-[16px] border border-line bg-white p-4 sm:p-5">
      <div className="flex items-end gap-3">
        <div className="-mb-1 w-[84px] flex-none">
          <Mascot action={talking ? 'explain' : 'idle'} expression={talking ? 'talking' : 'smiling'} look={look} className="w-full" />
        </div>
        <div className="min-w-0 flex-1 rounded-[14px_14px_14px_4px] bg-[#f1f5f8] px-3 py-2.5">
          <h2 id={titleId} className="m-0 text-[16px] font-extrabold text-ink">
            {t('guide.kopilka.title')}
          </h2>
          <p className="m-0 mt-1 text-[13px] leading-snug text-[#3d4a57]">{t('guide.kopilka.intro')}</p>
        </div>
      </div>
      <ol className="m-0 mt-4 flex list-none flex-col gap-2.5 p-0">
        {STEPS.map((s, i) => (
          <li key={s} className="flex items-start gap-2.5">
            <span className="flex h-[26px] w-[26px] flex-none items-center justify-center rounded-full bg-ink text-[13px] font-extrabold text-white">
              {i + 1}
            </span>
            <span className="text-[13px] leading-snug text-ink">
              <b>{t(`guide.kopilka.${s}.title`)}</b> {t(`guide.kopilka.${s}.body`)}
            </span>
          </li>
        ))}
      </ol>
      <button
        type="button"
        onClick={onClose}
        className="mt-4 min-h-[46px] w-full rounded-full bg-ink text-[15px] font-extrabold text-white
          focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal"
      >
        {t('guide.kopilka.ok')}
      </button>
    </section>
  );
};

export default KopilkaHowItWorks;
