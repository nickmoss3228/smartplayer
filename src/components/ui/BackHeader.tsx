// components/ui/BackHeader.tsx
//
// The top of a page opened from another one: the arrow, the title and, at the
// right end, whatever the page adds. On a phone there is no navbar over it
// (App.css, --navbar-h), so it stays in view while the page scrolls. Tabs do not
// use it: a tab has no arrow, only its large title.

import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { IoChevronBack } from 'react-icons/io5';
import { useGoBack } from '../../hooks/useBackNav';

interface BackHeaderProps {
  title: ReactNode;
  /** What the arrow is called for a screen reader; «Назад» by itself. */
  backLabel?: string;
  /** The right end of the row. */
  children?: ReactNode;
}

const BackHeader = ({ title, backLabel, children }: BackHeaderProps) => {
  const { t } = useTranslation();
  const goBack = useGoBack();
  return (
    <div className="back-header sticky z-30 flex items-center gap-1">
      <button
        type="button"
        onClick={goBack}
        aria-label={backLabel ?? t('levelProgress.back')}
        className="-ml-2.5 flex h-11 w-11 flex-none cursor-pointer items-center justify-center rounded-full text-ink hover:bg-black/5
          focus-visible:outline-2 focus-visible:outline-signal"
      >
        <IoChevronBack size={22} aria-hidden="true" />
      </button>
      <h1 className="m-0 min-w-0 flex-1 truncate text-[19px] font-extrabold tracking-[-0.02em] text-ink lg:text-[28px]">{title}</h1>
      {children}
    </div>
  );
};

export default BackHeader;
