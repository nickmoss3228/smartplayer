// services/entitlementServices.ts
// What the signed-in account has paid for. Follows the shared-client shape
// documented at the top of walletServices.ts.
import { api } from "./apiClient";

import type { EntitlementRow, EntitlementsResponse } from "@api/user";

// The wire shape is the API contract's (backend/src/api/user.ts). `ownedStories`
// is what the client gates on, never the rows; `purchasableSkus` is what the
// SERVER will price right now (the bundled catalog carries production defaults,
// so this lets staging offer placeholder stories without a different build).
export type { EntitlementRow };
export type Entitlements = EntitlementsResponse;

/**
 * The empty state — used for guests and whenever the call fails.
 *
 * Failing to "owns nothing" rather than "owns everything" is deliberate. Hiding
 * a story is an editorial choice, so fetchPublishedStoriesList fails open;
 * access is a commercial one, so this fails closed. The user sees a padlock and
 * a working shop rather than a play button that 403s.
 */
export const NO_ENTITLEMENTS: Entitlements = {
  entitlements: [],
  ownedStories: [],
  currency: "RUB",
  purchasableSkus: [],
};

export const fetchEntitlements = async (): Promise<Entitlements> => {
  const res = await api.get("/api/user/entitlements");
  return res.data;
};
