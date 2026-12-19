// The wallet: milk and cream, both of which go stale (milk after 7 days, cream
// after 30). `bitAward` is still the key for MILK (kept for history). Cream is
// churned from milk and paid for a few bigger achievements. Ice cream is not
// kept: it is made from cream and eaten at once in the house.
//
// These types are the API contract's (backend/src/api/wallet.ts), so the
// frontend, the backend and the mobile app agree on them by construction.
// They are re-exported here so the existing imports of types/Wallet keep working.
export type { RewardBonus, StaleSoon, Wallet, WalletResponse } from "@api/wallet";
