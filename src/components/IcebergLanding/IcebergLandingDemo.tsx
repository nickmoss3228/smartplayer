import { lazy, useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { Trans, useTranslation } from 'react-i18next';
import { ArrowDownIcon, ArrowRightIcon, CheckIcon } from '@heroicons/react/24/outline';
import Slogan from '../Brand/Slogan';
import Iceberg from './Iceberg';
import Speed from './Speed';
import Perception from './Perception';
import LetterO from './LetterO';
import Linking from './Linking';
import Rivals from './Rivals';
import Bubbles from './Bubbles';
import LayerBar from './LayerBar';
import DemoSteps from './DemoSteps';
import Fish from './Fish';
import Lazy3D, { prefersStill } from './Lazy3D';
import StickyCta from './StickyCta';
import { TRY_IT_PATH, TRY_IT_STATE } from './tryIt';
import { BANDS, BergDrawing, LAYER_KEYS, WATER, useHeroIntro, water } from './IcebergLanding';
import './icebergLanding.css';
import './landingDemo.css';

const MarineSnow = lazy(() => import('./three/MarineSnow'));
const Iceberg3D = lazy(() => import('./three/Iceberg3D'));

/**
 * A shorter copy of the landing at /landing-demo (hidden: not linked, not
 * indexed), to compare before deciding. Same order as the landing (the hero, the
 * four problem bands, the way up, Rivals, the final berg with the footer), so its
 * seams are the landing's own; the sections are the short ones (DemoSteps,
 * compact Rivals, the trims in landingDemo.css).
 */

export default function IcebergLandingDemo() {
  const { t } = useTranslation();
  const checks = t('iceberg.hero.checks', { returnObjects: true }) as string[];
  const zones = [useRef<HTMLDivElement>(null), useRef<HTMLDivElement>(null), useRef<HTMLDivElement>(null), useRef<HTMLDivElement>(null)];
  const layers = LAYER_KEYS.map((k, i) => ({ ref: zones[i], label: t(`iceberg.berg.${k}.title`) }));
  const sections = [<LetterO key="letter" />, <Speed key="speed" />, <Perception key="perception" />, <Linking key="linking" />];
  const rootRef = useRef<HTMLDivElement>(null);
  const { heroClass, bergReady } = useHeroIntro();

  // Pause every band that is off screen (.dv-idle in the CSS), as on the landing.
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

  return (
    <div ref={rootRef} className="ib ib-dive ib-demo" data-skin="deep">
      {/* /landing-demo is a draft for comparison: keep it out of every index. React 19 hoists the tag into <head>. */}
      <meta name="robots" content="noindex, nofollow" />
      <header className={heroClass}>
        <div className="ib-wrap">
          <p className="ib-brand">{t('brand')}</p>
          <Slogan className="ib-slogan" />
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
          <Link to={TRY_IT_PATH} state={TRY_IT_STATE} className="ib-cta dv-hero-cta">
            {t('iceberg.cta.button')}
            <ArrowRightIcon aria-hidden="true" />
          </Link>
        </div>
        <div className="ib-berg-wrap">
          <Iceberg ready={bergReady} />
        </div>
        <div className="ib-wrap ib-hero-foot">
          {/* «Вот почему ты не слышишь» promises the why, so it jumps to the
              first problem band, as on the landing, not to the CTA below. */}
          <a href="#ib-letter-title" className="ib-down">
            {t('iceberg.hero.down')}
            <ArrowDownIcon aria-hidden="true" />
          </a>
        </div>
      </header>

      <LayerBar stops={layers} colors={WATER} label={t('iceberg.berg.listening')} until=".dv-ascent" />
      <StickyCta label={t('iceberg.cta.button')} />

      {/* the problems first: the four bands, each one deeper */}
      {sections.map((section, i) => (
        <div key={LAYER_KEYS[i]}>
          <div ref={zones[i]} className={`dv-zone dv-z${i + 1}${i > 0 ? ' dv-dark' : ''}`} style={{ background: water(i) }}>
            <Fish count={i === 0 ? 4 : 3} seed={i * 5} />
            {i > 0 && <Bubbles count={2 + i * 2} />}
            {i > 0 && <Lazy3D className="dv-3d"><MarineSnow density={0.5 + i * 0.25} /></Lazy3D>}
            {section}
          </div>
        </div>
      ))}

      {/* then the solution: the short steps rise out of the deepest water and break the surface */}
      <DemoSteps />
      <Rivals compact />

      {/* "Hear the difference yourself": the whole berg, with the footer in its water, as on the landing */}
      <section id="ib-demo-final" className="ib-final dv-final">
        <p className="ib-brand">{t('brand')}</p>
        <Slogan className="ib-slogan" />
        <h2 className="ib-h2">{t('iceberg.cta.title')}</h2>
        <Link to={TRY_IT_PATH} state={TRY_IT_STATE} className="ib-cta">
          {t('iceberg.cta.button')}
          <ArrowRightIcon aria-hidden="true" />
        </Link>
        <div className="dv-final-stage">
          <Lazy3D className="dv-final-3d" still fallback={<BergDrawing />}>
            <Iceberg3D still={prefersStill()} />
          </Lazy3D>
          <div className="dv-final-notes">
            <footer>
              <p className="ib-micro">{t('howToUse.footer')}</p>
              <nav className="ib-footer-nav" aria-label={t('iceberg.footer.label')}>
                <Link to="/how-to-use" className="ib-micro">{t('iceberg.footer.howToUse')}</Link>
                <Link to="/levels" className="ib-micro">{t('iceberg.footer.levels')}</Link>
                <Link to="/legal/privacy" className="ib-micro">{t('iceberg.footer.privacy')}</Link>
                <Link to="/legal/consent" className="ib-micro">{t('iceberg.footer.consent')}</Link>
              </nav>
            </footer>
          </div>
        </div>
      </section>
    </div>
  );
}
