import type {
  AdminEconomyResponse,
  ComicQuizBody,
  EconomyPartsResponse,
  EconomyResponse,
  ExperienceResponse,
  ListeningBody,
  ListeningResult,
  PartListening,
  PartListeningResponse,
  RecordingHeardBody,
  Reward,
  RewardResponse,
  SosHeardBody,
  SosHeardResult,
} from "@api/economy";
import type { Economy } from "../modules/experience/math";
import { api } from "./apiClient";

// The learner's token is attached by services/apiClient.ts. The admin calls
// carry their own (services/adminServices.ts) and are skipAuth for that reason.

export const fetchEconomy = async (): Promise<Economy> =>
  (await api.get<EconomyResponse>("/api/economy", { skipAuth: true })).data.economy;

export const fetchExperience = async (): Promise<ExperienceResponse> =>
  (await api.get<ExperienceResponse>("/api/progress/experience")).data;

export const markLevelsNoteSeen = async (): Promise<void> => {
  await api.post("/api/progress/experience/note-seen");
};

export const fetchPartListening = async (
  difficulty: string,
  storyId: string,
  partNumber: number,
): Promise<PartListening> =>
  (
    await api.get<PartListeningResponse>(
      `/api/progress/listening/${difficulty}/${encodeURIComponent(storyId)}/${partNumber}`,
    )
  ).data.listening;

export const recordListening = async (body: ListeningBody): Promise<ListeningResult> =>
  (await api.post<ListeningResult>("/api/progress/listening", body)).data;

export const recordWordsHeard = async (count: number): Promise<Reward> =>
  (await api.post<RewardResponse>("/api/progress/listening/words", { count })).data.reward;

export const recordRecordingHeard = async (body: RecordingHeardBody): Promise<Reward> =>
  (await api.post<RewardResponse>("/api/progress/listening/replay", body)).data.reward;

export const recordSosHeard = async (body: SosHeardBody): Promise<SosHeardResult> =>
  (await api.post<SosHeardResult>("/api/progress/listening/sos", body)).data;

export const completeComicQuiz = async (body: ComicQuizBody): Promise<Reward> =>
  (await api.post<RewardResponse>("/api/progress/comic-quiz", body)).data.reward;

export type { AdminEconomyResponse, EconomyPartsResponse };
