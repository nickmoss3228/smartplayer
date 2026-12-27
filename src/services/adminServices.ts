// services/adminServices.ts
// Centralizes the admin panel's fetch calls. Uses the separate admin_token
// (sessionStorage, code-word JWT) rather than the regular user JWT services.

import type { AdminEconomyResponse, EconomyPart, EconomyPartsResponse } from "@api/economy";
import type { Economy } from "../modules/experience/math";

// Re-exported (rather than re-derived) so the admin panel and the player app
// can never disagree about which backend they're talking to.
export { API_BASE as API_URL } from "./apiClient";
import { API_BASE as API_URL } from "./apiClient";

export const authHeaders = (token: string) => ({
  Authorization: `Bearer ${token}`,
});

/**
 * Fired when the 12h admin token is rejected. AdminPanel listens and drops
 * back to the code-word form.
 *
 * Deliberately separate from apiClient's `auth:unauthorized`, and the admin
 * modules deliberately stay on fetch rather than moving to the shared axios
 * client: this is a different token (admin_token), different storage
 * (sessionStorage, so it dies with the tab), different lifetime, and a
 * different recovery path. Routing them through `api` would mean tagging every
 * admin call with skipAuthRedirect, and one slip would sign a *user* out
 * because an *admin* token expired.
 */
export const ADMIN_UNAUTHORIZED_EVENT = "admin:unauthorized";

export async function parseOrThrow(res: Response) {
  const data = await res.json().catch(() => ({}));
  // Every admin call in both admin service modules funnels through here, which
  // makes this the one place that needs to notice an expired admin token.
  // Without it the panel stays rendered and shows "Invalid or expired admin
  // token." on every action, and the only way out is spotting the Log out button.
  if (res.status === 401) {
    sessionStorage.removeItem("admin_token");
    window.dispatchEvent(new Event(ADMIN_UNAUTHORIZED_EVENT));
  }
  if (!res.ok) throw new Error(data.error ?? data.message ?? "Request failed");
  return data;
}

export interface AdminFeedbackItem {
  _id: string;
  name: string;
  message: string;
  createdAt: string;
  /** The sender's account id when they were signed in; null for guests. */
  userId?: string | null;
  /** The app path the form was opened on. */
  page?: string | null;
}

export const fetchFeedback = async (
  token: string
): Promise<AdminFeedbackItem[]> => {
  const res = await fetch(`${API_URL}/api/feedback`, {
    headers: authHeaders(token),
  });
  const data = await parseOrThrow(res);
  return data.feedback ?? [];
};

export const deleteFeedback = async (
  token: string,
  id: string
): Promise<void> => {
  const res = await fetch(`${API_URL}/api/feedback/${id}`, {
    method: "DELETE",
    headers: authHeaders(token),
  });
  await parseOrThrow(res);
};

/**
 * Account-sharing heuristic from the backend's sharingScore().
 *
 * A ranking aid for a human, never a verdict — nothing acts on it
 * automatically. Read the weighting note in backend config/sessions.js before
 * treating a high score as evidence: this app's audience is school computer
 * labs, where many students legitimately share one network.
 */
export interface AdminPlayerSharing {
  /** 0-100. Driven mostly by concurrent sessions on different networks. */
  score: number;
  /** Networks seen recently (coarse prefixes only, never full IPs). */
  distinctNetworks: number;
  /** Sessions with a heartbeat inside the concurrency window. */
  activeNow: number;
  /** How many of those active sessions are on different networks. */
  concurrentNetworks: number;
  /** Times a login was refused for hitting the device cap. */
  blockedLogins: number;
}

/** Per-player learning figures on the players list. Null when the backend has none for them. */
export interface AdminPlayerStats {
  partsCompleted: number;
  storiesStarted: number;
  quizzesPassed: number;
  wordsLearned: number;
  listeningSeconds: number;
  lastPartAt: string | null;
}

export interface AdminPlayer {
  id: string;
  username: string;
  email: string;
  nickname: string;
  avatar: string;
  banned: boolean;
  wallet: { bitAward: number; cream: number };
  createdAt: string;
  lastActiveAt: string;
  sharing: AdminPlayerSharing;
  /** Absent on an older backend, null for a player with no progress record. */
  stats?: AdminPlayerStats | null;
  /** The /welcome flow: onboardedAt null means it is still owed. */
  onboarding?: {
    englishLevel: string | null;
    listeningExperience: string | null;
    onboardedAt: string | null;
  };
}

interface AdminPlayersResponse {
  players: AdminPlayer[];
  page: number;
  hasMore: boolean;
}

export const fetchAdminPlayers = async (
  token: string,
  { q = "", page = 1 }: { q?: string; page?: number } = {}
): Promise<AdminPlayersResponse> => {
  const params = new URLSearchParams({ page: String(page) });
  if (q) params.set("q", q);
  const res = await fetch(`${API_URL}/api/admin/players?${params}`, {
    headers: authHeaders(token),
  });
  return parseOrThrow(res);
};

export const setPlayerBanned = async (
  token: string,
  userId: string,
  banned: boolean
): Promise<AdminPlayer> => {
  const res = await fetch(`${API_URL}/api/admin/players/${userId}/ban`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", ...authHeaders(token) },
    body: JSON.stringify({ banned }),
  });
  const data = await parseOrThrow(res);
  return data.user;
};

/**
 * Revoke every session on an account, without banning it.
 *
 * The measured response to a password that has clearly been passed around:
 * everyone is signed out and only whoever knows the password can get back in,
 * while the account itself keeps working. Also worth firing alongside a ban,
 * so existing sessions end immediately rather than on their next request.
 */
export const logoutAllPlayerSessions = async (
  token: string,
  userId: string
): Promise<void> => {
  const res = await fetch(`${API_URL}/api/admin/players/${userId}/logout-all`, {
    method: "POST",
    headers: authHeaders(token),
  });
  await parseOrThrow(res);
};

export const grantCurrency = async (
  token: string,
  payload: {
    userId: string;
    bitAward?: number;
    cream?: number;
  }
): Promise<{ bitAward: number; cream: number }> => {
  const res = await fetch(`${API_URL}/api/admin/grant-currency`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...authHeaders(token) },
    body: JSON.stringify(payload),
  });
  const data = await parseOrThrow(res);
  return data.wallet;
};

/**
 * Send one player back through /welcome — both questions and the method
 * slides — on their next page load, with their answers cleared. Progress,
 * wallet and everything else are untouched.
 */
export const resetPlayerOnboarding = async (
  token: string,
  userId: string
): Promise<void> => {
  const res = await fetch(`${API_URL}/api/admin/players/${userId}/reset-onboarding`, {
    method: "POST",
    headers: authHeaders(token),
  });
  await parseOrThrow(res);
};

export interface AdminPlayerProgress {
  username: string;
  email: string;
  nickname: string;
  wallet: { bitAward: number; cream: number };
  streak: { current: number; longest: number; lastSubmittedDate: string | null };
  achievements: Record<string, string | null>;
  totalListeningSeconds: number;
  learnedWordsCount: number;
  apartmentTier: string;
  levelProgress: {
    difficulty: string;
    completedLevels: number[];
    currentLevel: number;
  }[];
  storyProgress: {
    difficulty: string;
    storyId: string;
    completedParts: number[];
    currentPart: number;
  }[];
}

export const fetchPlayerProgress = async (
  token: string,
  userId: string
): Promise<AdminPlayerProgress> => {
  const res = await fetch(`${API_URL}/api/admin/players/${userId}/progress`, {
    headers: authHeaders(token),
  });
  return parseOrThrow(res);
};

export interface AdminAuditEntry {
  _id: string;
  createdAt: string;
  actor: { name: string; sessionId: string | null; tokenIssuedAt: string | null };
  ip: string | null;
  userAgent: string | null;
  action: string;
  method: string;
  path: string;
  targetType: string | null;
  targetId: string | null;
  statusCode: number;
  outcome: "success" | "client_error" | "server_error";
  durationMs: number | null;
  summary: unknown;
}

interface AdminAuditResponse {
  entries: AdminAuditEntry[];
  page: number;
  hasMore: boolean;
  /** Distinct action labels present in the log — powers the filter dropdown. */
  actions: string[];
}

export const fetchAuditLog = async (
  token: string,
  { page = 1, action = "", actor = "" }: { page?: number; action?: string; actor?: string } = {}
): Promise<AdminAuditResponse> => {
  const params = new URLSearchParams({ page: String(page) });
  if (action) params.set("action", action);
  if (actor) params.set("actor", actor);
  const res = await fetch(`${API_URL}/api/admin/audit?${params}`, {
    headers: authHeaders(token),
  });
  return parseOrThrow(res);
};

export interface LearnerStats {
  users: {
    total: number;
    onboarded: number;
    banned: number;
    newLast7: number;
    newLast30: number;
    activeLast1: number;
    activeLast7: number;
    activeLast30: number;
  };
  learning: {
    learnersWithAPart: number;
    partsCompleted: number;
    quizzesPassed: number;
    wordsLearned: number;
    listeningSeconds: number;
    byDifficulty: Record<"easy" | "medium" | "hard", { learners: number; parts: number }>;
  };
  wallet: { bitAward: number; cream: number };
  onboarding: {
    /** Key 'none' counts learners who did not answer. */
    englishLevel: Record<string, number>;
    listeningExperience: Record<string, number>;
  };
  /** Last 30 days, oldest first, zero-filled. */
  signupsByDay: { day: string; count: number }[];
}

export const fetchLearnerStats = async (token: string): Promise<LearnerStats> => {
  const res = await fetch(`${API_URL}/api/admin/stats`, {
    headers: authHeaders(token),
  });
  return parseOrThrow(res);
};

export const fetchAdminEconomy = async (token: string): Promise<AdminEconomyResponse> => {
  const res = await fetch(`${API_URL}/api/admin/economy`, { headers: authHeaders(token) });
  return parseOrThrow(res);
};

export const saveAdminEconomy = async (token: string, economy: Economy): Promise<AdminEconomyResponse> => {
  const res = await fetch(`${API_URL}/api/admin/economy`, {
    method: "PUT",
    headers: { ...authHeaders(token), "Content-Type": "application/json" },
    body: JSON.stringify({ economy }),
  });
  return parseOrThrow(res);
};

export const fetchEconomyParts = async (token: string): Promise<EconomyPart[]> => {
  const res = await fetch(`${API_URL}/api/admin/economy/parts`, { headers: authHeaders(token) });
  const data: EconomyPartsResponse = await parseOrThrow(res);
  return data.parts;
};
