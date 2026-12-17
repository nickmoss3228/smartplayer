import axios from "axios";
import { API_BASE } from "./apiClient";

/** One phrase of a part with a vocabulary word blanked out. Mirrors the backend's gap-fill items. */
export interface GapFillItem {
  n: number;
  /** Seconds in the part's own audio. */
  start: number;
  /** null: to the end of the track. */
  end: number | null;
  before: string;
  /** The missing text, as written in the phrase. */
  answer: string;
  after: string;
  /** Russian translation of the phrase. */
  meaning: string;
  /** Four lowercase strings; the right one equals `answer.toLowerCase()`. */
  options: string[];
}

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
