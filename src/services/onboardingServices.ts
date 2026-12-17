// services/onboardingServices.ts
//
// The /welcome flow's two endpoints. Through `api`, so the bearer token and the
// dead-session sign-out are handled the same way as everywhere else.
import { api } from "./apiClient";
import type { OverviewData } from "../types/Dashboard";
import type { EnglishLevel, ListeningExperience } from "../modules/onboarding/onboardingOptions";

export interface OnboardingState {
  englishLevel: EnglishLevel | null;
  listeningExperience: ListeningExperience | null;
  /** ISO time the flow was finished; null while it is not. */
  onboardedAt: string | null;
}

/** Save whichever answers were given; the flow stays unfinished. */
export const saveOnboardingAnswers = async (answers: {
  englishLevel?: EnglishLevel;
  listeningExperience?: ListeningExperience;
}): Promise<OnboardingState> => {
  const res = await api.patch<{ onboarding: OnboardingState }>("/api/user/onboarding", answers);
  return res.data.onboarding;
};

/** Both answers, and the end of the flow. Safe to repeat. */
export const completeOnboarding = async (answers: {
  englishLevel: EnglishLevel;
  listeningExperience: ListeningExperience;
}): Promise<OnboardingState> => {
  const res = await api.post<{ onboarding: OnboardingState }>(
    "/api/user/onboarding/complete",
    answers,
  );
  return res.data.onboarding;
};

/**
 * Leave the intro at any step: ends the flow with whichever answers were given
 * (maybe none). The server keeps an answer left out as it was.
 */
export const skipOnboarding = async (answers: {
  englishLevel?: EnglishLevel;
  listeningExperience?: ListeningExperience;
}): Promise<OnboardingState> => {
  const res = await api.post<{ onboarding: OnboardingState }>(
    "/api/user/onboarding/complete",
    { ...answers, skipped: true },
  );
  return res.data.onboarding;
};

/**
 * "Take the intro again": clears both answers and the finish on the server.
 * The caller then sends the student to /welcome; until it is finished again
 * the gate keeps every other page away.
 */
export const restartOnboarding = async (): Promise<OnboardingState> => {
  const res = await api.post<{ onboarding: OnboardingState }>("/api/user/onboarding/restart");
  return res.data.onboarding;
};

/**
 * Which parts of one story the account has passed, and how many it has — read
 * once at the end of the flow to pick the part to land on. Null when the
 * request fails or the story is not listed.
 */
export const fetchStoryCompletion = async (
  difficulty: string,
  storyId: string,
): Promise<{ completed: number[]; totalParts: number | null } | null> => {
  try {
    const res = await api.get<OverviewData>("/api/progress/overview");
    const list = res.data?.[difficulty as keyof OverviewData]?.stories;
    const story = Array.isArray(list) ? list.find((s) => s.storyId === storyId) : undefined;
    if (!story) return null;
    return {
      completed: Array.isArray(story.completedParts) ? story.completedParts : [],
      totalParts: Number.isInteger(story.totalParts) && story.totalParts > 0 ? story.totalParts : null,
    };
  } catch {
    return null;
  }
};
