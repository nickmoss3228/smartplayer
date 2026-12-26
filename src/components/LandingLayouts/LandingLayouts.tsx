import { Link, useSearchParams } from 'react-router-dom';
import IcebergLanding, { type LandingLayout } from '../IcebergLanding/IcebergLanding';
import Lesson from './Lesson';
import './layouts.css';

/**
 * The landing's layouts side by side, dev only: / with ?layout=classic, dive, lesson or
 * showcase, and a bar at the bottom to switch. The dive is the live one (LANDING_LAYOUT in
 * config/features.ts), classic is the page before it. The blocks, their order and their
 * texts are the same in all; only how they stand differs.
 */
const LAYOUTS: Record<string, { name: string; layout?: LandingLayout }> = {
  classic: { name: 'Прежняя' },
  lesson: {
    name: '1. Тренировка',
    layout: { className: 'lay-lesson', features: <Lesson />, featureStops: ['#ls-1', '#ls-2', '#ls-3', '#ls-4', '#ls-5'] },
  },
  showcase: { name: '2. Витрина', layout: { className: 'lay-showcase', split: true } },
  dive: { name: '3. Погружение', layout: { className: 'lay-dive' } },
};

export default function LandingLayouts() {
  const [params] = useSearchParams();
  const asked = params.get('layout') ?? 'classic';
  const key = asked in LAYOUTS ? asked : 'classic';
  return (
    <>
      <IcebergLanding key={key} layout={LAYOUTS[key].layout} />
      <nav className="lay-bar" aria-label="Варианты страницы">
        {Object.entries(LAYOUTS).map(([k, l]) => (
          <Link key={k} to={`/?layout=${k}`} aria-current={k === key ? 'page' : undefined} onClick={() => window.scrollTo(0, 0)}>{l.name}</Link>
        ))}
      </nav>
    </>
  );
}
