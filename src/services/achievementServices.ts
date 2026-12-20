// services/achievementService.ts
import axios from "axios";
import { API_BASE } from "./apiClient";

import type { AchievementsResponse } from "@api/progress";

export type { AchievementsResponse };

export const fetchAchievements = async (
  token: string
): Promise<AchievementsResponse> => {
  const res = await axios.get(`${API_BASE}/api/progress/achievements`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  return res.data;
};

export const syncListeningTime = async (
  token: string,
  totalSeconds: number
): Promise<void> => {
  await axios.patch(
    `${API_BASE}/api/progress/listening-time`,
    { totalSeconds },
    { headers: { Authorization: `Bearer ${token}` } }
  );
};