import axios from "axios";
import { API_BASE } from "./apiClient";
import type { PenguinLook } from "../config/wardrobeCatalog";
import type { WalletBalances } from "./schoolServices";

/**
 * The penguin's wardrobe (backend controllers/progress.controller.js): what he
 * wears and which colours, hats, shoes and clothes the learner owns. Buying
 * and saving answer with the same shape, so the wallet stays current.
 */
export interface PenguinState {
  look: PenguinLook;
  ownedItemIds: string[];
}

export interface PenguinResponse {
  penguin: PenguinState;
  wallet: WalletBalances;
}

const auth = (token: string) => ({ headers: { Authorization: `Bearer ${token}` } });

export const fetchPenguin = async (token: string): Promise<PenguinResponse> => {
  const res = await axios.get(`${API_BASE}/api/progress/penguin`, auth(token));
  return res.data;
};

/** Buy one item (and put it on, by default). 402 `{currency}` when short, 409 when owned. */
export const buyWardrobeItem = async (token: string, itemId: string, wear = true): Promise<PenguinResponse> => {
  const res = await axios.post(`${API_BASE}/api/progress/penguin/items`, { itemId, wear }, auth(token));
  return res.data;
};

/** Save what he wears. 400 if something in it is not owned. */
export const savePenguinLook = async (token: string, look: PenguinLook): Promise<PenguinResponse> => {
  const res = await axios.put(`${API_BASE}/api/progress/penguin/look`, { look }, auth(token));
  return res.data;
};
