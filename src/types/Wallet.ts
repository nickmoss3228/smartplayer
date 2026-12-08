// The wallet is a ladder: milk, cream, ice-cream. `bitAward` is still the key
// for MILK (kept for history); cream and ice-cream come only from churning milk
// in the penguin's house.
export interface Wallet {
  bitAward: number;
  cream: number;
  iceCream: number;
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
