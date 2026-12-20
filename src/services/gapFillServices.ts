import axios from "axios";
import type { GapFillItem } from "@api/vocab";
import { API_BASE } from "./apiClient";

// The item shape is the API contract's (backend/src/api/vocab.ts).
export type { GapFillItem } from "@api/vocab";

/**
 * The part's gap-fill items. A part that is not passed (403), a missing account
 * (401) or any failure gives an empty list: the tile is simply not offered.
 */
export const fetchGapFill = async (
  token: string,
  difficulty: string,
  storyId: string,
  partNumber: number,
): Promise<GapFillItem[]> => {
  try {
    const res = await axios.get(
      `${API_BASE}/api/progress/gap-fill/${encodeURIComponent(difficulty)}/${encodeURIComponent(storyId)}/${partNumber}`,
      { headers: { Authorization: `Bearer ${token}` } },
    );
    return Array.isArray(res.data?.items) ? res.data.items : [];
  } catch {
    return [];
  }
};
