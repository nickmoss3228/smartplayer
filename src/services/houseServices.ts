import axios from "axios";
import { API_BASE } from "./apiClient";
import type { HouseEntry } from "../config/houseCatalog";
import type { WalletBalances } from "./schoolServices";
import type { StaleSoon } from "../types/Wallet";

/**
 * The penguin's house (backend controllers/house.controller.js). Every call
 * first lets the penguin drink what he is owed for the days since he last did
 * (one glass of milk a day out of the bitAward balance), so what comes back is
 * always today's state.
 */
export interface HouseState {
  layout: HouseEntry[];
  /** The last Moscow day ("YYYY-MM-DD") he has had his milk for. */
  fedThrough: string;
  /** The fridge ran out: he is hungry until the learner earns more milk. */
  hungry: boolean;
  /** Glasses of milk in the fridge (the bitAward balance). */
  milk: number;
  /** How many more days that feeds him. */
  daysOfMilk: number;
  /** Cream in the wallet. */
  cream: number;
  /** The next milk and the next cream to go stale, or null when there is none. */
  staleSoon: { milk: StaleSoon | null; cream: StaleSoon | null };
  /** He ate an ice cream today and is happy for it. */
  treat: boolean;
  /** The fireplace has been stoked and the house is warm today. */
  warm: boolean;
  /** The last Moscow day ("YYYY-MM-DD") the house stays warm, or null when it never was. */
  warmThrough: string | null;
  /** Milk given back for the old house's furniture when the new room replaced it; 0 if none. */
  furnitureRefund: number;
}

export interface HouseResponse {
  house: HouseState;
  wallet: WalletBalances;
}

const auth = (token: string) => ({ headers: { Authorization: `Bearer ${token}` } });

export const fetchHouse = async (token: string): Promise<HouseResponse> => {
  const res = await axios.get(`${API_BASE}/api/progress/house`, auth(token));
  return res.data;
};

/** Buy one thing and stand it at (x, z), turned `rot` quarters. The server prices it from its own catalog. */
export const buyHouseItem = async (
  token: string,
  item: { itemId: string; x: number; z: number; rot: number },
): Promise<HouseResponse> => {
  const res = await axios.post(`${API_BASE}/api/progress/house/items`, item, auth(token));
  return res.data;
};

/** Save moved and turned things. Only moves: the same things, by uid, must be in it. */
export const saveHouseLayout = async (token: string, layout: HouseEntry[]): Promise<HouseResponse> => {
  const res = await axios.put(`${API_BASE}/api/progress/house/layout`, { layout }, auth(token));
  return res.data;
};

/** Churn milk into one bottle of cream (CHURN_COST). 402 when there is not enough milk. */
export const churnMilk = async (token: string, to: 'cream' = 'cream'): Promise<HouseResponse> => {
  const res = await axios.post(`${API_BASE}/api/progress/house/churn`, { to }, auth(token));
  return res.data;
};

/** Feed the penguin a bottle of cream; it covers FEED_DAYS.cream days. */
export const feedPenguin = async (token: string, currency: 'cream' = 'cream'): Promise<HouseResponse> => {
  const res = await axios.post(`${API_BASE}/api/progress/house/feed`, { currency }, auth(token));
  return res.data;
};

/** Make an ice cream out of cream (ICE_CREAM.cost) and he eats it at once. 402 when there is not enough cream. */
export const eatIceCream = async (token: string): Promise<HouseResponse> => {
  const res = await axios.post(`${API_BASE}/api/progress/house/ice-cream`, {}, auth(token));
  return res.data;
};

/** Stoke the fireplace: burns FIRE.fuel milk and keeps the house warm FIRE.days more days. 409 without a fireplace. */
/** A glass he drinks in his room: one milk out of the fridge, a day fed ahead. 402 when the fridge is empty. */
export const drinkMilk = async (token: string): Promise<HouseResponse> => {
  const res = await axios.post(`${API_BASE}/api/progress/house/drink`, {}, auth(token));
  return res.data;
};

export const stokeFire = async (token: string): Promise<HouseResponse> => {
  const res = await axios.post(`${API_BASE}/api/progress/house/fire`, {}, auth(token));
  return res.data;
};
