// pages/PenguinHouse.tsx: the penguin's house (/house).
//
// A room in 3D (components/PenguinHouse/HouseScene) that the learner furnishes
// with the three currencies, a ladder: milk (bitAward, 1 = 1 glass), cream and
// ice-cream. The shop is in tiers, each item sold for its own currency. The
// penguin drinks a glass a day out of the fridge; when it is empty he is hungry
// and sad here and on the hub card, and the page points at a story to earn more.
// The dairy panel churns milk up the ladder and feeds him cream or ice-cream
// (more days per unit). A fireplace in the room can be stoked with milk to keep
// the house warm for a week; the room says so, and can be seen from outside.
//
// Modes:
// - look:  the room as it is; tap the floor and he walks there (a seat: he sits on it,
//          PenguinHouse/WalkingPenguin.tsx), tap the fridge to see the milk, tap the penguin to make him jump,
//         open the dairy, stoke the fire, look from inside or outside;
// - edit:  drag things a cell at a time, turn the picked one, Done saves (moves only);
// - shop:  the catalog; picking something affordable drops a ghost of it into the room...
// - place: ...which the learner drags into place and then buys (the server checks price and fit).

import { Component, Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  IoArrowBack,
  IoCartOutline,
  IoCheckmark,
  IoClose,
  IoConstructOutline,
  IoContractOutline,
  IoExpandOutline,
  IoFlameOutline,
  IoFlaskOutline,
  IoHeadsetOutline,
  IoRefresh,
  IoSnowOutline,
} from 'react-icons/io5';
import { MilkIcon } from '../components/ui/MilkIcon';
import { CHURN_COST, CURRENCIES, FEED_DAYS } from '../config/currencies';
import { useWallet } from '../context/WalletContext';
import { usePenguin } from '../context/PenguinContext';
import {
  FIRE,
  HOUSE_ITEMS,
  getHouseItem,
  layoutProblem,
  milkContainers,
  type HouseCurrency,
  type HouseEntry,
} from '../config/houseCatalog';
import { GHOST, fits, freeSpot } from '../components/PenguinHouse/houseGrid';
import {
  buyHouseItem,
  churnMilk,
  feedPenguin,
  fetchHouse,
  saveHouseLayout,
  stokeFire,
  type HouseState,
} from '../services/houseServices';
import type { MascotAction, MascotExpression } from '../components/Mascot/mascotClips';

const HouseScene = lazy(() => import('../components/PenguinHouse/HouseScene'));

const THUMBS = import.meta.glob('../assets/house/*.webp', { eager: true, import: 'default' }) as Record<string, string>;
const thumb = (name: string) => THUMBS[`../assets/house/${name}.webp`];

/** Whether this browser will give us a WebGL context at all (it can refuse after GPU trouble). */
function canUseWebGL(): boolean {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return false;
  }
}

/** A 3D room that fails to start (no context, a bad load) says so instead of loading forever. */
class SceneBoundary extends Component<{ children: ReactNode; onError: () => void }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    this.props.onError();
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

const SHOP_ITEMS = HOUSE_ITEMS.filter((i) => !i.starter);
const TIERS: HouseCurrency[] = ['bitAward', 'cream', 'iceCream'];
const SHOP_TIERS = TIERS.map((currency) => ({ currency, items: SHOP_ITEMS.filter((i) => i.currency === currency) }));
const CURRENCY_BY_KEY = Object.fromEntries(CURRENCIES.map((c) => [c.key, c])) as Record<
  HouseCurrency,
  (typeof CURRENCIES)[number]
>;

type Mode = 'look' | 'edit' | 'shop' | 'place';
type View = 'inside' | 'outside';

const token = () => localStorage.getItem('token') ?? '';

const sameLayout = (a: HouseEntry[], b: HouseEntry[]) =>
  a.length === b.length &&
  a.every((e) => {
    const o = b.find((x) => x.uid === e.uid);
    return o && o.x === e.x && o.z === e.z && o.rot === e.rot;
  });

const PenguinHouse = () => {
  const { t, i18n } = useTranslation();
  const { setWalletDirect } = useWallet();
  const { look } = usePenguin();
  const [house, setHouse] = useState<HouseState | null>(null);
  const [failed, setFailed] = useState(false);
  const [mode, setMode] = useState<Mode>('look');
  const [draft, setDraft] = useState<HouseEntry[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [fridgeOpen, setFridgeOpen] = useState(false);
  const [dairyOpen, setDairyOpen] = useState(false);
  const [view, setView] = useState<View>('inside');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [cheer, setCheer] = useState(0);
  const cheerTimer = useRef<number | undefined>(undefined);
  const [cheering, setCheering] = useState(false);

  const apply = useCallback(
    (res: Awaited<ReturnType<typeof fetchHouse>>) => {
      setHouse(res.house);
      setWalletDirect(res.wallet);
    },
    [setWalletDirect],
  );

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const res = await fetchHouse(token());
        if (alive) apply(res);
      } catch {
        if (alive) setFailed(true);
      }
    })();
    return () => {
      alive = false;
    };
  }, [apply]);

  useEffect(() => () => window.clearTimeout(cheerTimer.current), []);

  useEffect(() => {
    if (!notice) return;
    const id = window.setTimeout(() => setNotice(null), 3200);
    return () => window.clearTimeout(id);
  }, [notice]);

  const editing = mode === 'edit' || mode === 'place';
  const layout = editing ? draft : house?.layout ?? [];
  const milk = house?.milk ?? 0;
  const balances: Record<HouseCurrency, number> = { bitAward: milk, cream: house?.cream ?? 0, iceCream: house?.iceCream ?? 0 };
  const hasFireplace = layout.some((e) => e.itemId === 'fireplace');
  const warm = Boolean(house?.warm);
  const hungry = Boolean(house?.hungry);
  const ghost = mode === 'place' ? draft.find((e) => e.uid === GHOST) ?? null : null;
  const ghostItem = ghost ? getHouseItem(ghost.itemId) : null;
  const ghostFits = ghost ? fits(draft, ghost) : false;

  const penguin = useMemo<{ action: MascotAction; expression: MascotExpression; replay: number }>(() => {
    // a tap on him: a happy jump, or, hungry, a hopeful little cheer
    if (cheering) return hungry ? { action: 'cheer', expression: 'surprised', replay: cheer } : { action: 'jump', expression: 'happy', replay: cheer };
    return hungry ? { action: 'sad', expression: 'sad', replay: 0 } : { action: 'idle', expression: 'neutral', replay: 0 };
  }, [cheering, hungry, cheer]);

  // the room's 3D model takes a moment to arrive: say so instead of an empty box
  const [sceneReady, setSceneReady] = useState(false);
  const [no3d, setNo3d] = useState(() => !canUseWebGL());
  const onSceneReady = useCallback(() => setSceneReady(true), []);

  const onPenguinTap = useCallback(() => {
    setCheer((n) => n + 1);
    setCheering(true);
    window.clearTimeout(cheerTimer.current);
    cheerTimer.current = window.setTimeout(() => setCheering(false), 2200);
  }, []);

  const onSelect = useCallback(
    (uid: string | null) => {
      // while placing, only the new thing moves
      if (mode === 'place') return;
      setSelected(uid);
    },
    [mode],
  );

  const onMove = useCallback(
    (uid: string, x: number, z: number) => {
      if (mode === 'place' && uid !== GHOST) return;
      setDraft((d) => d.map((e) => (e.uid === uid ? { ...e, x, z } : e)));
    },
    [mode],
  );

  const startEdit = () => {
    if (!house) return;
    setFridgeOpen(false);
    setDairyOpen(false);
    setView('inside');
    setDraft(house.layout);
    setSelected(null);
    setMode('edit');
  };

  const cancel = () => {
    setSelected(null);
    setDraft([]);
    setMode('look');
  };

  const rotate = () => {
    const uid = mode === 'place' ? GHOST : selected;
    if (!uid) return;
    setDraft((d) => d.map((e) => (e.uid === uid ? { ...e, rot: (e.rot + 1) % 4 } : e)));
  };

  const saveEdit = async () => {
    if (!house) return;
    if (sameLayout(draft, house.layout)) return cancel();
    if (layoutProblem(draft)) {
      setNotice(t('house.page.overlap'));
      return;
    }
    setBusy(true);
    try {
      apply(await saveHouseLayout(token(), draft));
      cancel();
    } catch {
      setNotice(t('house.page.saveFailed'));
    } finally {
      setBusy(false);
    }
  };

  const pick = (itemId: string) => {
    if (!house) return;
    const spot = freeSpot(house.layout, itemId);
    if (!spot) {
      setNotice(t('house.page.noRoom'));
      return;
    }
    setView('inside');
    setDraft([...house.layout, { uid: GHOST, itemId, ...spot }]);
    setSelected(GHOST);
    setMode('place');
  };

  const buy = async () => {
    if (!ghost || !ghostFits) return;
    setBusy(true);
    try {
      apply(await buyHouseItem(token(), { itemId: ghost.itemId, x: ghost.x, z: ghost.z, rot: ghost.rot }));
      cancel();
    } catch (err) {
      const status = (err as { response?: { status?: number } }).response?.status;
      setNotice(t(status === 400 ? 'house.page.buyRefused' : 'house.page.saveFailed'));
    } finally {
      setBusy(false);
    }
  };

  // one dairy or fire call: on success the new state, on 402 "not enough", else the given failure text
  const act = async (call: () => Promise<Awaited<ReturnType<typeof fetchHouse>>>, failed: string) => {
    setBusy(true);
    try {
      apply(await call());
    } catch (err) {
      const status = (err as { response?: { status?: number } }).response?.status;
      if (status === 402) setNotice(t('house.page.notEnoughCurrency'));
      else if (status === 409) setNotice(t('house.page.fireNone'));
      else setNotice(t(failed));
    } finally {
      setBusy(false);
    }
  };

  const churn = (to: 'cream' | 'iceCream') => act(() => churnMilk(token(), to), 'house.page.churnFailed');
  const feed = (currency: 'cream' | 'iceCream') => act(() => feedPenguin(token(), currency), 'house.page.feedFailed');
  const stoke = () => act(() => stokeFire(token()), 'house.page.fireFailed');

  const containers = milkContainers(milk);
  const canTurn = mode === 'place' || (mode === 'edit' && selected);

  return (
    // full screen between the navbar and the tab bar, like the school was: the house is the page
    <div className="fixed inset-x-0 top-13 bottom-(--tabbar-h) overflow-hidden bg-[linear-gradient(to_bottom,#eaf5fb_0%,#d3e8f4_100%)]">
      <div className="contents">
        {/* over the room's top edge: back, title, the balances */}
        <div className="pointer-events-none absolute inset-x-3 top-3 z-20 flex items-center gap-2 [&>*]:pointer-events-auto">
          <Link
            to="/home"
            aria-label={t('house.page.back')}
            className="flex h-10 w-10 flex-none items-center justify-center rounded-full border border-line bg-white text-ink no-underline shadow-sm hover:bg-white/70"
          >
            <IoArrowBack size={20} aria-hidden="true" />
          </Link>
          <h1 className="m-0 hidden rounded-full bg-white/90 px-4 py-2 text-[16px] font-extrabold leading-tight tracking-[-0.02em] text-ink shadow-sm backdrop-blur sm:block">
            {t('house.card.title')}
          </h1>
          {house && (
            <div className="ml-auto flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => mode === 'look' && setFridgeOpen((o) => !o)}
                className="flex items-center gap-1.5 rounded-full border border-line bg-white px-2.5 py-1.5 text-[14px] font-semibold text-ink shadow-sm hover:bg-white/70 sm:px-3"
              >
                <MilkIcon size={18} className="text-[#3b82b8]" />
                {milk}
              </button>
              {CURRENCIES.filter((c) => c.key !== 'bitAward').map((c) => (
                <span
                  key={c.key}
                  title={t(c.labelKey)}
                  className="flex items-center gap-1.5 rounded-full border border-line bg-white px-2.5 py-1.5 text-[14px] font-semibold text-ink shadow-sm sm:px-3"
                >
                  <c.icon size={18} className={c.textClasses} />
                  {balances[c.key as HouseCurrency]}
                </span>
              ))}
            </div>
          )}
        </div>

        {hungry && mode === 'look' && (
          <div className="absolute inset-x-3 top-16 z-10 mx-auto flex max-w-[560px] flex-wrap items-center gap-3 rounded-card border border-line bg-white/90 px-4 py-3 shadow-sm backdrop-blur">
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

        {/* the room */}
        <div className="absolute inset-0">
          {house && no3d && (
            <p className="pointer-events-none absolute inset-0 m-0 flex items-center justify-center px-6 text-center text-[15px] text-dim">
              {t('house.page.no3d')}
            </p>
          )}
          {house && !sceneReady && !no3d && (
            <p className="pointer-events-none absolute inset-0 m-0 flex animate-pulse items-center justify-center text-[15px] text-dim">
              {t('house.page.loading')}
            </p>
          )}
          {failed && (
            <p className="absolute inset-0 m-0 flex items-center justify-center px-6 text-center text-[15px] text-dim">
              {t('house.page.loadFailed')}
            </p>
          )}
          {house && !no3d && (
            <SceneBoundary onError={() => setNo3d(true)}>
              <Suspense fallback={null}>
                <HouseScene
                  layout={layout}
                  editing={editing}
                  selected={selected}
                  fridgeOpen={fridgeOpen}
                  view={view}
                  warm={warm}
                  penguin={penguin}
                  look={look}
                  onSelect={onSelect}
                  onMove={onMove}
                  onFridge={() => setFridgeOpen((o) => !o)}
                  onPenguinTap={onPenguinTap}
                  onReady={onSceneReady}
                />
              </Suspense>
            </SceneBoundary>
          )}

          {mode === 'look' && house && !fridgeOpen && !hungry && (
            <p className="pointer-events-none absolute left-3 top-16 m-0 max-w-[calc(100%-13rem)] rounded-2xl bg-white/80 px-3 py-1 backdrop-blur text-[13px] text-dim">{t('house.page.hint')}</p>
          )}

          {/* the fire: warm until, or cold */}
          {mode === 'look' && house && (warm || hasFireplace) && (
            <p className="pointer-events-none absolute right-3 top-16 m-0 flex items-center gap-1 rounded-2xl bg-white/80 px-3 py-1 backdrop-blur text-[13px] font-semibold text-ink">
              <IoFlameOutline size={14} aria-hidden="true" className={warm ? 'text-orange-500' : 'text-dim'} />
              {warm && house.warmThrough
                ? t('house.page.warmUntil', {
                    date: new Date(`${house.warmThrough}T12:00:00`).toLocaleDateString(i18n.language, {
                      day: 'numeric',
                      month: 'long',
                    }),
                  })
                : t('house.page.cold')}
            </p>
          )}

          {/* look from inside or outside */}
          {mode === 'look' && house && (
            <button
              type="button"
              onClick={() => setView((v) => (v === 'inside' ? 'outside' : 'inside'))}
              aria-label={t(view === 'inside' ? 'house.page.viewOutside' : 'house.page.viewInside')}
              title={t(view === 'inside' ? 'house.page.viewOutside' : 'house.page.viewInside')}
              className="absolute right-3 top-[6.25rem] flex h-9 w-9 items-center justify-center rounded-full border border-line bg-white text-ink shadow-sm hover:bg-white/80"
            >
              {view === 'inside' ? <IoExpandOutline size={18} aria-hidden="true" /> : <IoContractOutline size={18} aria-hidden="true" />}
            </button>
          )}
          {editing && (
            <p className="pointer-events-none absolute left-3 top-16 m-0 max-w-[calc(100%-1.5rem)] rounded-2xl bg-white/80 px-3 py-1 backdrop-blur text-[13px] text-dim">
              {mode === 'place' ? t('house.page.placeHint') : t('house.page.editHint')}
            </p>
          )}

          {/* the fridge, open */}
          {fridgeOpen && mode === 'look' && house && (
            <div className="absolute inset-x-3 bottom-16 mx-auto max-w-[420px] rounded-card lg:inset-x-auto lg:bottom-auto lg:right-3 lg:top-16 lg:w-[300px] border border-line bg-white/95 p-4 shadow-lg backdrop-blur">
              <div className="mb-2 flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-[16px] font-extrabold text-ink">
                  <IoSnowOutline size={18} aria-hidden="true" />
                  {t('house.page.fridge')}
                </span>
                <button
                  type="button"
                  aria-label={t('house.page.close')}
                  onClick={() => setFridgeOpen(false)}
                  className="flex h-8 w-8 items-center justify-center rounded-full text-ink hover:bg-black/5"
                >
                  <IoClose size={18} aria-hidden="true" />
                </button>
              </div>
              {containers.length ? (
                <ul className="m-0 grid list-none grid-cols-2 gap-2 p-0">
                  {containers.map((c) => (
                    <li key={c.id} className="flex items-center gap-2 rounded-xl bg-[#eef6fb] p-2">
                      <img src={thumb(`milk_${c.id}`)} alt="" className="h-11 w-11 flex-none object-contain" />
                      <span className="min-w-0">
                        <span className="block text-[13px] font-semibold leading-tight text-ink">
                          {t(`house.milk.${c.id}`)}
                        </span>
                        <span className="block text-[13px] text-dim">× {c.count}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="m-0 py-3 text-center text-[14px] text-dim">{t('house.page.empty')}</p>
              )}
              <p className="m-0 mt-3 text-[14px] font-semibold text-ink">{t('house.card.milk', { count: milk })}</p>
              <p className="m-0 text-[13px] text-dim">
                {milk > 0 ? t('house.page.drinks', { count: house.daysOfMilk }) : t('house.card.hungry')}
              </p>
            </div>
          )}

          {/* the dairy: churn up the ladder, feed the penguin */}
          {dairyOpen && mode === 'look' && house && (
            <div className="absolute inset-x-3 bottom-16 mx-auto max-w-[420px] rounded-card border border-line bg-white/95 p-4 shadow-lg backdrop-blur lg:inset-x-auto lg:bottom-auto lg:left-3 lg:top-16 lg:w-[320px]">
              <div className="mb-2 flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-[16px] font-extrabold text-ink">
                  <IoFlaskOutline size={18} aria-hidden="true" />
                  {t('house.page.dairy')}
                </span>
                <button
                  type="button"
                  aria-label={t('house.page.close')}
                  onClick={() => setDairyOpen(false)}
                  className="flex h-8 w-8 items-center justify-center rounded-full text-ink hover:bg-black/5"
                >
                  <IoClose size={18} aria-hidden="true" />
                </button>
              </div>
              <DairySection title={t('house.page.churn')}>
                <DairyAction
                  label={t('house.page.churnCream')}
                  gives="cream"
                  cost={[['bitAward', CHURN_COST.cream.bitAward]]}
                  balances={balances}
                  busy={busy}
                  onClick={() => churn('cream')}
                />
                <DairyAction
                  label={t('house.page.churnIceCream')}
                  gives="iceCream"
                  cost={[
                    ['cream', CHURN_COST.iceCream.cream],
                    ['bitAward', CHURN_COST.iceCream.bitAward],
                  ]}
                  balances={balances}
                  busy={busy}
                  onClick={() => churn('iceCream')}
                />
              </DairySection>
              <DairySection title={t('house.page.feed')}>
                <DairyAction
                  label={t('house.page.feedCream')}
                  note={t('house.page.feedDays', { count: FEED_DAYS.cream })}
                  cost={[['cream', 1]]}
                  balances={balances}
                  busy={busy}
                  onClick={() => feed('cream')}
                />
                <DairyAction
                  label={t('house.page.feedIceCream')}
                  note={t('house.page.feedDays', { count: FEED_DAYS.iceCream })}
                  cost={[['iceCream', 1]]}
                  balances={balances}
                  busy={busy}
                  onClick={() => feed('iceCream')}
                />
              </DairySection>
            </div>
          )}

          {notice && (
            <div
              role="status"
              className="absolute bottom-16 left-1/2 -translate-x-1/2 rounded-full bg-ink px-4 py-2 text-[13px] font-semibold text-white shadow-lg"
            >
              {notice}
            </div>
          )}

          {/* the toolbar along the bottom of the room */}
          <div className="absolute bottom-3 right-3 flex flex-wrap justify-end gap-2">
            {mode === 'look' && house && (
              <>
                <ToolButton
                  onClick={() => {
                    setFridgeOpen(false);
                    setDairyOpen((o) => !o);
                  }}
                  icon={<IoFlaskOutline size={18} />}
                  label={t('house.page.dairy')}
                />
                {hasFireplace && (
                  <ToolButton
                    onClick={stoke}
                    disabled={busy || milk < FIRE.fuel}
                    icon={<IoFlameOutline size={18} />}
                    label={
                      <>
                        {t(warm ? 'house.page.fireStoke' : 'house.page.fireLight')}
                        <span className="inline-flex items-center gap-0.5 opacity-80">
                          <MilkIcon size={14} />
                          {FIRE.fuel}
                        </span>
                      </>
                    }
                  />
                )}
                <ToolButton onClick={startEdit} icon={<IoConstructOutline size={18} />} label={t('house.page.edit')} />
                <ToolButton
                  onClick={() => {
                    setFridgeOpen(false);
                    setDairyOpen(false);
                    setView('inside');
                    setMode('shop');
                  }}
                  icon={<IoCartOutline size={18} />}
                  label={t('house.page.shop')}
                  primary
                />
              </>
            )}
            {editing && (
              <>
                {canTurn && <ToolButton onClick={rotate} icon={<IoRefresh size={18} />} label={t('house.page.rotate')} />}
                <ToolButton onClick={cancel} icon={<IoClose size={18} />} label={t('house.page.cancel')} />
                {mode === 'edit' ? (
                  <ToolButton
                    onClick={saveEdit}
                    disabled={busy}
                    icon={<IoCheckmark size={18} />}
                    label={t('house.page.done')}
                    primary
                  />
                ) : (
                  <ToolButton
                    onClick={buy}
                    disabled={busy || !ghostFits}
                    icon={ghostItem ? <CurrencyIcon currency={ghostItem.currency} size={18} /> : <MilkIcon size={18} />}
                    label={t('house.page.buy', { price: ghostItem?.price ?? 0 })}
                    primary
                  />
                )}
              </>
            )}
          </div>

          {/* the shop */}
          {mode === 'shop' && (
            <div className="absolute inset-x-3 bottom-3 top-16 z-10 flex flex-col overflow-hidden rounded-card border border-line bg-white/95 shadow-lg backdrop-blur sm:left-auto sm:w-[360px]">
              <div className="flex items-center justify-between border-b border-line px-4 py-3">
                <span className="flex items-center gap-1.5 text-[16px] font-extrabold text-ink">
                  <IoCartOutline size={18} aria-hidden="true" />
                  {t('house.page.shop')}
                </span>
                <button
                  type="button"
                  aria-label={t('house.page.close')}
                  onClick={() => setMode('look')}
                  className="flex h-8 w-8 items-center justify-center rounded-full text-ink hover:bg-black/5"
                >
                  <IoClose size={18} aria-hidden="true" />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto p-3">
                {SHOP_TIERS.map(({ currency, items }) => (
                  <section key={currency} className="mb-3 last:mb-0">
                    <h3 className="m-0 mb-2 flex items-center gap-1.5 text-[12px] font-bold uppercase tracking-wide text-dim">
                      <CurrencyIcon currency={currency} size={14} />
                      {t(`house.page.tier.${currency}`)}
                    </h3>
                    <ul className="m-0 grid list-none grid-cols-2 gap-2 p-0">
                      {items.map((item) => {
                        const short = balances[item.currency] < item.price;
                        return (
                          <li key={item.id}>
                            <button
                              type="button"
                              onClick={() => (short ? setNotice(t('house.page.notEnoughCurrency')) : pick(item.id))}
                              aria-disabled={short}
                              className={`flex w-full flex-col items-center gap-1 rounded-xl border border-line bg-[#f5fafd] p-2 text-ink transition-colors hover:bg-[#e6f1f8] ${short ? 'opacity-50' : ''}`}
                            >
                              <img src={thumb(item.id)} alt="" className="h-20 w-20 object-contain" />
                              <span className="text-[13px] font-semibold leading-tight">{t(`house.items.${item.id}`)}</span>
                              <span className="flex items-center gap-1 text-[13px] text-dim">
                                <CurrencyIcon currency={item.currency} size={14} />
                                {item.price}
                              </span>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

function ToolButton({
  onClick,
  icon,
  label,
  primary,
  disabled,
}: {
  onClick: () => void;
  icon: React.ReactNode;
  label: React.ReactNode;
  primary?: boolean;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-[14px] font-semibold shadow-sm transition-opacity disabled:opacity-40 ${
        primary ? 'bg-ink text-white hover:opacity-90' : 'border border-line bg-white text-ink hover:bg-white/80'
      }`}
    >
      <span aria-hidden="true" className="flex">
        {icon}
      </span>
      {label}
    </button>
  );
}

function CurrencyIcon({ currency, size }: { currency: HouseCurrency; size: number }) {
  const c = CURRENCY_BY_KEY[currency];
  return <c.icon size={size} className={currency === 'bitAward' ? 'text-[#3b82b8]' : c.textClasses} />;
}

function DairySection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="mt-3 first:mt-0">
      <p className="m-0 mb-1.5 text-[12px] font-bold uppercase tracking-wide text-dim">{title}</p>
      <div className="flex flex-col gap-2">{children}</div>
    </div>
  );
}

/** One dairy button: what it is, what it costs (icons), disabled when a balance is short. */
function DairyAction({
  label,
  note,
  gives,
  cost,
  balances,
  busy,
  onClick,
}: {
  label: string;
  note?: string;
  gives?: HouseCurrency;
  cost: [HouseCurrency, number][];
  balances: Record<HouseCurrency, number>;
  busy: boolean;
  onClick: () => void;
}) {
  const short = cost.some(([currency, n]) => balances[currency] < n);
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={busy || short}
      className="flex items-center justify-between gap-2 rounded-xl border border-line bg-[#eef6fb] px-3 py-2 text-left text-ink transition-colors hover:bg-[#e1eff8] disabled:opacity-50"
    >
      <span className="flex min-w-0 items-center gap-1.5 text-[13px] font-semibold leading-tight">
        {gives && <CurrencyIcon currency={gives} size={16} />}
        {label}
        {note && <span className="font-normal text-dim">{note}</span>}
      </span>
      <span className="flex flex-none items-center gap-2 text-[13px] text-dim">
        {cost.map(([currency, n]) => (
          <span key={currency} className="flex items-center gap-0.5">
            <CurrencyIcon currency={currency} size={14} />
            {n}
          </span>
        ))}
      </span>
    </button>
  );
}

export default PenguinHouse;
