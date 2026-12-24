import { lazy, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import Bubbles from './Bubbles';
import Fish from './Fish';
import Wave from './Wave';
import Lazy3D from './Lazy3D';
import AudioWords from './AudioWords';
import { ComicShowcase, useNear } from './FeatureCarousel';
import Checks from './Checks';
import TryPlayer from './TryPlayer';
import { useStoryDemo } from './StoryDemo';
import { PLAYER } from '../LandingVariants/usePhraseDemo';
import { useInView } from './useInView';
import Rich from './Rich';
import { AgainActor, ListenActor } from './StepActor';
import { MilkIntro } from './MilkIntro';

const MarineSnow = lazy(() => import('./three/MarineSnow'));

/**
 * What to do about it, drawn as the way up: a solution for each of the two
 * problems, then the claim.
 * 1. spelling (and the sounds behind it): an audio vocabulary instead of a
 *    written one; five hard words turn into waveforms (AudioWords);
 * 2. speed (and the words that run together): split, slow down, repeat. The app's
 *    own player does it to two sentences of a real story (TryPlayer) while the
 *    three steps beside it light up as it gets to them;
 * then the comics, and how malako checks and reinforces what was heard (Checks),
 * all of it on the page one under another: nothing slides sideways.
 * All four stand open on the water, without cards; the solutions are headed like
 * the problems they answer. Scrolling down is rising: the water stays dark enough
 * for white text down to the last of them, then lightens quickly, the page breaks
 * the surface and the claim stands in the open air.
 */

/** The two problems, in the iceberg's order; a solution answers the problem of the same number. */
const PROBLEMS = ['spelling', 'speed'] as const;

interface Part {
  title: string;
  text: string;
}
interface Item {
  title: string;
  short?: string;
  text: string;
  parts?: Part[];
}

/** Both problems by name, and the green stroke that crosses them out, one after the other, as the claim comes up. */
function Claim() {
  const { t } = useTranslation();
  const [ref, seen] = useInView<HTMLDivElement>(0.5);
  return (
    <div ref={ref} className={`ib-claim cl${seen ? ' in' : ''}`}>
      <p className="cl-names" aria-hidden="true">
        {PROBLEMS.map((k) => (
          <span key={k}>
            {t(`iceberg.two.berg.${k}.title`)}
            <svg viewBox="0 0 200 20" preserveAspectRatio="none"><path d="M2 12 C 40 4, 78 15, 112 9 S 176 6, 198 11" /></svg>
          </span>
        ))}
      </p>
      <p className="ib-claim-text">
        {t('iceberg.two.claimA')} <em>{t('iceberg.two.claimB')}</em>
      </p>
    </div>
  );
}

export default function Steps() {
  const { t } = useTranslation();
  const items = t('iceberg.steps.items', { returnObjects: true }) as Item[];
  const sectionRef = useRef<HTMLElement>(null);
  const { demo, leo } = useStoryDemo(useNear(sectionRef));
  const { playing } = demo;

  // What the player is doing to the phrase right now, for the three steps beside it.
  const drilling = playing && demo.source === PLAYER;
  const doing = [drilling, drilling && demo.rate < 1, drilling && demo.repeats > 1];

  return (
    <>
      <section ref={sectionRef} className="ib-sec ib-steps dv-ascent" aria-labelledby="ib-steps-title">
        <Fish count={5} seed={3} />
        <Bubbles count={8} />
        <Lazy3D className="dv-3d"><MarineSnow density={1.2} /></Lazy3D>
        {/* light from the surface, reaching down into the lighter half */}
        <svg className="dv-rays" viewBox="0 0 1000 700" preserveAspectRatio="none" aria-hidden="true">
          <path d="M300 700 L360 700 L240 0 L200 0Z" />
          <path d="M560 700 L600 700 L620 0 L590 0Z" />
          <path d="M780 700 L840 700 L930 0 L890 0Z" />
        </svg>

        <div className="ib-wrap">
          <h2 id="ib-steps-title" className="ib-kicker">{t('iceberg.steps.micro')}</h2>
          {/* the penguin is back, leading: the iceberg becomes a glass of milk, he reaches for it */}
          <MilkIntro />

          {/* a solution for each problem, headed like it: the number and the problem's name, then the solution itself */}
          <div className="sl">
            <section className="sl-one" aria-labelledby="sl-1">
              <div className="sl-head">
                <p className="sl-num">{t('iceberg.two.solution')} #1<span>{t(`iceberg.two.berg.${PROBLEMS[0]}.title`)}</span></p>
                <h3 id="sl-1">{items[0].title}</h3>
                <p className="sl-text"><Rich text={items[0].text} /></p>
              </div>
              {/* hard words turning into what the ear gets */}
              <div className="sl-words">
                <ListenActor className="sl-penguin" />
                <AudioWords />
              </div>
            </section>

            <section className="sl-two" aria-labelledby="sl-2">
              <div className="sl-head">
                <p className="sl-num">{t('iceberg.two.solution')} #2<span>{t(`iceberg.two.berg.${PROBLEMS[1]}.title`)}</span></p>
                <h3 id="sl-2">{items[1].title}</h3>
                <p className="sl-text"><Rich text={t('iceberg.two.speedFix')} /></p>
              </div>
              <div className="sl-player">
                <TryPlayer demo={demo} leo={leo} />
              </div>
              <ol className={`sl-steps${drilling ? ' is-live' : ''}`}>
                {items[1].parts?.map((p, k) => (
                  <li key={k} className={doing[k] ? 'on' : undefined}>
                    <h4>{p.title}</h4>
                    <p><Rich text={p.text} /></p>
                    {k === 2 && (
                      <span className="sl-pips" aria-hidden="true">
                        {[0, 1, 2].map((n) => <i key={n} className={drilling && demo.repeats > 1 && n <= demo.pass ? 'on' : ''}>{n + 1}</i>)}
                      </span>
                    )}
                  </li>
                ))}
              </ol>
            </section>

            {/* the comics, right after solution 2: a picture to every part makes the sound easier to follow */}
            <section className="sl-show dv-show" aria-labelledby="sl-comic">
              <div className="sl-head">
                <h3 id="sl-comic">{t('iceberg.two.comic.title')}</h3>
                <p className="sl-text">{t('iceberg.two.comic.text')}</p>
              </div>
              <ComicShowcase alt={t('iceberg.two.comic.title')} />
            </section>

            {/* not a solution of its own but what holds both together: how malako checks what was heard and repeats it */}
            <section className="sl-more" aria-labelledby="sl-more">
              <div className="sl-more-head">
                <h3 id="sl-more">{items[2].title}</h3>
                <p className="sl-text"><Rich text={items[2].text} /></p>
                {/* again and again: the penguin jumps, lands and jumps again */}
                <AgainActor className="sl-again" />
              </div>
              <Checks demo={demo} leo={leo} />
            </section>
          </div>
        </div>
      </section>

      {/* breaking the surface: the claim in the open air */}
      <Wave from="#cfe6f3" to="#eef6fb" tall />
      <section className="dv-air">
        <span className="dv-sun" aria-hidden="true" />
        <div className="ib-wrap">
          <Claim />
        </div>
      </section>
    </>
  );
}
