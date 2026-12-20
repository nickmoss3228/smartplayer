// types/Dashboard.ts
import type { IconType } from "react-icons";

import type {
  Difficulty,
  DifficultyOverview,
  DifficultyProgressResponse,
  LevelResult,
  OverviewResponse,
  StoryOverview,
} from "@api/progress";

// The response shapes are the API contract's (backend/src/api/progress.ts).
export type { Difficulty, DifficultyOverview, LevelResult, StoryOverview };

export type OverviewData = OverviewResponse;

/** GET /api/progress/:difficulty for each difficulty, by difficulty. */
export interface DetailedProgressMap {
  [difficulty: string]: DifficultyProgressResponse;
}

export interface RankInfo {
  title: string;
  icon: IconType;
  /** Overall progress % at which this rank is reached */
  minProgress: number;
}

export type LevelStatus = "completed" | "current" | "available" | "locked";

export interface ApiHeaders {
  Authorization: string;
  [key: string]: string; // ← add this line
}

export interface UserProfile {
  username: string;
  email: string;
  nickname: string;
  /** ISO time of the last change or reset; null if none since it was recorded */
  passwordChangedAt?: string | null;
}