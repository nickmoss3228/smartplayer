// components/Home/HubMonoCards.tsx
//
// The hub's lower cards: this week, milk and cream, the копилка and the
// certificate. They are drawn in black and white, like the level tiles above
// them: plain black cards, white type, the house props in greyscale (no
// pictures behind the words: they were hard to read over). Each card is one button that
// opens a sheet with the details (components/Sheet), so the hub stays a page
// of pictures and the numbers and explanations live one tap away.

import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { IoBookmark, IoCheckmarkCircle, IoChevronForward, IoEllipseOutline, IoFlame, IoFlameOutline } from 'react-icons/io5';
import Sheet from '../Sheet/Sheet';
import { buttonPrimary, buttonSecondary } from '../ui/buttonStyles';
import { CURRENCIES, ICE_CREAM_META, SHELF_LIFE_DAYS } from '../../config/currencies';
import { useWallet } from '../../context/WalletContext';
import { useKopilkaSummary } from '../../auth/Dashboard/useKopilkaSummary';
import { JarDrawing } from '../../modules/vocab/JarIcon';
import LevelLine from '../Testing/LevelLine';
import { TEST_LEVELS } from '../../modules/testing/testLevels';
import milkGlassArt from '../../assets/house/milk_glass.webp';
import milkChurnArt from '../../assets/house/milk_churn.webp';

const DAY_MS = 86_400_000;

/** Each currency as its prop from the penguin's house (assets/house). */
const COIN_ART: Record<string, string> = {
  bitAward: milkGlassArt,
  cream: milkChurnArt,
};

// ── Shared pieces ────────────────────────────────────────────────────────────

const monoSurface =
  'bg-[radial-gradient(120%_100%_at_0%_0%,#2b2b2b_0%,#141414_55%,#0a0a0a_100%)] shadow-[inset_0_1px_0_rgb(255_255_255/0.12)]';

const eyebrowOnDark = 'block font-mono text-[12px] uppercase tracking-[0.08em] text-white/65';

/**
 * A whole card as one button: it presses in a little on a tap and opens its
 * sheet. The chevron in the corner says there is more behind it.
 */
const MonoCardButton = ({
  onClick,
  label,
  className = '',
  children,
}: {
  onClick: () => void;
  label: string;
  className?: string;
  children: ReactNode;
}) => (
  <button
    type="button"
    onClick={onClick}
    aria-haspopup="dialog"
    aria-label={label}
    className={`group relative flex h-full w-full flex-col overflow-hidden rounded-card text-left text-white
      transition-transform duration-200 active:scale-[0.98]
      focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal ${className}`}
  >
    {children}
    <span
      aria-hidden="true"
      className="hub-chip-glass absolute right-2.5 top-2.5 z-10 flex h-7 w-7 items-center justify-center rounded-full
        transition-transform group-hover:translate-x-0.5"
    >
      <IoChevronForward size={14} />
    </span>
  </button>
);

/**
 * A sheet's heading, its body, and a quiet close at the bottom. Portalled to
 * <body>: the hub's cards sit inside fade-in wrappers whose animation makes
 * them the containing block for anything `position: fixed`, so a sheet
 * rendered in place opened inside its card, under the cards after it.
 */
const HubSheet = ({
  onClose,
  title,
  eyebrow,
  children,
}: {
  onClose: () => void;
  title: string;
  eyebrow?: string;
  children: ReactNode;
}) => {
  const { t } = useTranslation();
  const titleId = useId();
  const closeRef = useRef<HTMLButtonElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  // Escape to close, focus on the close button while open, and focus back on
  // the card that opened it: the same contract as the Dashboard's sheets.
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    closeRef.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseRef.current();
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      opener?.focus?.({ preventScroll: true });
    };
  }, []);

  return createPortal(
    <Sheet onClose={onClose} labelledBy={titleId}>
      <div className="max-h-[80dvh] overflow-y-auto p-5 sm:p-6">
        {eyebrow && <p className="m-0 font-mono text-[12px] uppercase tracking-[0.08em] text-dim">{eyebrow}</p>}
        <h2 id={titleId} className="m-0 mt-1 text-xl font-extrabold tracking-[-0.02em] text-ink">
          {title}
        </h2>
        <div className="mt-4">{children}</div>
        <button
          ref={closeRef}
          type="button"
          onClick={onClose}
          className="mt-3 h-10 w-full text-sm text-dim transition-colors hover:text-ink"
        >
          {t('hub.close')}
        </button>
      </div>
    </Sheet>,
    document.body,
  );
};

// ── This week + milk and cream ───────────────────────────────────────────────

/** The run of days and today's parts against the daily goal (the profile page's numbers). */
export interface WeekHabit {
  /** Days in a row; null until it is known. */
  streak: number | null;
  today: number;
  goal: number;
}

export const WeekCard = ({ parts, perDay, weekStart, habit }: { parts: number; perDay: number[]; weekStart: number; habit: WeekHabit }) => {
  const [open, setOpen] = useState<'week' | 'coins' | null>(null);
  const close = () => setOpen(null);

  return (
    // Two cards side by side at every width.
    <div className="grid h-full grid-cols-2 gap-3">
      <WeekChartCard parts={parts} perDay={perDay} weekStart={weekStart} habit={habit} onOpen={() => setOpen('week')} />
      <CoinsCard onOpen={() => setOpen('coins')} />
      {open === 'week' && <WeekSheet parts={parts} perDay={perDay} weekStart={weekStart} habit={habit} onClose={close} />}
      {open === 'coins' && <CoinsSheet onClose={close} />}
    </div>
  );
};

const todayIndex = (weekStart: number) => Math.floor((Date.now() - weekStart) / DAY_MS);
// Noon, so a clock change inside the week never moves a label to the next day.
const dayDate = (weekStart: number, i: number) => new Date(weekStart + i * DAY_MS + 12 * 3_600_000);

/**
 * This week as seven bars, Monday first, today's outlined. Bars are parts per
 * day, scaled to the busiest day; an empty day keeps a short stub so the week
 * still reads as seven days.
 */
const WeekChartCard = ({
  parts,
  perDay,
  weekStart,
  habit,
  onOpen,
}: {
  parts: number;
  perDay: number[];
  weekStart: number;
  habit: WeekHabit;
  onOpen: () => void;
}) => {
  const { t, i18n } = useTranslation();
  const max = Math.max(1, ...perDay);
  const today = todayIndex(weekStart);
  const dayName = new Intl.DateTimeFormat(i18n.language.startsWith('en') ? 'en' : 'ru', { weekday: 'narrow' });
  const count = t('hub.week.parts', { count: parts });
  const streakLine = habit.streak === null ? null : habit.streak > 0 ? t('profile.streak.days', { count: habit.streak }) : t('hub.week.noStreak');
  const goalLine = t('hub.week.goal', { done: habit.today, goal: habit.goal });
  const label = [`${t('hub.week.title')}: ${count}`, streakLine, goalLine].filter(Boolean).join('. ');

  return (
    <MonoCardButton onClick={onOpen} label={label} className={`px-3.5 py-3 ${monoSurface}`}>
      <span className={`relative ${eyebrowOnDark}`}>{t('hub.week.title')}</span>
      <span className="relative mt-1 block pr-6 text-2xl font-extrabold leading-tight tabular-nums">{count}</span>
      <HabitLines habit={habit} className="mt-2 text-white/85" />
      <span className="relative mt-auto flex items-end gap-1 pt-3" aria-hidden="true">
        {perDay.map((n, i) => {
          const isToday = i === today;
          return (
            <span key={i} className="flex flex-1 flex-col items-center gap-1">
              <span className="flex h-10 w-full items-end">
                <span
                  className={`w-full rounded-full ${
                    n > 0 ? 'bg-gradient-to-t from-neutral-400 to-white shadow-[0_0_10px_rgb(255_255_255/0.35)]' : 'bg-white/15'
                  } ${isToday ? 'ring-1 ring-white ring-offset-1 ring-offset-[#141414]' : ''}`}
                  style={{ height: n > 0 ? `${Math.max(18, (n / max) * 100)}%` : '4px' }}
                />
              </span>
              <span className={`text-[12px] font-semibold uppercase leading-none ${isToday ? 'text-white' : 'text-white/65'}`}>
                {dayName.format(dayDate(weekStart, i))}
              </span>
            </span>
          );
        })}
      </span>
    </MonoCardButton>
  );
};

/** «3 дня подряд» with a flame, «Цель дня: 1 из 2» with a tick once it is met. */
const HabitLines = ({ habit, className = '' }: { habit: WeekHabit; className?: string }) => {
  const { t } = useTranslation();
  const met = habit.today >= habit.goal;
  const Flame = habit.streak ? IoFlame : IoFlameOutline;
  const Goal = met ? IoCheckmarkCircle : IoEllipseOutline;
  return (
    <span className={`flex flex-col gap-1 text-[13px] font-semibold leading-snug ${className}`}>
      {habit.streak !== null && (
        <span className="flex items-center gap-1.5">
          <Flame size={15} className="flex-none" aria-hidden="true" />
          {habit.streak > 0 ? t('profile.streak.days', { count: habit.streak }) : t('hub.week.noStreak')}
        </span>
      )}
      <span className="flex items-center gap-1.5 tabular-nums">
        <Goal size={15} className="flex-none" aria-hidden="true" />
        {t('hub.week.goal', { done: habit.today, goal: habit.goal })}
      </span>
    </span>
  );
};

/** The week day by day, with a way to the full statistics on the profile page. */
const WeekSheet = ({
  parts,
  perDay,
  weekStart,
  habit,
  onClose,
}: {
  parts: number;
  perDay: number[];
  weekStart: number;
  habit: WeekHabit;
  onClose: () => void;
}) => {
  const { t, i18n } = useTranslation();
  const max = Math.max(1, ...perDay);
  const today = todayIndex(weekStart);
  const dayName = new Intl.DateTimeFormat(i18n.language.startsWith('en') ? 'en' : 'ru', { weekday: 'long' });

  return (
    <HubSheet onClose={onClose} eyebrow={t('hub.week.title')} title={t('hub.week.parts', { count: parts })}>
      <HabitLines habit={habit} className="-mt-2 mb-4 text-ink" />
      {parts === 0 && <p className="m-0 mb-4 text-sm leading-relaxed text-dim">{t('hub.week.empty')}</p>}
      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        {perDay.map((n, i) => {
          const isToday = i === today;
          const future = i > today;
          return (
            <li key={i} className={`flex items-center gap-3 ${future ? 'opacity-40' : ''}`}>
              <span className={`w-36 flex-none text-sm capitalize ${isToday ? 'font-bold text-ink' : 'text-dim'}`}>
                {dayName.format(dayDate(weekStart, i))}
                {isToday && <span className="ml-1 text-[12px] font-semibold normal-case text-ink">· {t('hub.week.today')}</span>}
              </span>
              <span className="h-2 flex-1 overflow-hidden rounded-full bg-black/[0.06]" aria-hidden="true">
                <span className="block h-full rounded-full bg-ink" style={{ width: `${(n / max) * 100}%` }} />
              </span>
              <span className="w-6 flex-none text-right text-sm font-bold tabular-nums text-ink">{n}</span>
            </li>
          );
        })}
      </ul>
      <Link to="/dashboard" className={`${buttonSecondary} mt-5 w-full`}>
        {t('hub.week.allStats')}
      </Link>
    </HubSheet>
  );
};

/** The balance: each currency as its house prop, in greyscale, on a glass pill. */
const CoinsCard = ({ onOpen }: { onOpen: () => void }) => {
  const { t } = useTranslation();
  const { wallet } = useWallet();
  const summary = CURRENCIES.map(({ key, labelKey }) => `${t(labelKey)}: ${wallet ? wallet[key] : '–'}`).join(', ');

  return (
    <MonoCardButton onClick={onOpen} label={`${t('hub.week.earned')}: ${summary}`} className={`px-3 py-3 ${monoSurface}`}>
      <span className={`relative ${eyebrowOnDark}`}>{t('hub.week.earned')}</span>
      <span className="relative mt-2 flex flex-1 flex-col justify-center gap-1.5">
        {CURRENCIES.map(({ key, labelKey }) => (
          <span key={key} className="hub-chip-glass flex w-full items-center gap-2 rounded-full py-1 pl-1 pr-3">
            <span className="flex h-8 w-8 flex-none items-center justify-center rounded-full bg-black/35">
              <img src={COIN_ART[key]} alt="" aria-hidden="true" className="h-7 w-7 object-contain grayscale contrast-125" />
            </span>
            <span className="min-w-0">
              <span className="block text-[17px] font-extrabold leading-none tabular-nums">{wallet ? wallet[key] : '–'}</span>
              <span className="mt-0.5 block truncate text-[12px] leading-none text-white/70">{t(labelKey)}</span>
            </span>
          </span>
        ))}
      </span>
    </MonoCardButton>
  );
};

/** Where milk and cream come from, how long they keep, and ice cream. */
const CoinsSheet = ({ onClose }: { onClose: () => void }) => {
  const { t } = useTranslation();
  const { wallet } = useWallet();
  const IceCream = ICE_CREAM_META.icon;

  return (
    <HubSheet onClose={onClose} eyebrow={t('hub.week.earned')} title={t('hub.coins.title')}>
      <ul className="m-0 flex list-none flex-col gap-3 p-0">
        {CURRENCIES.map(({ key, labelKey }) => (
          <li key={key} className="flex gap-3 rounded-tile border border-line p-3">
            <span className="flex h-12 w-12 flex-none items-center justify-center rounded-full bg-room">
              <img src={COIN_ART[key]} alt="" aria-hidden="true" className="h-10 w-10 object-contain grayscale contrast-125" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="flex items-baseline justify-between gap-2">
                <span className="text-[15px] font-bold text-ink">{t(labelKey)}</span>
                <span className="text-xl font-extrabold tabular-nums text-ink">{wallet ? wallet[key] : '–'}</span>
              </span>
              <span className="mt-1 block text-[13px] leading-snug text-dim">{t(`hub.week.from.${key}`)}</span>
              {key in SHELF_LIFE_DAYS && (
                <span className="mt-1 block text-[12px] font-semibold text-ink/70">
                  {t('hub.coins.stale', { count: SHELF_LIFE_DAYS[key as keyof typeof SHELF_LIFE_DAYS] })}
                </span>
              )}
            </span>
          </li>
        ))}
        <li className="flex gap-3 rounded-tile border border-line p-3">
          <span className="flex h-12 w-12 flex-none items-center justify-center rounded-full bg-room text-ink">
            <IceCream size={24} aria-hidden="true" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="text-[15px] font-bold text-ink">{t(ICE_CREAM_META.labelKey)}</span>
            <span className="mt-1 block text-[13px] leading-snug text-dim">{t('hub.week.from.iceCream')}</span>
            <span className="mt-1 block text-[12px] font-semibold text-ink/70">{t('hub.coins.iceCreamNow')}</span>
          </span>
        </li>
      </ul>
      <Link to="/house" className={`${buttonPrimary} mt-5 w-full`}>
        {t('house.card.enter')}
      </Link>
    </HubSheet>
  );
};

// ── Копилка ──────────────────────────────────────────────────────────────────

const SHEET_CHIPS = 12;

export const KopilkaHubCard = () => {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const { count, chips, rest, markCount } = useKopilkaSummary(SHEET_CHIPS);
  const words = t('kopilka.words', { count });
  const cardChips = chips.slice(0, 3);
  const cardRest = Math.max(0, count - cardChips.length);

  return (
    <>
      <MonoCardButton onClick={() => setOpen(true)} label={`${t('kopilka.title')}: ${words}`} className={`min-h-[150px] ${monoSurface}`}>
        <JarDrawing tone="ink" fresh={Math.min(count, 3)} className="absolute bottom-4 right-5 h-[92px] w-[82px] opacity-80" />
        <span className="relative flex flex-1 flex-col p-4 sm:p-5">
          <span className={eyebrowOnDark}>{t('kopilka.title')}</span>
          <span className="mt-1 block text-2xl font-extrabold leading-tight tabular-nums">{words}</span>
          <span className="mt-0.5 flex items-center gap-1 text-[13px] text-white/75">
            <IoBookmark size={12} aria-hidden="true" />
            {t('kopilka.marks', { count: markCount })}
          </span>
          {cardChips.length > 0 && (
            <span className="mt-auto flex flex-wrap gap-1.5 pt-3">
              {cardChips.map((p) => (
                <span key={p.key} className="hub-chip-glass rounded-full px-2.5 py-1 text-[13px] font-semibold">
                  {p.word}
                </span>
              ))}
              {cardRest > 0 && (
                <span className="hub-chip-glass rounded-full px-2.5 py-1 text-[13px] font-semibold text-white/70">+{cardRest}</span>
              )}
            </span>
          )}
        </span>
      </MonoCardButton>
      {open && (
        <KopilkaSheet count={count} chips={chips} rest={rest} markCount={markCount} onClose={() => setOpen(false)} />
      )}
    </>
  );
};

const KopilkaSheet = ({
  count,
  chips,
  rest,
  markCount,
  onClose,
}: ReturnType<typeof useKopilkaSummary> & { onClose: () => void }) => {
  const { t } = useTranslation();
  const navigate = useNavigate();

  return (
    <HubSheet onClose={onClose} eyebrow={t('kopilka.title')} title={t('kopilka.words', { count })}>
      <div className="flex items-center gap-4">
        <JarDrawing fresh={3} className="h-[70px] w-[62px] flex-shrink-0 grayscale" />
        <div className="min-w-0">
          <p className="m-0 text-sm leading-relaxed text-dim">{t('kopilka.subtitle')}</p>
          <p className="m-0 mt-1 flex items-center gap-1 text-[13px] font-semibold text-ink">
            <IoBookmark size={12} aria-hidden="true" />
            {t('kopilka.marks', { count: markCount })}
          </p>
        </div>
      </div>

      {count === 0 ? (
        <>
          <p className="m-0 mt-4 text-sm leading-relaxed text-dim">{t('kopilka.emptyWords')}</p>
          <Link to="/levels" className={`${buttonPrimary} mt-4 w-full`}>
            {t('kopilka.emptyCtaLevels')}
          </Link>
        </>
      ) : (
        <>
          {chips.length > 0 && (
            <>
              <p className="m-0 mt-5 font-mono text-[12px] uppercase tracking-[0.08em] text-dim">{t('kopilka.recent')}</p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {chips.map((p) => (
                  <span key={p.key} className="rounded-chip border border-line bg-room px-2 py-1 text-[13px] font-semibold text-ink">
                    {p.word}
                  </span>
                ))}
                {rest > 0 && (
                  <span className="rounded-chip border border-line bg-room px-2 py-1 text-[13px] font-semibold text-dim">+{rest}</span>
                )}
              </div>
            </>
          )}
          <div className="mt-5 flex flex-col gap-2">
            <button type="button" onClick={() => navigate('/kopilka')} className={`${buttonPrimary} w-full`}>
              {t('kopilka.open')}
            </button>
            <button
              type="button"
              onClick={() => navigate('/kopilka#review')}
              disabled={markCount === 0}
              className={`${buttonSecondary} w-full`}
            >
              {markCount > 0 ? t('kopilka.repeatMarksCount', { count: markCount }) : t('kopilka.repeatMarks')}
            </button>
          </div>
        </>
      )}
    </HubSheet>
  );
};

// ── Certificate ──────────────────────────────────────────────────────────────

export const TestingHubCard = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);

  return (
    <>
      <MonoCardButton
        onClick={() => setOpen(true)}
        label={`${t('testing.card.eyebrow')}: ${t('testing.card.title')}`}
        className={`min-h-[150px] ${monoSurface}`}
      >
        <span className="relative flex flex-1 flex-col p-4 sm:p-5">
          <span className={eyebrowOnDark}>{t('testing.card.eyebrow')}</span>
          <span className="mt-auto block pt-6 text-xl font-extrabold leading-tight tracking-[-0.02em] sm:text-2xl">
            {t('testing.card.title')}
          </span>
          <span className="mt-1 block max-w-md text-[13px] leading-snug text-white/80">{t('testing.card.body')}</span>
          {/* The ladder, as decoration: the stops themselves are in the sheet. */}
          <span className="mt-3 flex gap-1.5" aria-hidden="true">
            {TEST_LEVELS.map((l) => (
              <span
                key={l.id}
                className="hub-chip-glass flex h-8 w-8 items-center justify-center rounded-full text-[12px] font-extrabold"
              >
                {l.id}
              </span>
            ))}
          </span>
        </span>
      </MonoCardButton>
      {open && (
        <HubSheet onClose={() => setOpen(false)} eyebrow={t('testing.card.eyebrow')} title={t('testing.card.title')}>
          <p className="m-0 text-sm leading-relaxed text-dim">{t('testing.card.body')}</p>
          <p className="m-0 mt-4 mb-3 text-[13px] font-semibold text-ink">{t('hub.testing.pick')}</p>
          <LevelLine compact onPick={(level) => navigate(`/testing?level=${level}`)} />
          <Link to="/testing" className={`${buttonPrimary} mt-5 w-full`}>
            {t('testing.card.open')}
          </Link>
        </HubSheet>
      )}
    </>
  );
};
