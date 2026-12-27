import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useNear } from './FeatureCarousel';
import Rich from './Rich';
import { useStoryDemo } from './StoryDemo';
import TryPlayer from './TryPlayer';
import { PLAYER } from '../LandingVariants/usePhraseDemo';

/**
 * Right after the iceberg, before the problems are taken apart: what malako was
 * made for, and the app's own player to try on two sentences of a real story
 * (TryPlayer), while the three steps beside it light up as it gets to them. It
 * goes on down from the iceberg, dark blue (dive.css); in the classic layout it stands
 * in light water, so its text is dark.
 */
export default function PlayerBlock() {
  const { t } = useTranslation();
  const ref = useRef<HTMLElement>(null);
  const { demo, leo } = useStoryDemo(useNear(ref));
  const parts = t('iceberg.steps.items.1.parts', { returnObjects: true }) as { title: string; text: string }[];

  // What the player is doing to the phrase right now, for the three steps beside it.
  const drilling = demo.playing && demo.source === PLAYER;
  const doing = [drilling, drilling && demo.rate < 1, drilling && demo.repeats > 1];

  return (
      <section ref={ref} className="ib-sec pb" aria-labelledby="pb-title">
        <div className="ib-wrap">
          <h2 id="pb-title" className="pb-title">{t('iceberg.two.player.title')}</h2>
          <div className="sl sl-light">
            <div className="sl-two">
              <div className="sl-head">
                <h3>{t('iceberg.steps.items.1.title')}</h3>
                <p className="sl-text"><Rich text={t('iceberg.two.speedFix')} /></p>
              </div>
              <div className="sl-player">
                <TryPlayer demo={demo} leo={leo} />
              </div>
              <ol className={`sl-steps${drilling ? ' is-live' : ''}`}>
                {parts.map((p, k) => (
                  <li key={k} className={doing[k] ? 'on' : undefined}>
                    <h4>{p.title}</h4>
                    <p><Rich text={p.text} /></p>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        </div>
      </section>
  );
}
