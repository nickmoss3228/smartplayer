import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { LANDING_WORDS } from '../../config/features';
import AudioWords from './AudioWords';
import AudioWordsTranslated from './AudioWordsTranslated';
import { ComicShowcase, useNear } from './FeatureCarousel';
import { WordPractice } from './Checks';
import { VoicePractice } from './VoicePractice';
import QuizShow from './QuizShow';
import { useStoryDemo } from './StoryDemo';
import Rich from './Rich';
import { canSpeak } from './speech';
import { AgainActor, ListenActor } from './StepActor';

/**
 * «А ещё…»: what malako has besides the player, right after it (PlayerBlock) and in
 * light water, so its text is dark (.sl-light):
 * 1. an audio vocabulary instead of a written one: hard words turn into waveforms
 *    (AudioWords, or its other version: LANDING_WORDS), and the word practice under them, to try;
 * 2. the audio quizzes (QuizShow);
 * 3. the comics;
 * 4. last, recording your own voice.
 * The stories follow (StoryCast), and the problems all this answers come last.
 */
interface Item {
  title: string;
  text: string;
}

export default function Steps() {
  const { t } = useTranslation();
  const [vocabulary] = t('iceberg.steps.items', { returnObjects: true }) as Item[];
  const sectionRef = useRef<HTMLElement>(null);
  const { demo, leo } = useStoryDemo(useNear(sectionRef));

  return (
    <section ref={sectionRef} className="ib-sec sv" aria-labelledby="sv-title">
      <div className="ib-wrap">
        <h2 id="sv-title" className="pb-title">{t('iceberg.two.also')}</h2>

        <div className="sl sl-light">
          <section aria-labelledby="sl-1">
            <div className="sl-one">
              <div className="sl-head">
                <h3 id="sl-1">{vocabulary.title}</h3>
                <p className="sl-text"><Rich text={vocabulary.text} /></p>
              </div>
              {/* hard words turning into what the ear gets */}
              <div className="sl-words">
                <ListenActor className="sl-penguin" />
                {LANDING_WORDS === 'english' ? <AudioWords /> : (
                  <div className="sl-words-tiles">
                    <AudioWordsTranslated />
                    {canSpeak && <p className="sl-words-tap">{t('iceberg.letter.tap')}</p>}
                  </div>
                )}
              </div>
            </div>
            <WordPractice demo={demo} leo={leo} />
          </section>

          <QuizShow />

          <section className="sl-show sl-comics" aria-labelledby="sl-comic">
            <div className="sl-head">
              <h3 id="sl-comic">{t('iceberg.two.comic.title')}</h3>
              <p className="sl-text">{t('iceberg.two.comic.text')}</p>
            </div>
            <ComicShowcase alt={t('iceberg.two.comic.title')} />
          </section>

          <section className="sl-show sl-voice" aria-labelledby="sl-voice">
            <div className="sl-more-head">
              <h3 id="sl-voice">{t('landingV.c.more.voice.title')}</h3>
              <p className="sl-text">{t('landingV.c.more.voice.text')}</p>
              {/* again and again: the penguin jumps, lands and jumps again */}
              <AgainActor className="sl-again" />
            </div>
            <VoicePractice demo={demo} />
          </section>
        </div>
      </div>
    </section>
  );
}
