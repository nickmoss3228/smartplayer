// backend/src/api/user.ts
//
// The learner's account as it travels over the wire: profile, the /welcome
// onboarding flow, heartbeat, player search, entitlements and account deletion.
// Rules for this folder are in wallet.ts: only zod and sibling imports, JSON
// shapes (dates are ISO strings), and only ever ADD optional fields to a response.

import { z } from "zod";

// ── profile ─────────────────────────────────────────────────────────────────

/** GET and PATCH /api/user/profile. */
export const ProfileResponse = z.object({
  username: z.string(),
  /** Absent when the account has no email (PATCH only; GET sends null as-is). */
  email: z.string().nullable().optional(),
  /** The nickname, or the username when none was set. */
  nickname: z.string(),
  /** ISO time of the last password change or reset; null if none recorded. */
  passwordChangedAt: z.string().nullable(),
});
export type ProfileResponse = z.infer<typeof ProfileResponse>;

/** PATCH /api/user/profile. Trimmed, 1 to 30 characters. */
export const UpdateProfileBody = z.object({
  nickname: z.string().optional(),
});
export type UpdateProfileBody = z.infer<typeof UpdateProfileBody>;

// ── onboarding ──────────────────────────────────────────────────────────────

export const EnglishLevel = z.enum(["beginner", "elementary", "intermediate", "upper_intermediate", "advanced"]);
export type EnglishLevel = z.infer<typeof EnglishLevel>;

export const ListeningExperience = z.enum(["none", "subtitles", "no_subtitles", "courses", "immersion"]);
export type ListeningExperience = z.infer<typeof ListeningExperience>;

/** Where the account is in the /welcome flow. */
export const OnboardingState = z.object({
  englishLevel: EnglishLevel.nullable(),
  listeningExperience: ListeningExperience.nullable(),
  /** ISO time the flow was finished; null while it is not. */
  onboardedAt: z.string().nullable(),
});
export type OnboardingState = z.infer<typeof OnboardingState>;

/** The answer to PATCH /api/user/onboarding, POST .../complete and POST .../restart. */
export const OnboardingResponse = z.object({
  onboarding: OnboardingState,
});
export type OnboardingResponse = z.infer<typeof OnboardingResponse>;

/** PATCH /api/user/onboarding: one or both answers. */
export const SaveOnboardingBody = z.object({
  englishLevel: EnglishLevel.optional(),
  listeningExperience: ListeningExperience.optional(),
});
export type SaveOnboardingBody = z.infer<typeof SaveOnboardingBody>;

/** POST /api/user/onboarding/complete: both answers, or `skipped: true` with any. */
export const CompleteOnboardingBody = z.object({
  englishLevel: EnglishLevel.optional(),
  listeningExperience: ListeningExperience.optional(),
  skipped: z.boolean().optional(),
});
export type CompleteOnboardingBody = z.infer<typeof CompleteOnboardingBody>;

// ── heartbeat ───────────────────────────────────────────────────────────────

/** PATCH /api/user/heartbeat */
export const HeartbeatResponse = z.object({
  ok: z.literal(true),
});
export type HeartbeatResponse = z.infer<typeof HeartbeatResponse>;

// ── player search ───────────────────────────────────────────────────────────

/** What a player wears: wardrobe item ids per slot (null = nothing). */
export const PlayerPenguinLook = z.object({
  color: z.string(),
  hat: z.string().nullable(),
  shoes: z.string().nullable(),
  outfit: z.string().nullable(),
});
export type PlayerPenguinLook = z.infer<typeof PlayerPenguinLook>;

/** The old voxel avatar, still sent along; nothing reads it any more. */
export const PlayerLegacyCharacter = z.object({
  skinTone: z.string(),
  ownedItemIds: z.array(z.string()),
  equipped: z.object({
    hairstyle: z.string().nullable(),
    outfit: z.string().nullable(),
    hat: z.string().nullable(),
  }),
  look: z.record(z.string(), z.string()).nullable(),
});
export type PlayerLegacyCharacter = z.infer<typeof PlayerLegacyCharacter>;

export const PlayerListItem = z.object({
  id: z.string(),
  username: z.string(),
  nickname: z.string(),
  character: PlayerLegacyCharacter,
  penguin: PlayerPenguinLook,
  /** Active within the last two minutes. */
  online: z.boolean(),
});
export type PlayerListItem = z.infer<typeof PlayerListItem>;

/** GET /api/user/search?q=... (empty for a query shorter than 2 characters). */
export const SearchPlayersResponse = z.object({
  players: z.array(PlayerListItem),
});
export type SearchPlayersResponse = z.infer<typeof SearchPlayersResponse>;

// ── entitlements ────────────────────────────────────────────────────────────

export const EntitlementRow = z.object({
  sku: z.string(),
  /** ISO time. */
  grantedAt: z.string(),
  /** ISO time; null = never expires. Only an admin grant with `days` sets one. */
  expiresAt: z.string().nullable(),
  source: z.enum(["purchase", "admin", "promo"]),
});
export type EntitlementRow = z.infer<typeof EntitlementRow>;

/** GET /api/user/entitlements */
export const EntitlementsResponse = z.object({
  entitlements: z.array(EntitlementRow),
  /** Resolved "difficulty/slug" keys of every paid story the account owns. */
  ownedStories: z.array(z.string()),
  currency: z.string(),
  /** Which SKUs the server will price right now. */
  purchasableSkus: z.array(z.string()),
});
export type EntitlementsResponse = z.infer<typeof EntitlementsResponse>;

// ── account deletion ────────────────────────────────────────────────────────

/** DELETE /api/user/account: the current password is asked for again. */
export const DeleteAccountBody = z.object({
  password: z.string(),
});
export type DeleteAccountBody = z.infer<typeof DeleteAccountBody>;

export const DeleteAccountResponse = z.object({
  deleted: z.literal(true),
});
export type DeleteAccountResponse = z.infer<typeof DeleteAccountResponse>;
