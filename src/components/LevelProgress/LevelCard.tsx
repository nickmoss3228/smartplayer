import { IoMusicalNotesOutline } from 'react-icons/io5';
import React from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { isPlainClick } from '../../utils/plainClick';
import type { Theme } from '../../types/LevelProgress';
import { useComicFocus } from '../../modules/comics/useComicFocus';
import { imageCors } from '../../services/preload';

interface Props {
  level: number;
  index: number;
  status: string;
  isCompleted: boolean;
  isLocked: boolean;
  /** The lock is the sign-up wall: say so instead of a bare "Locked". */
  signupLock?: boolean;
  /**
   * How many parts play in full without owning the story. Drives the FREE
   * badge, for guests and signed-in non-owners alike — both get the same
   * allowance. 0 when the story is owned, so an owner sees no badges.
   */
  freeParts: number;
  /** When set, part 1 is a timed preview and wears a seconds badge instead. */
  previewSeconds: number | null;
  trackTitle: string;
  comicSrc: string | undefined;
  theme: Theme;
  /** The part's player URL. */
  href: string;
  onClick: (level: number) => void;
}

const getStatusRingClass = (status: string) => {
  switch (status) {
    case 'completed':    return 'ring-2 ring-green-400/80';
    case 'lastListened': return 'ring-2 ring-white/50';
    default:             return 'ring-1 ring-white/20';
  }
};

export const LevelCard: React.FC<Props> = ({
  level, index, status, isCompleted, isLocked, signupLock = false,
  freeParts, previewSeconds, trackTitle, comicSrc, theme, href, onClick,
}) => {
  const { t } = useTranslation();

  const isFree = level <= freeParts;
  const isPreview = !isFree && previewSeconds !== null && level === 1;
  // Phone tiles show one whole panel, so no gutter runs under the caption
  // (App.css .comic-focus); desktop keeps the whole-page crop.
  const { focus, ready } = useComicFocus(comicSrc);
  const focusVars = focus
    ? ({
        '--fx': focus.x,
        '--fy': focus.y,
        '--fw': focus.w,
        '--fh': focus.h,
        '--fr': focus.aspect,
      } as React.CSSProperties)
    : undefined;

  return (
    // A real link to the part's player URL, so it can be opened in a new tab
    // and crawled. A plain click keeps the old behaviour (preview, paywall or
    // login sheet); the player and server handle a locked part opened directly.
    <Link
      to={href}
      onClick={(e) => {
        if (!isPlainClick(e)) return;
        e.preventDefault();
        onClick(level);
      }}
      className="group w-full cursor-pointer appearance-none border-0 bg-transparent p-0 text-left animate-scale-in flex min-h-0 flex-col gap-2 transition-transform duration-300 hover:-translate-y-1 active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal"
      style={{ animationDelay: `${index * 50}ms` }}
    >
      {/* Cover — fills the grid cell, whatever shape the screen leaves it */}
      <div
        className={`
          comic-focus relative w-full flex-1 min-h-0 rounded-card overflow-hidden
          bg-gradient-to-br from-white/30 to-white/10 transition-shadow duration-300
          ${getStatusRingClass(status)}
        `}
      >
        {/* The part to pick up from: a steady border in the difficulty's colour
            and a "Continue" badge (below). It used to blink without end. */}
        {status === 'lastListened' && (
          <div
            aria-hidden
            className={`absolute inset-0 rounded-card z-20 pointer-events-none border-[3px] ${theme.lastListenedBorder}`}
          />
        )}

        {/* The panel again, blurred, behind the edges the fitted panel leaves */}
        {comicSrc && focus && (
          <img
            crossOrigin={imageCors(comicSrc)}
            src={comicSrc}
            alt=""
            aria-hidden
            draggable={false}
            data-focus="bg"
            style={focusVars}
            className="absolute"
          />
        )}

        {/* Artwork */}
        {comicSrc ? (
          <img
            crossOrigin={imageCors(comicSrc)}
            src={comicSrc}
            alt={trackTitle}
            draggable={false}
            data-focus={focus ? 'fg' : undefined}
            style={focusVars}
            className={`
              w-full h-full object-cover object-center
              ${focus ? '' : 'scale-[1.35]'} md:scale-[1.65] md:group-hover:scale-[1.82]
              transition-[scale,opacity] duration-500 ease-out
              ${ready ? 'opacity-100' : 'opacity-0'}
              ${isLocked ? 'brightness-50' : ''}
            `}
          />
        ) : (
          <div
            className={`w-full h-full flex items-center justify-center bg-gradient-to-br ${theme.progressGradient} opacity-70`}
          >
            <IoMusicalNotesOutline size={36} className="text-white/60" aria-hidden />
          </div>
        )}

        {/* Lock overlay */}
        {isLocked && (
          // On phones the part's title sits on the art (up to two lines at the
          // bottom), so the lock centres in the space above it, not over it.
          <div className="absolute inset-0 flex flex-col items-center justify-center rounded-card z-10 gap-1.5 max-md:pb-9">
            <svg
              xmlns="http://www.w3.org/2000/svg"
              className="w-6 h-6 md:w-7 md:h-7 text-white/95 drop-shadow"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
              <path d="M7 11V7a5 5 0 0 1 10 0v4" />
            </svg>
            {signupLock ? (
              <span className="max-w-[90%] text-center text-[12px] font-semibold leading-tight text-white drop-shadow">
                {t('signupWall.lockLabel')}
              </span>
            ) : (
              <span className="font-mono text-white/90 text-[12px] tracking-[0.08em] uppercase drop-shadow">
                {t('paywall.locked')}
              </span>
            )}
          </div>
        )}

        {/* Number / checkmark badge; on the part to resume it widens into "N · Continue" */}
        {!isLocked && status === 'lastListened' && !isCompleted && (
          <div className="absolute top-2 left-2 z-30 flex h-7 items-center gap-1.5 rounded-full bg-white px-2.5 text-xs font-bold text-black">
            <span className="tabular-nums">{level}</span>
            <svg viewBox="0 0 24 24" fill="currentColor" className="h-3 w-3" aria-hidden>
              <path d="M8 5v14l11-7z" />
            </svg>
            {t('levelProgress.continue')}
          </div>
        )}
        {!isLocked && !(status === 'lastListened' && !isCompleted) && (
          <div
            className={`
              absolute top-2 left-2 w-7 h-7 rounded-full z-10
              flex items-center justify-center text-xs font-bold
              ${isCompleted ? 'bg-green-500 text-white' : 'bg-white/90 text-black/80'}
            `}
          >
            {isCompleted ? (
              <svg
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="3"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="w-4 h-4"
              >
                <polyline points="20 6 9 17 4 12" />
              </svg>
            ) : (
              level
            )}
          </div>
        )}

        {/* FREE / preview badge */}
        {(isFree || isPreview) && (
          <div className="font-mono absolute top-2 right-2 z-10 bg-gray-900 text-white text-[12px] px-1.5 py-0.5 rounded-chip tracking-[0.08em] uppercase">
            {isFree ? t('trial.free') : t('shelf.previewBadge', { seconds: previewSeconds })}
          </div>
        )}
        {/* Title on the art — phone tiles are too short for a line under them */}
        <div
          className={`md:hidden absolute inset-x-0 bottom-0 z-10 px-2 pt-5 pb-1.5
            bg-gradient-to-t from-black/80 to-transparent
            text-xs font-bold leading-tight line-clamp-2 ${isLocked ? 'text-white/60' : 'text-white'}`}
        >
          {trackTitle}
        </div>
      </div>

      {/* Title */}
      <div
        className={`max-md:hidden flex-none text-sm font-medium leading-tight line-clamp-2 min-h-[2lh] px-0.5 transition-colors ${
          isLocked ? 'text-black/35' : 'text-black/80'
        }`}
      >
        {trackTitle}
      </div>
    </Link>
  );
};
