import { Suspense, lazy } from 'react';
import { useSearchParams } from 'react-router-dom';
import IcebergLanding from '../components/IcebergLanding/IcebergLanding';
import { LANDING_LAYOUT } from '../config/features';

// All the landing's layouts with a bar to switch between them, dev only: /?layout=classic, dive, lesson, showcase.
const LandingLayouts = import.meta.env.DEV ? lazy(() => import('../components/LandingLayouts/LandingLayouts')) : null;

const DIVE = { className: 'lay-dive' };

/**
 * `/`: the landing, built as one argument from the iceberg question to "Try it
 * yourself" (components/IcebergLanding, 2026-11-08), laid out as LANDING_LAYOUT says.
 * The short guide before it (components/Landing) is kept and opens in dev at /landing-old.
 */
const Homepage = () => {
  const [params] = useSearchParams();
  if (LandingLayouts && params.has('layout')) return <Suspense fallback={null}><LandingLayouts /></Suspense>;
  return <IcebergLanding layout={LANDING_LAYOUT === 'dive' ? DIVE : undefined} />;
};

export default Homepage;
