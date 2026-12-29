import axios from "axios";
import { API_BASE } from "./apiClient";
import type { HouseEntry } from "../config/houseCatalog";
import type { HouseResponse } from "@api/house";

/**
 * The penguin's house (backend controllers/house.controller.ts). Every call
 * first lets the penguin drink what he is owed for the days since he last did
 * (one glass of milk a day out of the bitAward balance), so what comes back is
 * always today's state. The shapes are the API contract's (backend/src/api/house.ts).
 */
export type { HouseState, HouseResponse } from "@api/house";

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

/** Buy something for his home (backend api/houseShop.ts); it is put in its place at once. */
export const buyShopItem = async (token: string, itemId: string): Promise<HouseResponse> => {
  const res = await axios.post(`${API_BASE}/api/progress/house/shop`, { itemId }, auth(token));
  return res.data;
};

/** Put an owned thing in its slot, or clear the slot (null). */
export const placeShopItem = async (token: string, slot: string, itemId: string | null): Promise<HouseResponse> => {
  const res = await axios.put(`${API_BASE}/api/progress/house/placed`, { slot, itemId }, auth(token));
  return res.data;
};

/** Change the colours of the room (components/Room/roomLooks.ts). 403 while a level still holds them. */
export const saveHouseLook = async (token: string, look: string): Promise<HouseResponse> => {
  const res = await axios.put(`${API_BASE}/api/progress/house/look`, { look }, auth(token));
  return res.data;
};
