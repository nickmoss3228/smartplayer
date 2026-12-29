// pages/PenguinHouse.tsx: the penguin's room (/house).
//
// The home he lives in, with the live penguin in it (components/Room/RoomScene): the
// small log cabin with whatever has been bought for it (components/Room/cabinLiving.tsx),
// or the big house drawn in ArchiCAD (components/Room/archicadLiving.tsx).
// Both and everything in the cabin come from the shop on the home page (pages/Shop.tsx).
// In it:
// tap the floor and he walks there, tap the armchair and he sits, the fridge and
// he has a glass of milk, him and he jumps for joy. The buttons along the bottom
// ask him to do things (drink, sit, nap, warm up by the fire...). Left alone he
// potters about by himself.
// When he has no milk left he is hungry and sad, and the page points at a story.
// Every glass he drinks here comes out of the fridge: the milk goes down by one.
// Once, after the old house was replaced, it says how much milk the furniture
// bought for it came back as.
// Under the balances, the kitchen: churn milk into cream (cream keeps 30 days,
// milk only 7), make him an ice cream out of cream, and what goes stale next.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useGoBack } from '../hooks/useBackNav';
import { useTranslation } from 'react-i18next';
import { IoArrowBack, IoCartOutline, IoChevronDown, IoClose, IoHeadsetOutline } from 'react-icons/io5';
import { MilkIcon } from '../components/ui/MilkIcon';
import { LuChefHat } from 'react-icons/lu';
import { CHURN_COST, CURRENCIES, ICE_CREAM, ICE_CREAM_META, SHELF_LIFE_DAYS } from '../config/currencies';
import type { StaleSoon } from '../types/Wallet';
import { useWallet } from '../context/WalletContext';
import { usePenguin } from '../context/PenguinContext';
import { churnMilk, drinkMilk, eatIceCream, fetchHouse, saveHouseLook, type HouseResponse, type HouseState } from '../services/houseServices';
import { useAuth } from '../context/AuthContext';
import type { MascotAction, MascotExpression } from '../components/Mascot/mascotClips';
import RoomScene from '../components/Room/RoomScene';
import { ARCHICAD_LIVING } from '../components/Room/archicadLiving';
import { cabinLiving } from '../components/Room/cabinLiving';
import HouseLoading from '../components/Room/HouseLoading';
import { readHome, rememberHome } from '../modules/house/savedHome';
import RoomLookPicker from '../components/Room/RoomLookPicker';
import { roomLook, savedRoomLook, saveRoomLook, setRoomLook } from '../components/Room/roomLooks';
import { usePageTint } from '../hooks/usePageTint';
import { useViewportLift } from '../hooks/useViewportLift';

const token = () => localStorage.getItem('token') ?? '';
const refundSeenKey = (userId: string) => `malako.house.refundSeen.${userId}`;
function refundSeen(userId?: string) {
  try {
    return !userId || localStorage.getItem(refundSeenKey(userId)) === '1';
  } catch {
    return true;
  }
}

/** Whole local days from today to the day `iso` falls on: 0 today, 1 tomorrow. */
function daysUntil(iso: string) {
  const day = (d: Date) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
  return Math.max(0, Math.round((day(new Date(iso)) - day(new Date())) / 86_400_000));
}

const PenguinHouse = () => {
  const goBack = useGoBack();
  const { t } = useTranslation();
  usePageTint('#140c08');
  useViewportLift();
  const { setWalletDirect } = useWallet();
  const { look } = usePenguin();
  const { user } = useAuth();
  const [house, setHouse] = useState<HouseState | null>(null);
  const [failed, setFailed] = useState(false);
  const [refundClosed, setRefundClosed] = useState(false);
  const [cheer, setCheer] = useState(0);
  const [cheering, setCheering] = useState(false);
  const cheerTimer = useRef<number | undefined>(undefined);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const res = await fetchHouse(token());
        if (!alive) return;
        setHouse(res.house);
        setWalletDirect(res.wallet);
      } catch {
        // the room still shows; only the balances and his hunger are missing
        if (alive) setFailed(true);
      }
    })();
    return () => {
      alive = false;
    };
  }, [setWalletDirect]);

  useEffect(() => () => window.clearTimeout(cheerTimer.current), []);

  // a glass out of the fridge: the milk goes down at once, then the server's count
  const onDrink = useCallback(async () => {
    setHouse((h) => (h ? { ...h, milk: Math.max(0, h.milk - 1) } : h));
    try {
      const res = await drinkMilk(token());
      setHouse(res.house);
      setWalletDirect(res.wallet);
    } catch {
      try {
        const res = await fetchHouse(token());
        setHouse(res.house);
        setWalletDirect(res.wallet);
      } catch {
        /* offline: the next visit settles it */
      }
    }
  }, [setWalletDirect]);

  // the kitchen: churn cream, make an ice cream. One request at a time.
  const [busy, setBusy] = useState(false);
  const [kitchenError, setKitchenError] = useState(false);
  // the kitchen panel is closed until the balances are tapped
  const [kitchenOpen, setKitchenOpen] = useState(false);
  const runKitchen = useCallback(
    async (call: () => Promise<HouseResponse>, celebrate: boolean) => {
      setBusy(true);
      setKitchenError(false);
      try {
        const res = await call();
        setHouse(res.house);
        setWalletDirect(res.wallet);
        if (celebrate) {
          setCheer((n) => n + 1);
          setCheering(true);
          window.clearTimeout(cheerTimer.current);
          cheerTimer.current = window.setTimeout(() => setCheering(false), 2200);
        }
      } catch {
        setKitchenError(true);
        try {
          const res = await fetchHouse(token());
          setHouse(res.house);
          setWalletDirect(res.wallet);
        } catch {
          /* offline: the next visit settles it */
        }
      } finally {
        setBusy(false);
      }
    },
    [setWalletDirect],
  );
  const onChurn = () => runKitchen(() => churnMilk(token()), false);
  const onIceCream = () => runKitchen(() => eatIceCream(token()), true);

  const when = (s: StaleSoon) => {
    const n = daysUntil(s.expiresAt);
    return n === 0 ? t('house.kitchen.today') : n === 1 ? t('house.kitchen.tomorrow') : t('house.kitchen.inDays', { count: n });
  };

  const refund = house?.furnitureRefund ?? 0;
  const showRefund = refund > 0 && !refundClosed && !refundSeen(user?.id);
  const closeRefund = () => {
    setRefundClosed(true);
    try {
      if (user?.id) localStorage.setItem(refundSeenKey(user.id), '1');
    } catch {
      /* private mode: it may show again next time */
    }
  };

  // The room's colours: the last known ones until the server answers. The scene is
  // built again when they change, because its materials are made once.
  const [colours, setColours] = useState(savedRoomLook);
  setRoomLook(colours);
  const serverLook = house?.roomLook;
  useEffect(() => {
    if (!serverLook) return;
    const id = roomLook(serverLook).id;
    setColours(id);
    saveRoomLook(id);
  }, [serverLook]);
  const [lookBusy, setLookBusy] = useState(false);
  const [lookFailed, setLookFailed] = useState(false);
  const pickLook = async (id: string) => {
    if (id === colours) return;
    setLookBusy(true);
    setLookFailed(false);
    try {
      const res = await saveHouseLook(token(), id);
      setHouse(res.house);
    } catch {
      setLookFailed(true);
    } finally {
      setLookBusy(false);
    }
  };

  // Which home: the server's word, or, until it answers, the one he had here last time. Seen here
  // for the first time, the room waits for the server, so it never starts as the wrong house.
  const [savedHome] = useState(() => readHome(user?.id));
  const home = house ? { owned: house.owned ?? [], placed: house.placed ?? { home: 'bigHouse' } } : savedHome;
  useEffect(() => {
    if (house) rememberHome(user?.id, house);
  }, [house, user?.id]);
  const big = home?.placed.home === 'bigHouse';
  const living = !home ? (failed ? ARCHICAD_LIVING : null) : big ? ARCHICAD_LIVING : cabinLiving(home.placed, home.owned);
  const homeKey = home ? JSON.stringify(home.placed) : '';

  const hungry = Boolean(house?.hungry);
  const penguin = useMemo<{ action: MascotAction; expression: MascotExpression; replay: number }>(() => {
    if (cheering) return hungry ? { action: 'cheer', expression: 'surprised', replay: cheer } : { action: 'jump', expression: 'happy', replay: cheer };
    if (hungry) return { action: 'sad', expression: 'sad', replay: 0 };
    // an ice cream today: happy all day
    return { action: 'idle', expression: house?.treat ? 'happy' : 'neutral', replay: 0 };
  }, [cheering, hungry, cheer, house?.treat]);

  const onPenguinTap = useCallback(() => {
    setCheer((n) => n + 1);
    setCheering(true);
    window.clearTimeout(cheerTimer.current);
    cheerTimer.current = window.setTimeout(() => setCheering(false), 2200);
  }, []);

  const balances: Record<string, number> = { bitAward: house?.milk ?? 0, cream: house?.cream ?? 0 };
  const churnCost = CHURN_COST.cream.bitAward;
  const iceCreamCost = ICE_CREAM.cost.cream;
  const CreamIcon = CURRENCIES[1].icon;
  const IceCreamIcon = ICE_CREAM_META.icon;
  const staleMilk = house?.staleSoon?.milk ?? null;
  const staleCream = house?.staleSoon?.cream ?? null;

  return (
    // the whole screen: Layout draws no navbar and no tab bar here, the arrow leads out
    <div className="fixed inset-0 overflow-hidden bg-[#140c08]">
      {!living && <HouseLoading className="absolute inset-0" />}
      {living && <RoomScene key={`${colours}|${homeKey}`} penguin={penguin} look={look} wander={!hungry} hungry={hungry} daysOfMilk={house?.daysOfMilk} milk={house ? house.milk : undefined} onDrink={onDrink} onPenguinTap={onPenguinTap} controls controlsClassName="house-controls" living={living} />}

      {/* over the room's top edge: back, title, the balances */}
      <div className="pointer-events-none house-top absolute inset-x-3 z-20 flex items-center gap-2 [&>*]:pointer-events-auto">
        <button
          type="button"
          onClick={goBack}
          aria-label={t('house.page.back')}
          className="flex h-10 w-10 flex-none cursor-pointer items-center justify-center rounded-full border-0 bg-white/90 text-ink shadow-sm backdrop-blur hover:bg-white"
        >
          <IoArrowBack size={20} aria-hidden="true" />
        </button>
        <h1 className="m-0 hidden rounded-full bg-white/90 px-4 py-2 text-[16px] font-extrabold leading-tight tracking-[-0.02em] text-ink shadow-sm backdrop-blur sm:block">
          {t('house.card.title')}
        </h1>
        <Link
          to="/home/shop"
          state={{ tab: 'home' }}
          className="flex h-10 flex-none items-center gap-1.5 rounded-full bg-white/90 px-3 text-[14px] font-extrabold text-ink no-underline shadow-sm backdrop-blur hover:bg-white"
        >
          <IoCartOutline size={19} aria-hidden="true" />
          <span className="sr-only sm:not-sr-only">{t('penguinShop.title')}</span>
        </Link>
        {/* the colours paint the big house; the cabin is bare logs */}
        {house && big && <RoomLookPicker current={colours} busy={lookBusy} failed={lookFailed} onPick={pickLook} />}
        {house && (
          <div className="ml-auto flex flex-col items-end gap-1.5">
          <button
            type="button"
            onClick={() => setKitchenOpen((v) => !v)}
            aria-expanded={kitchenOpen}
            aria-controls="house-kitchen"
            title={t('house.kitchen.open')}
            className="flex cursor-pointer items-center gap-1.5 rounded-full border-0 bg-transparent p-0"
          >
            {CURRENCIES.map((c) => (
              <span
                key={c.key}
                className="flex items-center gap-1.5 rounded-full bg-white/90 px-2.5 py-1.5 text-[14px] font-semibold text-ink shadow-sm backdrop-blur sm:px-3"
              >
                {c.key === 'bitAward' ? <MilkIcon size={18} className="text-[#3b82b8]" /> : <c.icon size={18} className={c.textClasses} />}
                {balances[c.key] ?? 0}
                <span className="sr-only">{t(c.labelKey)}</span>
              </span>
            ))}
            {/* a real, labelled button: the counts alone did not read as one */}
            <span
              className={`flex items-center gap-1 rounded-full px-3 py-1.5 text-[14px] font-extrabold shadow-sm ${
                kitchenOpen ? 'bg-white text-ink ring-2 ring-ink' : 'bg-ink text-white'
              }`}
            >
              <LuChefHat size={17} aria-hidden="true" />
              {t('house.kitchen.button')}
              <IoChevronDown size={15} aria-hidden="true" className={`transition-transform ${kitchenOpen ? 'rotate-180' : ''}`} />
            </span>
          </button>

          {/* the kitchen: opens from the balances */}
          {kitchenOpen && (
          <div id="house-kitchen" className="flex w-[min(19rem,calc(100vw-6.5rem))] flex-col gap-2 rounded-card bg-white/90 p-2.5 text-ink shadow-sm backdrop-blur">
            <div className="flex gap-2">
              <button
                type="button"
                onClick={onChurn}
                disabled={busy || house.milk < churnCost}
                title={t('house.kitchen.churnHint', { milk: churnCost, days: SHELF_LIFE_DAYS.cream })}
                className="flex flex-1 cursor-pointer flex-col items-center gap-0.5 rounded-[10px] border border-line bg-white px-2 py-1.5 text-[13px] font-semibold text-ink hover:bg-orange-50 disabled:cursor-default disabled:opacity-45 disabled:hover:bg-white"
              >
                <span>{t('house.kitchen.churn')}</span>
                <span className="flex items-center gap-1 text-[12px] font-medium text-dim">
                  {churnCost} <MilkIcon size={14} className="text-[#3b82b8]" /> → 1 <CreamIcon size={14} className={CURRENCIES[1].textClasses} />
                </span>
              </button>
              <button
                type="button"
                onClick={onIceCream}
                disabled={busy || house.cream < iceCreamCost}
                title={t('house.kitchen.iceCreamHint', { cream: iceCreamCost, days: ICE_CREAM.feedDays })}
                className="flex flex-1 cursor-pointer flex-col items-center gap-0.5 rounded-[10px] border border-line bg-white px-2 py-1.5 text-[13px] font-semibold text-ink hover:bg-pink-50 disabled:cursor-default disabled:opacity-45 disabled:hover:bg-white"
              >
                <span className="flex items-center gap-1">
                  <IceCreamIcon size={15} className={ICE_CREAM_META.textClasses} aria-hidden="true" />
                  {t('house.kitchen.iceCream')}
                </span>
                <span className="flex items-center gap-1 text-[12px] font-medium text-dim">
                  {iceCreamCost} <CreamIcon size={14} className={CURRENCIES[1].textClasses} />
                </span>
              </button>
            </div>
            {(staleMilk || staleCream || house.treat || kitchenError) && (
              <ul className="m-0 flex list-none flex-col gap-0.5 p-0 text-[12px] leading-snug text-dim">
                {staleMilk && <li>{t('house.kitchen.staleMilk', { count: staleMilk.amount, when: when(staleMilk) })}</li>}
                {staleCream && <li>{t('house.kitchen.staleCream', { count: staleCream.amount, when: when(staleCream) })}</li>}
                {house.treat && <li className="text-pink-600">{t('house.kitchen.treat')}</li>}
                {kitchenError && <li role="alert" className="text-red-600">{t('house.kitchen.failed')}</li>}
              </ul>
            )}
          </div>
          )}
          </div>
        )}
      </div>

      {showRefund && (
        <div role="status" className="absolute inset-x-3 top-30 z-30 mx-auto flex max-w-[560px] items-center gap-3 rounded-card bg-white/95 px-4 py-3 shadow-sm backdrop-blur">
          <MilkIcon size={22} className="flex-none text-[#3b82b8]" />
          <p className="m-0 flex-1 text-[14px] font-semibold leading-snug text-ink">{t('house.refund.text', { count: refund })}</p>
          <button
            type="button"
            onClick={closeRefund}
            aria-label={t('house.refund.ok')}
            className="flex h-9 w-9 flex-none cursor-pointer items-center justify-center rounded-full border-0 bg-transparent text-dim hover:bg-black/5 hover:text-ink"
          >
            <IoClose size={20} aria-hidden="true" />
          </button>
        </div>
      )}

      {hungry && (
        <div className="house-hungry absolute inset-x-3 z-10 mx-auto flex max-w-[560px] flex-wrap items-center gap-3 rounded-card bg-white/90 px-4 py-3 shadow-sm backdrop-blur">
          <p className="m-0 flex-1 text-[14px] leading-snug text-ink">{t('house.card.hungry')}</p>
          <Link
            to="/levels"
            className="inline-flex items-center gap-1.5 rounded-full bg-ink px-4 py-2 text-[14px] font-semibold text-white no-underline hover:opacity-90"
          >
            <IoHeadsetOutline size={16} aria-hidden="true" />
            {t('house.card.listen')}
          </Link>
        </div>
      )}
    </div>
  );
};

export default PenguinHouse;
