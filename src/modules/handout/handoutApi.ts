// modules/handout/handoutApi.ts
//
// The part's handout: what its PDF prints. Mirrors getPartHandout in the
// backend's controllers/story.controller.js. It is the one response that
// carries the transcript as text, so the server sends it only for a part the
// caller may open outright (a timed preview is refused with 403).
import { api } from "../../services/apiClient";
import type { PartHandout } from "@api/story";

// The shape is the API contract's (backend/src/api/story.ts).
export type { HandoutRun, HandoutWord, PartHandout } from "@api/story";

export class HandoutLockedError extends Error {}

export async function fetchPartHandout(
  difficulty: string,
  storyId: string,
  partNumber: number,
): Promise<PartHandout> {
  try {
    const res = await api.get(`/api/stories/${difficulty}/${storyId}/parts/${partNumber}/handout`);
    return res.data;
  } catch (error) {
    const status = (error as { response?: { status?: number } })?.response?.status;
    if (status === 401 || status === 403) throw new HandoutLockedError("This part is locked.");
    throw error;
  }
}
