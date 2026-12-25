import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { IoBookOutline, IoCheckmark, IoLockClosed, IoPlay } from 'react-icons/io5';
import type { DifficultySlug, StoryGroup } from '../../types/storyGroups';
import { useComicFocus } from '../../modules/comics/useComicFocus';
import { imageCors, isImageLoaded, rememberImage } from '../../services/preload';
import { isPlainClick } from '../../utils/plainClick';
import { buttonBase, buttonTone } from '../ui/buttonStyles';
import { LONG_STORY, comicPage, panelCover, type Panel, type Slot } from './comicPage';

/**
 * One story on the lessons page, drawn as a comic page with a panel per part.
 *
 * It replaced a cover with a name on it, which gave no sign that a story has
 * ten parts inside. The count is now the shape of the card, and every panel is
 * a real link to its part, so the shelf is also the way in. Like the tiles on
 * the story's own page, a panel past the first opens the card to read before
 * listening; the button skips it. The story's page is behind the title.
 */

type PartState = 'done' | 'next' | 'open' | 'preview' | 'locked';

interface Props {
  story: StoryGroup;
  difficulty: DifficultySlug;
  /** Level accent, from themes.levelprogress. */
  accent: string;
  /** Numbers of the parts this learner has passed. */
  completed: number[];
  slot: Slot;
  index: number;
  /** The one story whose button is the page's filled one. */
  lead: boolean;
  /** Locked parts open with an account: say so once, under the title. */
  signupLock: boolean;
  /** The characters' faces, drawn on a long story's card. */
  cast?: ReactNode;
  /** A press on a part that plays, just before the link is followed. */
  onOpenPart: (part: number) => void;
  /** A press on a panel past the first: show its card. The link is not followed. */
  onPreviewPart: (part: number) => void;
  /** The learner is about to press a panel; a chance to fetch its card early. */
  onNearPanel?: () => void;
  /** A press on a part that does not. The link is not followed. */
  onLockedPart: (part: number) => void;
}

/**
 * True once the element is close to the screen; pages are ~300 KB each.
 * `now`: from the first frame, for a card whose pictures have already arrived.
 */
function useNear<T extends HTMLElement>(now: boolean) {
  const ref = useRef<T>(null);
  const [near, setNear] = useState(() => now || typeof IntersectionObserver === 'undefined');
  useEffect(() => {
    const el = ref.current;
    if (near || !el) return;
    const observer = new IntersectionObserver(
      (entries) => entries.some((entry) => entry.isIntersecting) && setNear(true),
      { rootMargin: '400px 0px' },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [near]);
  return { ref, near };
}

const PanelArt = ({ src, panel, dimmed }: { src: string; panel: Panel; dimmed: boolean }) => {
  const { focus, ready } = useComicFocus(src, { everywhere: true, tall: panel.aspect < 1.15 });
  // Already here: drawn in the same frame as the card. Otherwise it fades in when it
  // arrives, over the panel's grey, instead of popping out of a black box.
  const [early] = useState(() => isImageLoaded(src));
  const [arrived, setArrived] = useState(early);
  return (
    // The hover zoom is on this layer, so it never fights the image's own size.
    <span className="absolute inset-0 block transition-transform duration-300 ease-out group-hover:scale-105">
      <img
        crossOrigin={imageCors(src)}
        src={src}
        alt=""
        draggable={false}
        decoding={early ? 'sync' : 'async'}
        onLoad={(e) => {
          rememberImage(src, e.currentTarget);
          setArrived(true);
        }}
        style={focus ? panelCover(focus, panel.aspect) : undefined}
        className={`absolute max-w-none transition-opacity duration-300 ${
          focus ? '' : 'inset-0 h-full w-full object-cover object-[50%_25%]'
        } ${ready && arrived ? 'opacity-100' : 'opacity-0'} ${dimmed ? 'brightness-50' : ''}`}
      />
    </span>
  );
};

const Badge = ({ number, state, previewSeconds }: { number: number; state: PartState; previewSeconds?: number | null }) => {
  const { t } = useTranslation();
  const base = 'flex h-6 min-w-6 items-center justify-center rounded-full text-[13px] font-bold leading-none tabular-nums';
  if (state === 'done') {
    return (
      <span className={`${base} bg-[var(--level-accent)] text-ink`}>
        <IoCheckmark size={15} aria-hidden="true" />
      </span>
    );
  }
  if (state === 'locked') {
    return (
      <span className={`${base} bg-ink text-white`}>
        <IoLockClosed size={12} aria-hidden="true" />
      </span>
    );
  }
  return (
    <span className={`${base} gap-1 whitespace-nowrap bg-white text-ink ${state === 'open' ? '' : 'px-2'}`}>
      {number}
      {state === 'next' && <IoPlay size={10} aria-hidden="true" />}
      {state === 'preview' && <> · {t('shelf.previewBadge', { seconds: previewSeconds })}</>}
    </span>
  );
};

export const ComicStoryCard = ({
  story, difficulty, accent, completed, slot, index, lead, signupLock, cast,
  onOpenPart, onPreviewPart, onNearPanel, onLockedPart,
}: Props) => {
  const { t } = useTranslation();

  const total = Math.max(1, story.totalTracks);
  const long = total >= LONG_STORY;
  const phone = slot.form === 'phone';
  const page = useMemo(() => comicPage(total, slot.form, slot.height), [total, slot.form, slot.height]);

  const numbers = Array.from({ length: total }, (_, i) => i + 1);
  const passed = numbers.filter((n) => completed.includes(n));
  const next = numbers.find((n) => !completed.includes(n)) ?? null;
  const started = passed.length > 0 && next !== null;

  // Decided by the server and carried on the list response.
  const isPreview = (n: number) => story.locked === true && n === 1 && !(story.freeParts ?? 0) && Boolean(story.previewSeconds);
  const isLocked = (n: number) => story.locked === true && n > (story.freeParts ?? 0) && !isPreview(n);
  const stateOf = (n: number): PartState => {
    if (isLocked(n)) return 'locked';
    if (completed.includes(n)) return 'done';
    if (isPreview(n)) return 'preview';
    return n === next && (started || long) ? 'next' : 'open';
  };

  const cards = new Map((story.parts ?? []).map((part) => [part.number, part]));
  const { ref, near } = useNear<HTMLElement>(
    numbers.every((n) => isImageLoaded(cards.get(n)?.comicUrl || story.cover)),
  );
  const titleOf = (n: number) => cards.get(n)?.title || t('list.part', { number: n });
  const hrefOf = (n: number) => `/levels/${difficulty}/${story.slug}/${n}`;
  const press = (n: number, from: 'panel' | 'button') => (e: React.MouseEvent) => {
    if (!isPlainClick(e)) return;
    if (!isLocked(n) && (from === 'button' || n === 1)) return onOpenPart(n);
    e.preventDefault();
    if (isLocked(n)) onLockedPart(n);
    else onPreviewPart(n);
  };

  const lockedParts = numbers.filter(isLocked);
  const outline = started && next !== null && !isLocked(next) ? page.panels[next - 1].corners : null;
  const buttonLabel = t(started ? 'levelProgress.continue' : 'list.start');

  return (
    <article
      ref={ref}
      className="flex min-w-0 flex-col rounded-card border border-line bg-white p-1.5 animate-scale-in"
      style={{ '--level-accent': accent, animationDelay: `${Math.min(index, 7) * 55}ms` } as CSSProperties}
    >
      <div
        className="relative w-full overflow-hidden rounded-tile"
        style={{ aspectRatio: `${page.width} / ${page.height}` }}
      >
        {page.panels.map((panel, i) => {
          const n = i + 1;
          const state = stateOf(n);
          const src = cards.get(n)?.comicUrl || story.cover;
          // Long stories name a panel on hover or focus: ten captions at once
          // would cover the art. The part to pick up from is always named.
          const named = !long || (state === 'next' && started);
          return (
            <Link
              key={n}
              to={hrefOf(n)}
              onClick={press(n, 'panel')}
              onPointerEnter={onNearPanel}
              onFocus={onNearPanel}
              aria-label={[
                t('list.part', { number: n }),
                cards.get(n)?.title,
                state === 'done' && t('list.partDone'),
                state === 'locked' && t(signupLock ? 'signupWall.lockLabel' : 'paywall.locked'),
              ].filter(Boolean).join(', ')}
              className={`group absolute block ${src ? 'bg-[#cfd6dd]' : 'bg-ink'} focus-visible:z-10 focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-signal`}
              style={{
                left: `${panel.left}%`,
                top: `${panel.top}%`,
                width: `${panel.width}%`,
                height: `${panel.height}%`,
                clipPath: panel.clip,
              }}
            >
              {src ? (
                near && <PanelArt key={src} src={src} panel={panel} dimmed={state === 'locked'} />
              ) : (
                <span className="absolute inset-0 flex items-center justify-center text-white/40">
                  <IoBookOutline size={26} aria-hidden="true" />
                </span>
              )}
              <span
                className="absolute"
                style={{
                  left: `calc(${panel.inset.badgeLeft.toFixed(1)}% + 7px)`,
                  top: `calc(${panel.inset.badgeTop.toFixed(1)}% + 7px)`,
                }}
              >
                <Badge number={n} state={state} previewSeconds={story.previewSeconds} />
              </span>
              <span
                className={`absolute flex ${
                  named ? '' : 'opacity-0 transition-opacity duration-150 group-hover:opacity-100 group-focus-visible:opacity-100'
                }`}
                style={{
                  left: `calc(${panel.inset.left.toFixed(1)}% + 7px)`,
                  right: `calc(${panel.inset.right.toFixed(1)}% + 7px)`,
                  bottom: `calc(${panel.inset.bottom.toFixed(1)}% + 7px)`,
                }}
              >
                <span className="min-w-0 rounded-chip bg-ink px-2 py-1 text-[13px] font-semibold leading-tight text-white">
                  {titleOf(n)}
                </span>
              </span>
            </Link>
          );
        })}

        {/* Drawn over the page, because a clipped panel cannot carry a border. */}
        {outline && (
          <svg
            aria-hidden="true"
            viewBox={`0 0 ${page.width} ${page.height}`}
            className="pointer-events-none absolute inset-0 h-full w-full"
          >
            <polygon
              points={outline
                .map(([x, y], i) => `${x + (i === 0 || i === 3 ? 2 : -2)},${y + (i < 2 ? 2 : -2)}`)
                .join(' ')}
              fill="none"
              stroke="var(--level-accent)"
              strokeWidth={4}
            />
          </svg>
        )}
      </div>

      <div className="flex flex-1 flex-col gap-3 px-3 pt-4 pb-3">
        <div className={`flex justify-between gap-3.5 ${phone ? 'flex-col' : 'flex-wrap items-center'}`}>
          <div className="flex min-w-0 items-center justify-between gap-3">
            <div className="flex min-w-0 flex-col gap-1.5">
              <h3 className={`m-0 font-extrabold tracking-tight text-balance leading-tight ${long ? 'text-[22px] md:text-2xl' : 'text-lg'}`}>
                <Link
                  to={`/levels/${difficulty}/${story.slug}`}
                  className="-my-3 block py-3 text-ink underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal"
                >
                  {story.title}
                </Link>
              </h3>
              <p className="m-0 font-mono text-[12px] uppercase tracking-[0.08em] text-dim">
                {t('shelf.parts', { count: total })}
                {passed.length > 0 && <> · {t('list.donePartsCount', { count: passed.length })}</>}
              </p>
            </div>
            {long && phone && cast}
          </div>

          {long && (
            <div className="flex min-w-0 items-center gap-4">
              {!phone && cast}
              {next !== null && (
                <Link
                  to={hrefOf(next)}
                  onClick={press(next, 'button')}
                  className={`${buttonBase} h-12 min-w-0 px-6 ${lead ? buttonTone.primary : buttonTone.secondary} ${phone ? 'w-full' : ''}`}
                >
                  <IoPlay size={14} className="flex-none" aria-hidden="true" />
                  {/* A phone has no hover to name the panel, so its button does. */}
                  <span className="truncate">{phone ? `${buttonLabel}: ${titleOf(next)}` : buttonLabel}</span>
                </Link>
              )}
            </div>
          )}
        </div>

        {/* Said once per story rather than on every locked panel. */}
        {signupLock && long && lockedParts.length > 0 && (
          <p className="m-0 flex items-center gap-2 text-sm text-dim">
            <IoLockClosed size={13} className="flex-none" aria-hidden="true" />
            {t(lockedParts.length > 1 ? 'list.lockedRange' : 'list.lockedOne', {
              from: lockedParts[0],
              to: lockedParts[lockedParts.length - 1],
            })}
          </p>
        )}
      </div>
    </article>
  );
};

export default ComicStoryCard;
