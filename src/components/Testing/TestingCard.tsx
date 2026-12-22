// components/Testing/TestingCard.tsx
//
// The hub's way into the Testing page: what the certificate is, in a line,
// and the level line in small. A tap on a level opens the page with that
// level's rules already up (?level=B1); a tap anywhere else opens the page.

import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { IoChevronForward } from 'react-icons/io5';
import LevelLine from './LevelLine';

const TestingCard = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();

  return (
    <div className="bg-white rounded-card border border-line p-4 sm:p-6 grid gap-4 lg:grid-cols-[1fr_1.4fr] lg:items-center">
      <div className="min-w-0">
        <p className="m-0 font-mono text-[12px] uppercase tracking-[0.08em] text-dim">{t('testing.card.eyebrow')}</p>
        <p className="m-0 mt-1 text-[15px] sm:text-lg font-bold text-ink">{t('testing.card.title')}</p>
        <p className="m-0 mt-1 text-sm leading-relaxed text-dim">{t('testing.card.body')}</p>
        <Link
          to="/testing"
          className="mt-2 inline-flex items-center gap-1 text-sm font-semibold text-ink no-underline hover:underline
            focus-visible:outline-2 focus-visible:outline-signal"
        >
          {t('testing.card.open')}
          <IoChevronForward aria-hidden="true" size={14} />
        </Link>
      </div>
      <LevelLine compact onPick={(level) => navigate(`/testing?level=${level}`)} />
    </div>
  );
};

export default TestingCard;
