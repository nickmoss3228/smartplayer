import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { playerThemes } from '../Player/playerThemes';
import { useNear } from './FeatureCarousel';
import { prefersStill } from './Lazy3D';
import PartQuiz from './PartQuiz';
import { useStoryDemo } from './StoryDemo';

/**
 * The audio quizzes, right after the comics and laid out like them: what they are,
 * and the app's own quiz with one real question to answer. It waits for its button
 * instead of speaking up while somebody scrolls past, and it is fetched only when
 * the reader gets near. «Back to the part» goes up to the player.
 */
export default function QuizShow() {
  const { t } = useTranslation();
  const toPlayer = () => document.querySelector('.tpl')?.scrollIntoView({ block: 'start', behavior: prefersStill() ? 'auto' : 'smooth' });

  return (
    <section className="sl-show sl-quiz" aria-labelledby="sl-quiz">
      <div className="sl-head">
        <h3 id="sl-quiz">{t('iceberg.two.quizzes.title')}</h3>
        <p className="sl-text">{t('iceberg.two.quizzes.text')}</p>
      </div>
      <QuizBox onBack={toPlayer} />
    </section>
  );
}

/** The quiz itself, in the player's green frame. */
export function QuizBox({ onBack }: { onBack: () => void }) {
  const { t } = useTranslation();
  const ref = useRef<HTMLDivElement>(null);
  const near = useNear(ref);
  const { demo, leo } = useStoryDemo(near);
  const { stop } = demo;

  // a tap in the quiz starts its own sound: the player's must not go on under it
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.addEventListener('click', stop, true);
    return () => el.removeEventListener('click', stop, true);
  }, [stop]);

  return (
    <div ref={ref} className={`qz bg-gradient-to-br ${playerThemes.easy.background}`}>
      {demo.failed ? (
        <p className="grid flex-1 place-items-center rounded-card bg-ink px-6 text-center text-[17px] font-semibold text-panel-text" role="status">{t('landingV.player.failed')}</p>
      ) : near && <PartQuiz leo={leo} autoPlay={false} onBack={onBack} />}
    </div>
  );
}
