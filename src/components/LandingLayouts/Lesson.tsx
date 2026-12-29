import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import AudioWords from '../IcebergLanding/AudioWords';
import { WordPractice } from '../IcebergLanding/Checks';
import { VoicePractice } from '../IcebergLanding/VoicePractice';
import { ComicShowcase, useNear } from '../IcebergLanding/FeatureCarousel';
import { QuizBox } from '../IcebergLanding/QuizShow';
import Rich from '../IcebergLanding/Rich';
import { AgainActor, ListenActor } from '../IcebergLanding/StepActor';
import { useStoryDemo } from '../IcebergLanding/StoryDemo';
import TryPlayer from '../IcebergLanding/TryPlayer';
import { PLAYER } from '../LandingVariants/usePhraseDemo';

/**
 * Layout 1, "one training session": the player and everything under «А ещё…» as
 * five numbered steps. On a wide screen the steps scroll on the left past one
 * stage that stays put and changes what it shows; below that every step is a card
 * with its own demo in it. Same blocks, order and texts as PlayerBlock + Steps.
 */
const WIDE = '(min-width: 1024px)';
/** What the tallest demo (the player) needs, px: a shorter stage is scaled down to fit. */
const STAGE_NEEDS = 700;

function useWide() {
  const [wide, setWide] = useState(() => window.matchMedia(WIDE).matches);
  useEffect(() => {
    const mq = window.matchMedia(WIDE);
    const on = () => setWide(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return wide;
}

interface Part { title: string; text: string }

export default function Lesson() {
  const { t } = useTranslation();
  const wide = useWide();
  const root = useRef<HTMLElement>(null);
  const list = useRef<HTMLOListElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const { demo, leo } = useStoryDemo(useNear(root));
  const [now, setNow] = useState(0);
  const { stop } = demo;

  const parts = t('iceberg.steps.items.1.parts', { returnObjects: true }) as Part[];
  const drilling = demo.playing && demo.source === PLAYER;
  const doing = [drilling, drilling && demo.rate < 1, drilling && demo.repeats > 1];

  // the step across the middle of the screen is the one on the stage
  useEffect(() => {
    if (!wide) return;
    let frame = 0;
    const measure = () => {
      frame = 0;
      const mid = window.innerHeight / 2;
      let at = 0;
      [...(list.current?.children ?? [])].forEach((li, i) => { if (li.getBoundingClientRect().top <= mid) at = i; });
      setNow(at);
      const box = stage.current;
      if (box) box.style.setProperty('--fit', String(Math.min(1, box.clientHeight / STAGE_NEEDS)));
    };
    const on = () => { frame ||= requestAnimationFrame(measure); };
    measure();
    window.addEventListener('scroll', on, { passive: true });
    window.addEventListener('resize', on);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', on);
      window.removeEventListener('resize', on);
    };
  }, [wide]);
  // what left the stage goes quiet
  useEffect(() => { if (wide) stop(); }, [now, wide, stop]);

  const toPlayer = () => document.getElementById('ls-1')?.scrollIntoView({ block: 'start', behavior: 'smooth' });

  const steps: { text: ReactNode; demo: ReactNode; before?: ReactNode }[] = [
    {
      text: (
        <>
          <h3>{t('iceberg.steps.items.1.title')}</h3>
          <p className="sl-text"><Rich text={t('iceberg.two.speedFix')} /></p>
          <ol className={`sl-steps${drilling ? ' is-live' : ''}`}>
            {parts.map((p, k) => (
              <li key={k} className={doing[k] ? 'on' : undefined}>
                <h4>{p.title}</h4>
                <p><Rich text={p.text} /></p>
              </li>
            ))}
          </ol>
        </>
      ),
      demo: <TryPlayer demo={demo} leo={leo} />,
    },
    {
      before: <h2 className="pb-title ls-also">{t('iceberg.two.also')}</h2>,
      text: (
        <>
          <h3>{t('iceberg.steps.items.0.title')}</h3>
          <p className="sl-text"><Rich text={t('iceberg.steps.items.0.text')} /></p>
        </>
      ),
      demo: (
        <div className="ls-words">
          <div className="sl-words">
            <ListenActor className="sl-penguin" />
            <AudioWords />
          </div>
          <WordPractice demo={demo} leo={leo} />
        </div>
      ),
    },
    {
      text: (
        <>
          <h3>{t('iceberg.two.quizzes.title')}</h3>
          <p className="sl-text">{t('iceberg.two.quizzes.text')}</p>
        </>
      ),
      demo: <QuizBox onBack={toPlayer} />,
    },
    {
      text: (
        <>
          <h3>{t('iceberg.two.comic.title')}</h3>
          <p className="sl-text">{t('iceberg.two.comic.text')}</p>
        </>
      ),
      demo: <div className="sl-show ls-comic"><ComicShowcase alt={t('iceberg.two.comic.title')} /></div>,
    },
    {
      text: (
        <>
          <h3>{t('landingV.c.more.voice.title')}</h3>
          <p className="sl-text">{t('landingV.c.more.voice.text')}</p>
        </>
      ),
      demo: (
        <div className="ls-voice">
          <AgainActor className="ls-again" />
          <VoicePractice demo={demo} />
        </div>
      ),
    },
  ];

  return (
    // .pb: the floating button keeps off it, as off the player block
    <section ref={root} className="ib-sec pb ls" aria-labelledby="pb-title">
      <div className="ib-wrap">
        <h2 id="pb-title" className="pb-title">{t('iceberg.two.player.title')}</h2>
        <div className="sl sl-light ls-body">
          <ol ref={list} className="ls-list">
            {steps.map((s, i) => (
              <li key={i} id={`ls-${i + 1}`} className={`ls-step${wide && i === now ? ' on' : ''}`}>
                {s.before}
                <div className="ls-card">
                  <span className="ls-num" aria-hidden="true">{i + 1}</span>
                  <div className="ls-text">{s.text}</div>
                  {!wide && <div className="ls-demo">{s.demo}</div>}
                </div>
              </li>
            ))}
          </ol>
          {wide && (
            <div className="ls-side">
              <div ref={stage} className="ls-stage">
                {steps.map((s, i) => (
                  <div key={i} className={`ls-pane${i === now ? ' on' : ''}`} inert={i !== now}>
                    <div className="ls-fit">{s.demo}</div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
