// Shared source of truth for the 2 in-app currencies, milk and cream
// (Dashboard wallet, Navbar chips, StoryPreviewModal "earn" blurb,
// Quiz/VocabQuiz reward badges) so the icon/color per currency never drifts
// between surfaces.
import { LuBeaker, LuIceCreamCone } from "react-icons/lu";
// Milk (key bitAward) shows as a glass of milk: the learner earns it to feed the penguin
// and build its house. The stored value is unchanged, 1 milk = 1 glass. Cream is churned from
// milk in the house; ice cream is made from cream there and eaten at once (no balance).
import { MilkIcon } from "../components/ui/MilkIcon";
import { Wallet } from "../types/Wallet";

export interface CurrencyMeta {
  key: keyof Wallet;
  /** English fallback; surfaces show t(labelKey) */
  label: string;
  labelKey: string;
  icon: React.ComponentType<{ size?: number; className?: string }>;
  /** bg+text classes for a filled chip (Dashboard-style) */
  chipClasses: string;
  /** text-only color for compact badges/inline mentions */
  textClasses: string;
}

export const CURRENCIES: CurrencyMeta[] = [
  {
    key: "bitAward",
    label: "Milk",
    labelKey: "currency.bitAward",
    icon: MilkIcon,
    chipClasses: "bg-amber-50 text-amber-600",
    textClasses: "text-amber-600",
  },
  {
    key: "cream",
    label: "Cream",
    labelKey: "currency.cream",
    icon: LuBeaker,
    chipClasses: "bg-orange-50 text-orange-600",
    textClasses: "text-orange-600",
  },
];

/** Ice cream is not a currency, but the house shows it with this look. */
export const ICE_CREAM_META = {
  labelKey: "currency.iceCream",
  icon: LuIceCreamCone,
  textClasses: "text-pink-600",
} as const;

// Must stay in sync with backend/src/config/currency.js — the server is the
// source of truth for actual awards, this is only for the pre-earn UI blurb
// and the post-quiz reward badge.
export const QUIZ_PASS_BITAWARD = 5;
export const PHRASE_REPEAT_MILK: Record<number, number> = { 1: 0, 2: 1, 3: 2 };

// Mirror of the house costs/rations on the server (progress house churn/feed).
// Churning pays these out of the wallet; feeding gives the penguin this many days.
export const CHURN_COST = {
  cream: { bitAward: 10 },
} as const;
export const FEED_DAYS = { bitAward: 1, cream: 3 } as const;
/** One ice cream: made from this much cream and eaten at once, feeding him feedDays. */
export const ICE_CREAM = { cost: { cream: 5 }, feedDays: 7 } as const;
/** Cream paid straight for bigger achievements (server: config/currency.js CREAM_REWARDS). */
export const CREAM_REWARDS = { masteredWords: 3, storyFinished: 2, streakWeek: 1 } as const;
/** Days before a batch goes stale. */
export const SHELF_LIFE_DAYS = { bitAward: 7, cream: 30 } as const;
