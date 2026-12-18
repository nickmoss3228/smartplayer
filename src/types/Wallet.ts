// The wallet: milk and cream, both of which go stale (milk after 7 days, cream
// after 30). `bitAward` is still the key for MILK (kept for history). Cream is
// churned from milk and paid for a few bigger achievements. Ice cream is not
// kept: it is made from cream and eaten at once in the house.
export interface Wallet {
  bitAward: number;
  cream: number;
}

/** The next batch of a currency to go stale. */
export interface StaleSoon {
  amount: number;
  /** ISO time it goes stale. */
  expiresAt: string;
}

/** A surprise reward the server rolled on top of a normal payout. */
export type RewardBonus = {
  kind: "surprise" | "golden" | "goldenWord";
  /** Always milk now; the amount is in milk. */
  currency: "bitAward";
  amount: number;
  /** goldenWord only: the (first) golden word guessed, and how many were. */
  word?: string;
  count?: number;
};
