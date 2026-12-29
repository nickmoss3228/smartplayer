// pages/Shop.tsx: the shop (/home/shop), opened from the penguin's card on the hub.
//
// Two shelves: clothes for him (the wardrobe's things, tried on in WardrobeDialog)
// and his home: the furniture of the log cabin, each kind from a cheap one to a
// good one (a stove, then a fireplace), and the two houses. Everything is paid
// for with milk and cream; the server prices it (backend/src/api/houseShop.ts).
//
// Not the storefront for stories (/shop, config/features.ts): that one takes money
// and is switched off.

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { IoArrowForward, IoCheckmark, IoHomeOutline, IoLockClosed } from 'react-icons/io5';
import { LuShirt, LuSofa } from 'react-icons/lu';
import { FURNITURE_SLOTS, SHOP_ITEMS, cleanPlaced, missingFor, ownsShopItem, type Placed, type ShopItem, type ShopSlot } from '../config/houseShop';
import BackHeader from '../components/ui/BackHeader';
import WardrobeDialog from '../auth/Dashboard/WardrobeDialog';
import { itemPictureUrl } from '../components/Penguin/portraits';
import { shopPictureUrl } from '../components/Home/homePictures';
import { CHURN_COST, CURRENCIES } from '../config/currencies';
import { STARTER_ITEM_IDS, WARDROBE_ITEMS, type WardrobeSlot } from '../config/wardrobeCatalog';
import { useAuth } from '../context/AuthContext';
import { useExperience } from '../context/ExperienceContext';
import { usePenguin } from '../context/PenguinContext';
import { useWallet } from '../context/WalletContext';
import { rememberHome } from '../modules/house/savedHome';
import { buyShopItem, churnMilk, fetchHouse, placeShopItem, type HouseResponse, type HouseState } from '../services/houseServices';

type Tab = 'clothes' | 'home';
interface ShopState {
  tab?: Tab;
  /** A piece of clothing to open on (from the new-level window). */
  item?: string;
}

const CLOTHES_SLOTS: readonly WardrobeSlot[] = ['hat', 'outfit', 'shoes', 'color'];
const CURRENCY = Object.fromEntries(CURRENCIES.map((c) => [c.key, c]));
const token = () => localStorage.getItem('token') ?? '';

function Price({ price, currency, size = 16 }: { price: number; currency: string; size?: number }) {
  const { t } = useTranslation();
  const c = CURRENCY[currency];
  return (
    <span className="inline-flex items-center gap-1 tabular-nums">
      <c.icon size={size} className={c.textClasses} aria-hidden="true" />
      {price}
      <span className="sr-only">{t(c.labelKey)}</span>
    </span>
  );
}

const chip = 'inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[13px] font-bold leading-none';

export default function Shop() {
  const { t } = useTranslation();
  const { state } = useLocation() as { state: ShopState | null };
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { wallet, setWalletDirect } = useWallet();
  const { look, ownedItemIds } = usePenguin();
  const { economy } = useExperience();

  const [tab, setTab] = useState<Tab>(state?.tab ?? 'clothes');
  /** The wardrobe, open on this piece. */
  const [trying, setTrying] = useState<string | null>(state?.item ?? null);
  // Asked for once: a reload would open the wardrobe again.
  useEffect(() => {
    if (state?.item) navigate(pathname, { replace: true, state: { tab: 'clothes' } });
  }, [state?.item, navigate, pathname]);

  const [house, setHouse] = useState<HouseState | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ text: string; bad?: boolean; look?: boolean } | null>(null);

  const apply = useCallback(
    (res: HouseResponse) => {
      setHouse(res.house);
      setWalletDirect(res.wallet);
      rememberHome(user?.id, res.house);
    },
    [setWalletDirect, user?.id],
  );
  const load = useCallback(async () => {
    setFailed(false);
    try {
      apply(await fetchHouse(token()));
    } catch {
      setFailed(true);
    }
  }, [apply]);
  useEffect(() => {
    void load();
  }, [load]);

  const balance = (currency: string) => (wallet as unknown as Record<string, number> | null)?.[currency] ?? 0;

  /** One request at a time; `done` is said once it worked. */
  const run = async (id: string, call: () => Promise<HouseResponse>, done: { text: string; look?: boolean }) => {
    if (busy) return;
    setBusy(id);
    setNotice(null);
    try {
      apply(await call());
      setNotice(done);
    } catch {
      setNotice({ text: t('penguinShop.failed'), bad: true });
      void load();
    } finally {
      setBusy(null);
    }
  };

  const churnCost = CHURN_COST.cream.bitAward;

  return (
    <div className="min-h-dvh bg-room px-4 pt-(--page-top) pb-28 sm:px-8 lg:px-14">
      <div className="mx-auto max-w-5xl">
        <BackHeader title={t('penguinShop.title')} />

        {/* what he can spend, and how to get more of it */}
        <section aria-label={t('penguinShop.balance')} className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-3 rounded-card border border-line bg-white p-4">
          <div className="flex items-center gap-4 text-[20px] font-black text-ink">
            {CURRENCIES.map((c) => (
              <Price key={c.key} price={balance(c.key)} currency={c.key} size={24} />
            ))}
          </div>
          <p className="m-0 min-w-[220px] flex-1 text-[14px] leading-snug text-dim">{t('penguinShop.earn', { milk: churnCost })}</p>
          <button
            type="button"
            disabled={busy !== null || balance('bitAward') < churnCost}
            onClick={() => run('churn', () => churnMilk(token()), { text: t('penguinShop.churned') })}
            className="inline-flex h-11 cursor-pointer items-center gap-2 rounded-full border-2 border-ink bg-white px-4 text-[14px] font-bold text-ink transition-colors hover:bg-[#fff8e1] disabled:cursor-default disabled:border-line disabled:text-dim disabled:hover:bg-white"
          >
            {t('house.kitchen.churn')}
            <Price price={churnCost} currency="bitAward" />
          </button>
        </section>

        <div role="tablist" aria-label={t('penguinShop.title')} className="mt-4 flex gap-1 rounded-full bg-black/[0.06] p-1">
          {(['clothes', 'home'] as const).map((id) => {
            const Icon = id === 'clothes' ? LuShirt : LuSofa;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                id={`shop-tab-${id}`}
                aria-selected={tab === id}
                aria-controls="shop-panel"
                onClick={() => {
                  setTab(id);
                  setNotice(null);
                }}
                className={`flex h-11 flex-1 cursor-pointer items-center justify-center gap-2 rounded-full border-0 text-[15px] font-bold transition-colors focus-visible:outline-2 focus-visible:outline-signal ${
                  tab === id ? 'bg-ink text-white' : 'bg-transparent text-ink hover:bg-black/[0.05]'
                }`}
              >
                <Icon size={18} aria-hidden="true" />
                {t(`penguinShop.tabs.${id}`)}
              </button>
            );
          })}
        </div>

        <div id="shop-panel" role="tabpanel" aria-labelledby={`shop-tab-${tab}`} className="mt-5">
          {tab === 'clothes' ? (
            <Clothes look={look} owned={ownedItemIds} levels={economy.levels} onTry={setTrying} />
          ) : failed && !house ? (
            <div className="flex flex-col items-center gap-3 py-10 text-center">
              <p className="m-0 text-[15px] text-ink">{t('penguinShop.loadFailed')}</p>
              <button type="button" onClick={load} className="h-11 cursor-pointer rounded-full border-0 bg-ink px-5 text-[14px] font-bold text-white">
                {t('penguinShop.retry')}
              </button>
            </div>
          ) : house ? (
            <Home
              owned={house.owned ?? []}
              placed={house.placed ?? {}}
              balance={balance}
              busy={busy}
              onBuy={(item) => run(item.id, () => buyShopItem(token(), item.id), { text: t('penguinShop.bought', { item: t(`penguinShop.items.${item.id}.name`) }), look: true })}
              onPlace={(slot, id) =>
                run(id ?? slot, () => placeShopItem(token(), slot, id), id ? { text: t('penguinShop.placed', { item: t(`penguinShop.items.${id}.name`) }), look: true } : { text: t('penguinShop.cleared') })
              }
            />
          ) : (
            <p role="status" className="m-0 py-10 text-center text-[15px] text-dim">
              {t('penguinShop.loading')}
            </p>
          )}
        </div>
      </div>

      {/* what just happened, above the phone's tab bar */}
      <div role="status" className="pointer-events-none fixed inset-x-3 bottom-[calc(var(--tabbar-h)+12px)] z-30 flex justify-center">
        {notice && (
          <div key={notice.text} className={`xp-hop pointer-events-auto flex items-center gap-3 rounded-full px-4 py-2.5 text-[14px] font-bold text-white shadow-lg ${notice.bad ? 'bg-[#a8322b]' : 'bg-ink'}`}>
            {!notice.bad && <IoCheckmark size={18} aria-hidden="true" className="flex-none" />}
            <span>{notice.text}</span>
            {notice.look && (
              <Link to="/house" className="inline-flex min-h-8 flex-none items-center rounded-full bg-white px-3 text-[13px] font-bold text-ink no-underline">
                {t('penguinShop.see')}
              </Link>
            )}
          </div>
        )}
      </div>

      {trying && <WardrobeDialog initialItem={trying} onClose={() => setTrying(null)} />}
    </div>
  );
}

interface ClothesProps {
  look: ReturnType<typeof usePenguin>['look'];
  owned: readonly string[];
  levels: readonly { unlocks: string[] }[];
  onTry: (id: string) => void;
}

function Clothes({ look, owned, levels, onTry }: ClothesProps) {
  const { t } = useTranslation();
  const mine = useMemo(() => new Set([...STARTER_ITEM_IDS, ...owned]), [owned]);
  const giftLevel = (id: string) => levels.findIndex((l) => l.unlocks.includes(id)) + 1;
  return (
    <div className="flex flex-col gap-6">
      <p className="m-0 text-[15px] leading-relaxed text-ink">{t('penguinShop.clothesHint')}</p>
      {CLOTHES_SLOTS.map((slot) => (
        <section key={slot} aria-labelledby={`shop-${slot}`}>
          <h2 id={`shop-${slot}`} className="m-0 mb-2.5 text-[18px] font-black text-ink">
            {t(`wardrobe.tabs.${slot}`)}
          </h2>
          <ul className="m-0 grid list-none grid-cols-2 gap-2.5 p-0 min-[480px]:grid-cols-3 sm:grid-cols-4 lg:grid-cols-5">
            {WARDROBE_ITEMS.filter((i) => i.slot === slot).map((item) => {
              const on = look[slot] === item.id;
              const has = mine.has(item.id);
              const gift = has ? 0 : giftLevel(item.id);
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => onTry(item.id)}
                    className={`flex h-full w-full cursor-pointer flex-col items-center gap-1.5 rounded-card border-2 bg-white p-3 text-ink transition-colors hover:bg-[#f5fafd] focus-visible:outline-2 focus-visible:outline-signal ${on ? 'border-ink' : 'border-line'}`}
                  >
                    {item.hex ? (
                      <span aria-hidden="true" className="my-3 block h-14 w-14 rounded-full border border-black/10" style={{ backgroundColor: item.hex }} />
                    ) : (
                      <img src={itemPictureUrl(item.id) ?? undefined} alt="" loading="lazy" className="block h-20 w-20 object-contain" />
                    )}
                    <span className="text-center text-[14px] font-bold leading-tight">{t(`wardrobe.items.${item.id}`)}</span>
                    <span className="mt-auto pt-0.5">
                      {on ? (
                        <span className={`${chip} bg-ink text-white`}>
                          <IoCheckmark size={13} aria-hidden="true" />
                          {t('wardrobe.worn')}
                        </span>
                      ) : has ? (
                        <span className={`${chip} bg-[#e3f6e6] text-[#1f6633]`}>{t('penguinShop.wear')}</span>
                      ) : gift ? (
                        <span className={`${chip} bg-black/[0.06] text-ink`}>
                          <IoLockClosed size={12} aria-hidden="true" />
                          {t('wardrobe.level', { n: gift })}
                        </span>
                      ) : (
                        <span className={`${chip} bg-[#fff8e1] text-ink`}>
                          <Price price={item.price} currency={item.currency} />
                        </span>
                      )}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}

interface HomeProps {
  owned: readonly string[];
  placed: Record<string, string | null>;
  balance: (currency: string) => number;
  busy: string | null;
  onBuy: (item: ShopItem) => void;
  onPlace: (slot: ShopSlot, id: string | null) => void;
}

function Home({ owned, placed: stored, balance, busy, onBuy, onPlace }: HomeProps) {
  const { t } = useTranslation();
  const placed = cleanPlaced(owned, stored as Placed);
  const big = placed.home === 'bigHouse';
  const shelf = (slot: ShopSlot) => (
    <ItemRow key={slot} slot={slot} owned={owned} placed={placed} balance={balance} busy={busy} onBuy={onBuy} onPlace={onPlace} />
  );
  return (
    <div className="flex flex-col gap-7">
      {shelf('home')}
      <div>
        <h2 className="m-0 text-[20px] font-black text-ink">{t('penguinShop.furniture')}</h2>
        <p className="m-0 mt-1 text-[15px] leading-relaxed text-ink">{t(big ? 'penguinShop.furnitureBig' : 'penguinShop.furnitureHint')}</p>
      </div>
      {FURNITURE_SLOTS.map(shelf)}
    </div>
  );
}

function ItemRow({ slot, owned, placed, balance, busy, onBuy, onPlace }: HomeProps & { slot: ShopSlot; placed: Placed }) {
  const { t } = useTranslation();
  const items = SHOP_ITEMS.filter((i) => i.slot === slot);
  const wide = slot === 'home';
  return (
    <section aria-labelledby={`shop-${slot}`}>
      <h3 id={`shop-${slot}`} className={`m-0 mb-2.5 font-black text-ink ${wide ? 'text-[20px]' : 'text-[16px]'}`}>
        {t(`penguinShop.slots.${slot}`)}
      </h3>
      <ul className="m-0 flex list-none flex-col items-stretch gap-2 p-0 sm:flex-row">
        {items.map((item, i) => {
          const has = ownsShopItem(owned, item.id);
          const here = placed[slot] === item.id;
          const missing = has ? [] : missingFor(owned, item);
          const short = has ? 0 : Math.max(0, item.price - balance(item.currency));
          const name = t(`penguinShop.items.${item.id}.name`);
          const picture = shopPictureUrl(item.id);
          return (
            <li key={item.id} className="contents">
              {/* the way up: from the cheap one to the good one */}
              {i > 0 && (
                <IoArrowForward size={22} aria-hidden="true" className="flex-none rotate-90 self-center text-ink/45 sm:rotate-0" />
              )}
              <div className={`flex flex-1 gap-3 rounded-card border-2 bg-white p-3 sm:max-w-[calc(50%-19px)] ${wide ? 'flex-col' : 'items-center'} ${here ? 'border-ink' : 'border-line'}`}>
                <div className={`flex-none overflow-hidden rounded-[14px] bg-[linear-gradient(to_bottom,#fbf1de,#efdcbc)] ${wide ? 'aspect-[16/9] w-full' : 'h-24 w-24'}`}>
                  {picture && <img src={picture} alt="" loading="lazy" className={`h-full w-full ${wide ? 'object-cover' : 'object-contain p-1'}`} />}
                </div>
                <div className="flex min-w-0 flex-1 flex-col items-start gap-1">
                  <span className="text-[16px] font-extrabold leading-tight text-ink">{name}</span>
                  <span className="text-[13px] leading-snug text-dim">{t(`penguinShop.items.${item.id}.about`)}</span>
                  <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
                    {here ? (
                      <>
                        <span className={`${chip} min-h-8 bg-ink text-white`}>
                          {wide ? <IoHomeOutline size={14} aria-hidden="true" /> : <IoCheckmark size={14} aria-hidden="true" />}
                          {t(wide ? 'penguinShop.livesHere' : 'penguinShop.standsHere')}
                        </span>
                        {!wide && (
                          <button
                            type="button"
                            disabled={busy !== null}
                            onClick={() => onPlace(slot, null)}
                            aria-label={t('penguinShop.removeItem', { item: name })}
                            className="min-h-11 cursor-pointer border-0 bg-transparent px-1 text-[13px] font-semibold text-dim underline underline-offset-2 hover:text-ink"
                          >
                            {t('penguinShop.remove')}
                          </button>
                        )}
                      </>
                    ) : has ? (
                      <button
                        type="button"
                        disabled={busy !== null}
                        onClick={() => onPlace(slot, item.id)}
                        aria-label={`${t(wide ? 'penguinShop.move' : 'penguinShop.put')}: ${name}`}
                        className="h-11 cursor-pointer rounded-full border-2 border-ink bg-white px-4 text-[14px] font-bold text-ink hover:bg-[#f5fafd] disabled:opacity-50"
                      >
                        {t(wide ? 'penguinShop.move' : 'penguinShop.put')}
                      </button>
                    ) : (
                      <>
                        <button
                          type="button"
                          disabled={busy !== null || short > 0 || missing.length > 0}
                          onClick={() => onBuy(item)}
                          aria-label={`${t('wardrobe.buy')}: ${name}`}
                          className="inline-flex h-11 cursor-pointer items-center gap-2 rounded-full border-0 bg-ink pl-4 pr-1.5 text-[14px] font-bold text-white transition-opacity hover:opacity-90 disabled:cursor-default disabled:bg-black/[0.08] disabled:text-ink/70 disabled:hover:opacity-100"
                        >
                          {t('wardrobe.buy')}
                          <span className="rounded-full bg-white px-2.5 py-1.5 text-ink">
                            <Price price={item.price} currency={item.currency} />
                          </span>
                        </button>
                        {missing.length > 0 ? (
                          <span className="text-[13px] font-semibold leading-snug text-ink">
                            {t('penguinShop.needs', { items: missing.map((id) => t(`penguinShop.items.${id}.name`).toLowerCase()).join(', ') })}
                          </span>
                        ) : (
                          short > 0 && (
                            <span className="inline-flex items-center gap-1 text-[13px] font-semibold text-ink">
                              {t('penguinShop.short')} <Price price={short} currency={item.currency} size={14} />
                            </span>
                          )
                        )}
                      </>
                    )}
                  </div>
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
