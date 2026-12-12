// pages/PenguinHouse.tsx: the penguin's room (/house).
//
// One painted room with the live penguin in it (components/Room/RoomScene):
// tap the floor and he walks there, tap the armchair and he sits, the fridge and
// he has a glass of milk, him and he jumps for joy. The buttons along the bottom
// ask him to do things (drink, sit, nap, warm up by the fire...). Left alone he
// potters about by himself.
// When he has no milk left he is hungry and sad, and the page points at a story.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { IoArrowBack, IoHeadsetOutline } from 'react-icons/io5';
import { MilkIcon } from '../components/ui/MilkIcon';
import { CURRENCIES } from '../config/currencies';
import { useWallet } from '../context/WalletContext';
import { usePenguin } from '../context/PenguinContext';
import { fetchHouse, type HouseState } from '../services/houseServices';
import type { MascotAction, MascotExpression } from '../components/Mascot/mascotClips';
import RoomScene from '../components/Room/RoomScene';

const token = () => localStorage.getItem('token') ?? '';

const PenguinHouse = () => {
  const { t } = useTranslation();
  const { setWalletDirect } = useWallet();
  const { look } = usePenguin();
  const [house, setHouse] = useState<HouseState | null>(null);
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
      }
    })();
    return () => {
      alive = false;
    };
  }, [setWalletDirect]);

  useEffect(() => () => window.clearTimeout(cheerTimer.current), []);

  const hungry = Boolean(house?.hungry);
  const penguin = useMemo<{ action: MascotAction; expression: MascotExpression; replay: number }>(() => {
    if (cheering) return hungry ? { action: 'cheer', expression: 'surprised', replay: cheer } : { action: 'jump', expression: 'happy', replay: cheer };
    return hungry ? { action: 'sad', expression: 'sad', replay: 0 } : { action: 'idle', expression: 'neutral', replay: 0 };
  }, [cheering, hungry, cheer]);

  const onPenguinTap = useCallback(() => {
    setCheer((n) => n + 1);
    setCheering(true);
    window.clearTimeout(cheerTimer.current);
    cheerTimer.current = window.setTimeout(() => setCheering(false), 2200);
  }, []);

  const balances: Record<string, number> = { bitAward: house?.milk ?? 0, cream: house?.cream ?? 0, iceCream: house?.iceCream ?? 0 };

  return (
    // full screen between the navbar and the tab bar: the room is the page
    <div className="fixed inset-x-0 top-13 bottom-(--tabbar-h) overflow-hidden bg-[#140c08]">
      <RoomScene penguin={penguin} look={look} wander={!hungry} hungry={hungry} daysOfMilk={house?.daysOfMilk} onPenguinTap={onPenguinTap} controls />

      {/* over the room's top edge: back, title, the balances */}
      <div className="pointer-events-none absolute inset-x-3 top-3 z-20 flex items-center gap-2 [&>*]:pointer-events-auto">
        <Link
          to="/home"
          aria-label={t('house.page.back')}
          className="flex h-10 w-10 flex-none items-center justify-center rounded-full bg-white/90 text-ink no-underline shadow-sm backdrop-blur hover:bg-white"
        >
          <IoArrowBack size={20} aria-hidden="true" />
        </Link>
        <h1 className="m-0 hidden rounded-full bg-white/90 px-4 py-2 text-[16px] font-extrabold leading-tight tracking-[-0.02em] text-ink shadow-sm backdrop-blur sm:block">
          {t('house.card.title')}
        </h1>
        {house && (
          <div className="ml-auto flex items-center gap-1.5">
            {CURRENCIES.map((c) => (
              <span
                key={c.key}
                title={t(c.labelKey)}
                className="flex items-center gap-1.5 rounded-full bg-white/90 px-2.5 py-1.5 text-[14px] font-semibold text-ink shadow-sm backdrop-blur sm:px-3"
              >
                {c.key === 'bitAward' ? <MilkIcon size={18} className="text-[#3b82b8]" /> : <c.icon size={18} className={c.textClasses} />}
                {balances[c.key] ?? 0}
              </span>
            ))}
          </div>
        )}
      </div>

      {hungry && (
        <div className="absolute inset-x-3 bottom-17 z-10 mx-auto flex max-w-[560px] flex-wrap items-center gap-3 rounded-card bg-white/90 px-4 py-3 shadow-sm backdrop-blur">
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
