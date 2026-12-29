// auth/Dashboard/WardrobeDialog.tsx
//
// The penguin's wardrobe, opened from the shop (/home/shop), the Dashboard's portrait and «Персонаж»
// card (and from /dashboard#character). A large live 3D penguin on one side,
// tabs of colours, hats, shoes and clothes on the other. Tapping an item puts
// it on the draft at once; an item the learner does not own yet can be tried
// the same way and then bought with its own currency. Save keeps the draft.
// Full screen on phones, a centred dialog from `sm` up. Not a Sheet: it closes
// only from its button, the backdrop or Escape.
import React, { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { IoBan, IoCheckmark, IoClose, IoLockClosed } from "react-icons/io5";
import Mascot from "../../components/Mascot/Mascot";
import { CURRENCIES } from "../../config/currencies";
import {
  STARTER_ITEM_IDS,
  WARDROBE_ITEMS,
  WARDROBE_SLOTS,
  getWardrobeItem,
  type PenguinLook,
  type WardrobeItem,
  type WardrobeSlot,
} from "../../config/wardrobeCatalog";
import { usePenguin } from "../../context/PenguinContext";
import { itemPictureUrl } from "../../components/Penguin/portraits";
import { useExperience } from "../../context/ExperienceContext";
import { useWallet } from "../../context/WalletContext";
import { useBackLayer } from "../../hooks/useBackNav";

interface WardrobeDialogProps {
  onClose: () => void;
  /** Open on this piece, already tried on (from the shop). */
  initialItem?: string;
}

const CURRENCY_BY_KEY = Object.fromEntries(CURRENCIES.map((c) => [c.key, c]));

const sameLook = (a: PenguinLook, b: PenguinLook) =>
  a.color === b.color && a.hat === b.hat && a.shoes === b.shoes && a.outfit === b.outfit;

function CurrencyPrice({ item, className = "" }: { item: WardrobeItem; className?: string }) {
  const c = CURRENCY_BY_KEY[item.currency];
  return (
    <span className={`inline-flex items-center gap-1 ${className}`}>
      <c.icon size={14} className={c.textClasses} />
      {item.price}
    </span>
  );
}

const WardrobeDialog: React.FC<WardrobeDialogProps> = ({ onClose, initialItem }) => {
  const { t } = useTranslation();
  const { look, ownedItemIds, loading, buy, wear } = usePenguin();
  const { wallet } = useWallet();
  const { economy } = useExperience();
  /** The level that gives this piece, or 0 when it is for sale. */
  const giftLevel = (id: string) => economy.levels.findIndex((l) => l.unlocks.includes(id)) + 1;
  const closeRef = useRef<HTMLButtonElement>(null);
  const [tab, setTab] = useState<WardrobeSlot>(() => getWardrobeItem(initialItem)?.slot ?? "color");
  const [draft, setDraft] = useState<PenguinLook>(() => {
    const first = getWardrobeItem(initialItem);
    return first ? { ...look, [first.slot]: first.id } : look;
  });
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [justSaved, setJustSaved] = useState(false);

  // the parent passes a fresh onClose every render; the listener must not be re-bound for it
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  useBackLayer(true, onClose);

  useEffect(() => {
    closeRef.current?.focus();
    const { overflow } = document.body.style;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCloseRef.current();
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = overflow;
      document.removeEventListener("keydown", onKey);
    };
  }, []);

  // the saved look changes when it loads (the page opened straight onto #character) and when a
  // purchase puts the new thing on: take over only the slots that changed there, so a colour
  // being tried on survives buying a hat
  const savedKey = `${look.color},${look.hat},${look.shoes},${look.outfit}`;
  const prevSaved = useRef<PenguinLook>(look);
  useEffect(() => {
    const prev = prevSaved.current;
    prevSaved.current = look;
    setDraft((d) => ({
      color: look.color !== prev.color ? look.color : d.color,
      hat: look.hat !== prev.hat ? look.hat : d.hat,
      shoes: look.shoes !== prev.shoes ? look.shoes : d.shoes,
      outfit: look.outfit !== prev.outfit ? look.outfit : d.outfit,
    }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [savedKey]);

  useEffect(() => {
    if (!notice) return;
    const id = window.setTimeout(() => setNotice(null), 3200);
    return () => window.clearTimeout(id);
  }, [notice]);

  const owned = useMemo(() => new Set([...STARTER_ITEM_IDS, ...ownedItemIds]), [ownedItemIds]);
  const balance = (key: string) => (wallet as unknown as Record<string, number> | null)?.[key] ?? 0;

  const items = WARDROBE_ITEMS.filter((i) => i.slot === tab);
  // the item of this tab on the draft, if the learner does not own it yet
  const picked = getWardrobeItem(draft[tab]);
  const waitsFor = picked && !owned.has(picked.id) ? giftLevel(picked.id) : 0;
  const toBuy = picked && !owned.has(picked.id) && !waitsFor ? picked : null;
  const short = toBuy ? balance(toBuy.currency) < toBuy.price : false;
  const unowned = WARDROBE_SLOTS.flatMap((slot) => (draft[slot] && !owned.has(draft[slot]!) ? [draft[slot]!] : []));
  const hasUnowned = unowned.length > 0;
  // the highest level the draft waits for, or 0 when everything new on it is for sale
  const draftLevel = Math.max(0, ...unowned.map(giftLevel));
  const changed = !sameLook(draft, look);

  const choose = (slot: WardrobeSlot, id: string | null) => {
    setJustSaved(false);
    setDraft((d) => ({ ...d, [slot]: id }));
  };

  const onBuy = async () => {
    if (!toBuy || short || busy) return;
    setBusy(true);
    const res = await buy(toBuy.id, true);
    setBusy(false);
    if (!res.ok) setNotice(t(res.short !== undefined ? "wardrobe.notEnough" : "wardrobe.buyFailed"));
  };

  const onSave = async () => {
    if (!changed || hasUnowned || busy) return;
    setBusy(true);
    const res = await wear(draft);
    setBusy(false);
    if (res.ok) setJustSaved(true);
    else setNotice(t("wardrobe.saveFailed"));
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-stretch sm:items-center justify-center sm:p-6">
      <div className="absolute inset-0 bg-black/70 dialog-backdrop-in" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="wardrobe-title"
        className="relative w-full sm:max-w-4xl h-full sm:h-auto sm:max-h-[90vh] bg-room sm:rounded-card overflow-y-auto flex flex-col dialog-panel-in shadow-xl"
      >
        <div className="sticky top-0 z-10 flex items-center gap-3 h-14 px-4 sm:px-6 bg-room/95 border-b border-line flex-shrink-0">
          <h2 id="wardrobe-title" className="m-0 flex-1 text-[17px] font-extrabold text-ink">
            {t("wardrobe.title")}
          </h2>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label={t("wardrobe.close")}
            className="w-11 h-11 -mr-2 flex items-center justify-center rounded-full hover:bg-black/[0.05] transition-colors focus-visible:outline-2 focus-visible:outline-signal"
          >
            <IoClose size={22} className="text-ink" />
          </button>
        </div>

        <div className="p-3 sm:p-6 flex flex-col sm:flex-row gap-4 sm:gap-6">
          {/* the penguin, wearing the draft */}
          <div className="flex-shrink-0 flex items-start justify-center sm:sticky sm:top-20 sm:w-[44%] sm:self-start rounded-card bg-[linear-gradient(to_bottom,#eaf5fb_0%,#d3e8f4_100%)] py-2">
            <Mascot action="idle" look={draft} className="w-[46vw] max-w-[220px] sm:w-full sm:max-w-[300px]" />
          </div>

          <div className="flex-1 min-w-0 flex flex-col gap-3">
            <div role="tablist" aria-label={t("wardrobe.title")} className="flex gap-1 rounded-full bg-black/[0.05] p-1">
              {WARDROBE_SLOTS.map((slot) => (
                <button
                  key={slot}
                  type="button"
                  role="tab"
                  id={`wardrobe-tab-${slot}`}
                  aria-selected={tab === slot}
                  aria-controls="wardrobe-panel"
                  onClick={() => setTab(slot)}
                  className={`flex-1 h-9 rounded-full px-2 text-[13px] font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-signal ${
                    tab === slot ? "bg-white text-ink shadow-sm" : "text-dim hover:text-ink"
                  }`}
                >
                  {t(`wardrobe.tabs.${slot}`)}
                </button>
              ))}
            </div>

            <ul
              id="wardrobe-panel"
              role="tabpanel"
              aria-labelledby={`wardrobe-tab-${tab}`}
              className="m-0 p-0 list-none grid grid-cols-3 gap-2"
            >
              {tab !== "color" && (
                <li>
                  <Tile selected={draft[tab] === null} onClick={() => choose(tab, null)} label={t("wardrobe.none")}>
                    <IoBan size={28} aria-hidden="true" className="text-dim" />
                  </Tile>
                </li>
              )}
              {items.map((item) => {
                const has = owned.has(item.id);
                const gift = has ? 0 : giftLevel(item.id);
                return (
                  <li key={item.id}>
                    <Tile selected={draft[tab] === item.id} onClick={() => choose(tab, item.id)} label={t(`wardrobe.items.${item.id}`)}>
                      {item.hex ? (
                        <span
                          aria-hidden="true"
                          className="block w-9 h-9 rounded-full border border-black/10"
                          style={{ backgroundColor: item.hex }}
                        />
                      ) : (
                        <img src={itemPictureUrl(item.id) ?? undefined} alt="" loading="lazy" className="block h-16 w-16 object-contain" />
                      )}
                      {has ? (
                        <span className="text-[12px] text-dim">{item.starter ? "" : t("wardrobe.owned")}</span>
                      ) : gift ? (
                        <span className="inline-flex items-center gap-1 text-[12px] font-semibold text-dim">
                          <IoLockClosed size={12} aria-hidden="true" />
                          {t("wardrobe.level", { n: gift })}
                        </span>
                      ) : (
                        <CurrencyPrice item={item} className="text-[12px] text-dim" />
                      )}
                    </Tile>
                  </li>
                );
              })}
            </ul>

            <div className="min-h-11 flex items-center justify-between gap-3">
              {toBuy ? (
                <button
                  type="button"
                  onClick={onBuy}
                  disabled={short || busy}
                  className="inline-flex items-center gap-2 h-11 px-5 rounded-full bg-ink text-white text-[14px] font-semibold disabled:opacity-40 hover:opacity-90 transition-opacity"
                >
                  {t("wardrobe.buy")}
                  <CurrencyPrice item={toBuy} className="rounded-full bg-white px-2 py-0.5 text-ink" />
                </button>
              ) : waitsFor ? (
                <span className="text-[14px] font-semibold text-ink">{t("wardrobe.waits", { n: waitsFor })}</span>
              ) : (
                <span />
              )}
              {toBuy && short && <span className="text-[13px] text-dim">{t("wardrobe.notEnough")}</span>}
            </div>
          </div>
        </div>

        <div className="mt-auto sticky bottom-0 flex items-center justify-end gap-3 px-4 sm:px-6 py-3 bg-room/95 border-t border-line">
          <span role="status" className="flex-1 text-[13px] text-dim">
            {notice ?? (hasUnowned && changed ? (draftLevel ? t("wardrobe.needLevel", { n: draftLevel }) : t("wardrobe.needBuy")) : justSaved && !changed ? t("wardrobe.saved") : "")}
          </span>
          <button
            type="button"
            onClick={onSave}
            disabled={!changed || hasUnowned || busy || loading}
            className="inline-flex items-center gap-1.5 h-11 px-6 rounded-full bg-ink text-white text-[14px] font-semibold disabled:opacity-40 hover:opacity-90 transition-opacity"
          >
            {justSaved && !changed && <IoCheckmark size={16} aria-hidden="true" />}
            {t("wardrobe.save")}
          </button>
        </div>
      </div>
    </div>
  );
};

function Tile({
  selected,
  onClick,
  label,
  children,
}: {
  selected: boolean;
  onClick: () => void;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      className={`h-full w-full min-h-[92px] flex flex-col items-center justify-center gap-1 rounded-xl border-2 bg-white p-2 text-ink transition-colors hover:bg-[#f5fafd] focus-visible:outline-2 focus-visible:outline-signal ${
        selected ? "border-ink" : "border-line"
      }`}
    >
      {children}
      <span className="text-[13px] font-semibold leading-tight text-center">{label}</span>
    </button>
  );
}

export default WardrobeDialog;
