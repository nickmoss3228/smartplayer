import { lazy, useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { Trans, useTranslation } from 'react-i18next';
import { ArrowDownIcon, ArrowRightIcon, CheckIcon } from '@heroicons/react/24/outline';
import Slogan from '../Brand/Slogan';
import Iceberg from './Iceberg';
import Speed from './Speed';
import Perception from './Perception';
import LetterO from './LetterO';
import Linking from './Linking';
import PlayerBlock from './PlayerBlock';
import OwnText from './OwnText';
import { StoryDemoProvider } from './StoryDemo';
import StoryCast from './StoryCast';
import Bubbles from './Bubbles';
import DepthRail, { type RailStop } from './DepthRail';
import Steps from './Steps';
import Rich from './Rich';
import Wave from './Wave';
import Fish from './Fish';
import Lazy3D, { prefersStill } from './Lazy3D';
import StickyCta from './StickyCta';
import HeroMark from './HeroMark';
import LandingCorners from './LandingCorners';
import FeedbackModal from '../Feedback/FeedbackModal';
import { LANDING_TOPBAR } from '../../config/features';
import DivingPenguin from './DivingPenguin';
import penguinStill from '../Mascot/penguin-sit-still.webp';
import { TRY_IT_PATH, TRY_IT_STATE } from './tryIt';

// three.js scenes, in their own chunks: fetched only when the first one nears the screen
const MarineSnow = lazy(() => import('./three/MarineSnow'));
const Iceberg3D = lazy(() => import('./three/Iceberg3D'));
import './icebergLanding.css';
import './twoProblems.css';
import './dive.css';

/**
 * The landing (/), built as one argument and drawn as a dive down the iceberg
 * and back up (2026-11-13):
 * 1. what learners say ("I know the grammar, I have the vocabulary. By ear?
 *    I don't understand..."), the question why, and the iceberg that answers it;
 * 2. the player to try (PlayerBlock), before any argument, and the rest of what
 *    malako does (Steps): the audio vocabulary, the audio quizzes, the comics and
 *    the voice recording (all since 2026-12-25);
 * 3. the stories (StoryCast), folded to their start;
 * 4. last, why it is made this way: the two problems under the water (2026-12-24, four before): spelling, which
 *    goes on into the sounds Russian lacks (LetterO, Perception), and speed, which
 *    goes on into words running together (Speed, Linking). Four bands of water,
 *    darker the deeper; each fades into the next, fish cross them, bubbles and 3D
 *    marine snow drift in the deep ones. DepthRail at the right edge shows the place;
 * 5. a short way up through the surface, and "Try it yourself" over the whole iceberg in 3D, the page ending in the water.
 *
 * The page with four problems is saved in player/backups/landing-four-problems-2026-12-24.
 *
 * The flat version before the dive is backed up in
 * player/backups/landing-iceberg-before-dive-2026-11-13. The earlier landings
 * open in dev at /landing-problems and /landing-old.
 */

/** The water of each band, top to bottom; the first is the page's own background. */
const ROOM = '#f5f8fa';
export const WATER = ['#cfe6f3', '#2a6390', '#1b4b72', '#0d2c47'] as const;
/**
 * How far the fade into each band reaches, in px: [above the line where the band
 * starts (so into the band before), below it]. Longer the deeper the band, so the
 * water changes more softly on the way down. The first fade is the shortest below
 * the line: the white heading of band 2 needs dark water under it.
 */
const FADES = [[0, 140], [260, 140], [360, 320], [480, 420]] as const;
const FADE_STEPS = 6;

/** One colour of a fade, `t` of the way from `a` to `b`, eased so neither end shows as an edge. */
const mix = (a: string, b: string, t: number) => `color-mix(in oklab, ${a} ${Math.round((1 - t * t * (3 - 2 * t)) * 100)}%, ${b})`;

/** A band's water: the end of the fade from the band above, its own colour, then the start of the fade into the band below. */
export function water(i: number) {
  const stops: string[] = [];
  const [above, below] = FADES[i];
  const start = above / (above + below);
  for (let k = 0; k <= FADE_STEPS; k++) {
    const t = start + ((1 - start) * k) / FADE_STEPS;
    stops.push(`${mix(i === 0 ? ROOM : WATER[i - 1], WATER[i], t)} ${Math.round(t * (above + below) - above)}px`);
  }
  if (i < WATER.length - 1) {
    const [reach, rest] = FADES[i + 1];
    for (let k = 0; k <= FADE_STEPS; k++) {
      const t = ((reach / (reach + rest)) * k) / FADE_STEPS;
      stops.push(`${mix(WATER[i], WATER[i + 1], t)} calc(100% - ${Math.round(reach - t * (reach + rest))}px)`);
    }
  }
  return `linear-gradient(180deg, ${stops.join(', ')})`;
}

export const LAYER_KEYS = ['spelling', 'speed', 'perception', 'linking'] as const;

/** The page's bands: each one's loops (waves, bubbles, rays, floes) run only while it is on screen. */
export const BANDS = '.ib-hero, .dv-wave, .dv-zone, .dv-ascent, .dv-rise, .dv-air, .ib-sec, .ib-final';

/** The flat berg, shown until the 3D one loads and wherever WebGL is missing: tip above the middle line, body below. */
export function BergDrawing() {
  return (
    <svg className="dv-final-svg" viewBox="0 0 600 440" preserveAspectRatio="xMidYMid meet">
      <polygon points="240,220 286,140 312,100 350,220" fill="#ffffff" />
      <polygon points="312,100 350,220 390,220 342,144" fill="#cfe2ee" />
      <polygon points="240,220 200,290 170,360 120,440 480,440 450,360 420,290 390,220" fill="#ffffff" opacity={0.35} />
    </svg>
  );
}

/**
 * The hero settles in on the first open of the page: it stays hidden until
 * Manrope is in (so the wordmark never jumps from the fallback font), then its
 * pieces rise in one after another (.ib-intro / .ib-go in the CSS). Once per
 * page load: coming back to / from inside the app shows it at rest. Skipped
 * for reduced motion.
 */
let introPlayed = false;
const FONT_WAIT = 600;
const BERG_AFTER = 650;

export function useHeroIntro() {
  const [intro] = useState(() => !introPlayed && !prefersStill());
  const [go, setGo] = useState(false);
  const [bergReady, setBergReady] = useState(!intro);
  useEffect(() => {
    if (!intro) return;
    introPlayed = true;
    let started = false;
    let raf = 0;
    const timers: number[] = [];
    const start = () => {
      if (started) return;
      started = true;
      raf = requestAnimationFrame(() => setGo(true));
      // the iceberg's own reveal (labels, lines) waits until the berg itself has risen
      timers.push(window.setTimeout(() => setBergReady(true), BERG_AFTER));
    };
    const fonts = document.fonts;
    if (fonts) {
      const text = 'малакоAa';
      Promise.all([fonts.load('800 16px Manrope', text), fonts.load('500 16px Manrope', text), fonts.ready]).then(start, start);
    }
    timers.push(window.setTimeout(start, fonts ? FONT_WAIT : 0));
    return () => {
      started = true;
      cancelAnimationFrame(raf);
      timers.forEach(clearTimeout);
    };
  }, [intro]);
  return { heroClass: `ib-hero${intro ? ' ib-intro' : ''}${go ? ' ib-go' : ''}`, bergReady };
}

/** What the owner's own line between the two halves of a problem should say (shown in dev while it is empty). */
const BRIDGE_ABOUT = ['как от написания мы переходим к звукам, которых нет в русском', 'как склеивание слов делает речь ещё быстрее'];

/** The two problems; each is read over two bands of water, the second going deeper into the same thing. */
const PROBLEMS = ['spelling', 'speed'] as const;

/** Another way to lay out the same blocks: the live one (pages/Homepage.tsx) and those kept in dev (components/LandingLayouts). */
export interface LandingLayout {
  /** Goes on the root: the layout's styles hang on it. */
  className: string;
  /** Stands in for the player and «А ещё…», with where its blocks are for the rail. */
  features?: ReactNode;
  featureStops?: string[];
  /** The two problems side by side, each with both its bands. */
  split?: boolean;
}

export default function IcebergLanding({ layout }: { layout?: LandingLayout }) {
  const { t } = useTranslation();
  const checks = t('iceberg.hero.checks', { returnObjects: true }) as string[];
  // spelling hides the sound, and the sound itself is new; speech is fast, and its words run together
  const sections = [<LetterO key="letter" />, <Perception key="perception" />, <Speed key="speed" />, <Linking key="linking" />];
  const stops: RailStop[] = [
    { at: '.pb', label: t('iceberg.two.rail.player') },
    { at: '.sv', label: t('iceberg.steps.items.0.short') },
    { at: '.qz', label: t('iceberg.two.rail.quizzes') },
    { at: '.sl-comics', label: t('iceberg.two.rail.comics') },
    { at: '.sl-voice', label: t('landingV.c.more.voice.title') },
    { at: '.ib-cast', label: t('iceberg.two.rail.stories') },
    { at: '.pb-why', label: t('iceberg.two.rail.why') },
    { at: '.dv-z1', label: t('iceberg.two.berg.spelling.title') },
    { at: '.dv-z3', label: t('iceberg.two.berg.speed.title') },
    { at: '.dv-final', label: t('iceberg.cta.button') },
  ];
  layout?.featureStops?.forEach((at, i) => { stops[i].at = at; });
  const rootRef = useRef<HTMLDivElement>(null);
  const { heroClass, bergReady } = useHeroIntro();
  const [penguinLive, setPenguinLive] = useState(false);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const onPenguinLive = useCallback((live: boolean) => setPenguinLive(live), []);

  // Pause every band that is off screen (.dv-idle in the CSS), so the page never animates more than what is in view.
  useEffect(() => {
    const root = rootRef.current;
    if (!root || typeof IntersectionObserver === 'undefined') return;
    const bands = Array.from(root.querySelectorAll(BANDS));
    const io = new IntersectionObserver(
      (entries) => entries.forEach((e) => e.target.classList.toggle('dv-idle', !e.isIntersecting)),
      { rootMargin: '120px 0px' },
    );
    bands.forEach((b) => io.observe(b));
    return () => {
      io.disconnect();
      bands.forEach((b) => b.classList.remove('dv-idle'));
    };
  }, []);

  const bands = sections.map((section, i) => (
    <div key={i}>
      {/* no strip between the bands: each one's own water fades from the band above and into the band below */}
      <div className={`dv-zone dv-z${i + 1}${i > 0 ? ' dv-dark' : ''}`} style={{ background: water(i) }}>
        <Fish count={i === 0 ? 4 : 3} seed={i * 5} />
        {i > 0 && <Bubbles count={2 + i * 2} />}
        {i > 0 && <Lazy3D className="dv-3d"><MarineSnow density={0.5 + i * 0.25} /></Lazy3D>}
        <div className="ib-wrap tw-lead">
          {i % 2 === 0 ? (
            <p className="tw-problem">
              <span>{t('iceberg.steps.problem')} #{i / 2 + 1}</span>
              {t(`iceberg.two.berg.${PROBLEMS[i / 2]}.title`)}
            </p>
          ) : (
            <OwnText k={`iceberg.two.bridge.${PROBLEMS[(i - 1) / 2]}`} about={BRIDGE_ABOUT[(i - 1) / 2]} className="tw-bridge" />
          )}
        </div>
        {section}
      </div>
    </div>
  ));

  return (
    // data-skin="deep": the underwater cards as smoked glass (end of icebergLanding.css); drop it to get the white cards back
    <div ref={rootRef} className={`ib ib-dive${LANDING_TOPBAR ? '' : ' ib-nobar'}${layout ? ` ${layout.className}` : ''}`} data-skin="deep">
      {!LANDING_TOPBAR && <LandingCorners />}
      <header className={heroClass}>
        <div className="ib-wrap">
          {/* what malako is, read across the mark: «Твой Английский (mark) Аудио Тренажёр» */}
          <div className="ib-lockup">
            <span className="ib-lockup-word">{t('iceberg.hero.markLeft')}</span>
            <HeroMark />
            <span className="ib-lockup-word">{t('iceberg.hero.markRight')}</span>
          </div>
          <p className="ib-brand">{t('brand')}</p>
          {/* what learners say: two things ticked off and greyed, so the eye lands on the one that hurts */}
          <h1 className="ib-question">
            {checks.map((line) => (
              <span key={line} className="ib-q-check">
                <CheckIcon aria-hidden="true" />
                {line}
              </span>
            ))}
            <span className="ib-q-pain">
              <Trans t={t} i18nKey="iceberg.hero.pain" components={{ u: <span className="ib-q-hurt" /> }} />
            </span>
          </h1>
          {/* no button here (2026-12-25): the question the iceberg under it answers */}
          <p className="ib-ask">{t('iceberg.two.hero.ask')}</p>
        </div>
        {/* the penguin sits on the berg's side, then dives to its bottom, once (DivingPenguin) */}
        <div className="ib-berg-wrap dv-room">
          <div className="dv-perch">
            <Iceberg ready={bergReady} keys={PROBLEMS} base="iceberg.two.berg" titles={false} marks />
            {/* still, until the live one takes over (and for good under reduced motion) */}
            <img className={`dv-perch-still${penguinLive ? ' off' : ''}`} src={penguinStill} alt="" aria-hidden="true" draggable={false} />
          </div>
        </div>
        <div className="ib-wrap ib-hero-foot">
          <a href="#pb-title" className="ib-down">
            {t('iceberg.two.hero.down')}
            <ArrowDownIcon aria-hidden="true" />
          </a>
        </div>
      </header>

      <DepthRail stops={stops} label={t('iceberg.two.rail.label')} bar={LANDING_TOPBAR} />
      <StickyCta label={t('iceberg.cta.button')} />
      <DivingPenguin onLive={onPenguinLive} />

      {/* one story and one sound for the player, the quiz and the checks */}
      <StoryDemoProvider>
      {layout?.features ?? (
        <>
          <PlayerBlock />
          {/* «А ещё…»: the audio vocabulary, the quizzes, the comics, the voice recording */}
          <Steps />
        </>
      )}
      {/* the stories themselves: Leo introduces his people */}
      <StoryCast />
      </StoryDemoProvider>

      {/* the problems come last: why the trainer is made the way it is */}
      <div className="ib-wrap pb-why">
        <div className="ib-claim">
          <h2 className="ib-claim-text"><Rich text={t('iceberg.two.player.why')} /></h2>
          <Link to={TRY_IT_PATH} state={TRY_IT_STATE} className="ib-cta">
            {t('iceberg.cta.button')}
            <ArrowRightIcon aria-hidden="true" />
          </Link>
        </div>
        <h2 className="pb-title">{t('iceberg.two.player.problems')}</h2>
      </div>

      {layout?.split ? (
        <div className="pr-split">
          <div className="pr-col">{bands.slice(0, 2)}</div>
          <div className="pr-col">{bands.slice(2)}</div>
        </div>
      ) : bands}

      {/* the way up: out of the deep and through the surface, to the last iceberg */}
      <div className="dv-rise" aria-hidden="true">
        <Fish count={4} seed={3} />
        <Bubbles count={8} />
      </div>
      <Wave from={WATER[0]} to={ROOM} tall />

      {/* the whole iceberg at last: the tip in the air, the body under the waterline */}
      <section className="ib-final dv-final">
        <p className="ib-brand">{t('brand')}</p>
        <Slogan className="ib-slogan" />
        <h2 className="ib-h2">{t('iceberg.cta.title')}</h2>
        <Link to={TRY_IT_PATH} state={TRY_IT_STATE} className="ib-cta">
          {t('iceberg.cta.button')}
          <ArrowRightIcon aria-hidden="true" />
        </Link>
        {/* the waterline is the middle of this stage: the 3D berg's camera sits at water level.
            The page ends here: the last two lines sit in the water, over the berg's body. */}
        <div className="dv-final-stage">
          <Lazy3D className="dv-final-3d" still fallback={<BergDrawing />}>
            <Iceberg3D still={prefersStill()} />
          </Lazy3D>
          <div className="dv-final-notes">
            <footer>
              <p className="ib-micro">{t('howToUse.footer')}</p>
              <nav className="ib-footer-nav" aria-label={t('iceberg.footer.label')}>
                {!LANDING_TOPBAR && (
                  <>
                    <Link to="/login" className="ib-micro">{t('navbar.signIn')}</Link>
                    <button type="button" className="ib-micro" onClick={() => setFeedbackOpen(true)}>{t('navbar.feedback')}</button>
                  </>
                )}
                <Link to="/how-to-use" className="ib-micro">{t('iceberg.footer.howToUse')}</Link>
                <Link to="/levels" className="ib-micro">{t('iceberg.footer.levels')}</Link>
                <Link to="/legal/privacy" className="ib-micro">{t('iceberg.footer.privacy')}</Link>
                <Link to="/legal/consent" className="ib-micro">{t('iceberg.footer.consent')}</Link>
              </nav>
            </footer>
          </div>
        </div>
      </section>
      {feedbackOpen && createPortal(<FeedbackModal onClose={() => setFeedbackOpen(false)} />, document.body)}
    </div>
  );
}
