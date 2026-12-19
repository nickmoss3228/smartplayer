// services/profileService.ts
import axios from "axios";
import { UserProfile } from "../types/Dashboard";
import type { PenguinLook } from "../config/wardrobeCatalog";


const authHeaders = (token: string) => ({
  Authorization: `Bearer ${token}`,
});
import { API_BASE, api } from "./apiClient";

export const fetchProfile = async (token: string): Promise<UserProfile> => {
  const res = await axios.get(`${API_BASE}/api/user/profile`, {
    headers: authHeaders(token),
  });
  return res.data;
};

export const updateProfile = async (
  token: string,
  updates: { nickname?: string }
): Promise<UserProfile> => {
  const res = await axios.patch(`${API_BASE}/api/user/profile`, updates, {
    headers: authHeaders(token),
  });
  return res.data;
};

/**
 * Change my own password. Every other device is signed out; this one stays.
 *
 * Through `api`, not bare axios: a genuinely dead session should still sign
 * the user out. A wrong current password is a 400 with code WRONG_PASSWORD,
 * never a 401, so it cannot trip that.
 */
export const changePassword = async (
  currentPassword: string,
  newPassword: string
): Promise<{ passwordChangedAt: string }> => {
  const res = await api.post<{ passwordChangedAt: string }>(
    "/api/change-password",
    { currentPassword, newPassword }
  );
  return res.data;
};

export const sendHeartbeat = async (token: string): Promise<void> => {
  await axios.patch(`${API_BASE}/api/user/heartbeat`, null, {
    headers: authHeaders(token),
  });
};

export interface PlayerListItem {
  id: string;
  username: string;
  nickname: string;
  penguin: PenguinLook;
  online: boolean;
}

interface SearchPlayersResponse {
  players: PlayerListItem[];
}

// Looks up a specific player by username/nickname (partial match) or exact
// email — there's no endpoint to browse the full user roster.
export const searchPlayers = async (
  token: string,
  query: string
): Promise<SearchPlayersResponse> => {
  const res = await axios.get(`${API_BASE}/api/user/search`, {
    headers: authHeaders(token),
    params: { q: query },
  });
  return res.data;
};
/** Settings → «Удалить аккаунт». The password is asked for again on purpose (user.controller deleteAccount). */
export const deleteAccount = async (password: string): Promise<void> => {
  await api.delete("/api/user/account", { data: { password } });
};
