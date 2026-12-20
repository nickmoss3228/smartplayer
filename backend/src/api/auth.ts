// backend/src/api/auth.ts
//
// Signing in, as it travels over the wire: signup, login, phone verification,
// token validation and logout. Rules for this folder are in wallet.ts: only zod
// and sibling imports, JSON shapes (dates are ISO strings), and only ever ADD
// optional fields to a response.
//
// Unlike the other areas, auth.controller.ts does not check its bodies with
// `satisfies`: its user objects carry a Date and the onboarding answers as
// plain strings, so the check would need casts in the sign-in code, and that
// file is better left untouched for a type-only gain. The contract test
// (test/api/contract-auth.test.js) is what holds these shapes to the server.

import { z } from "zod";
import { EnglishLevel, ListeningExperience } from "./user.js";

/** The signed-in account, as every "you are signed in" body carries it. */
export const AuthUser = z.object({
  id: z.string(),
  username: z.string(),
  /** Absent for an account made with a phone number and no email. */
  email: z.string().optional(),
  /** Sent by signup and phone verification; login leaves it out. */
  phoneNumber: z.string().optional(),
  /** ISO. Validate-token leaves it out. */
  createdAt: z.string().optional(),
  /** When the /welcome flow was finished; null while it is not. */
  onboardedAt: z.string().nullable(),
  englishLevel: EnglishLevel.nullable(),
  listeningExperience: ListeningExperience.nullable(),
});
export type AuthUser = z.infer<typeof AuthUser>;

/** A session token and its account: signup (201), phone verification. */
export const SignedIn = z.object({
  token: z.string(),
  user: AuthUser,
});
export type SignedIn = z.infer<typeof SignedIn>;

/** POST /api/login, 200. */
export const LoginResponse = SignedIn.extend({
  message: z.string(),
});
export type LoginResponse = z.infer<typeof LoginResponse>;

/**
 * The account needs its phone verified first: signup (201) when SMS
 * verification is on, login (403). `phoneNumber` is masked for display.
 */
export const PhoneVerificationRequired = z.object({
  code: z.literal("PHONE_VERIFICATION_REQUIRED"),
  message: z.string(),
  ticket: z.string(),
  phoneNumber: z.string(),
});
export type PhoneVerificationRequired = z.infer<typeof PhoneVerificationRequired>;

/** POST /api/signup, 201: signed in, or asked to verify the phone. */
export const SignupResponse = z.union([SignedIn, PhoneVerificationRequired]);
export type SignupResponse = z.infer<typeof SignupResponse>;

/** One signed-in device, as the "sign a device out" picker shows it. */
export const SessionDevice = z.object({
  deviceId: z.string(),
  label: z.string(),
  lastSeenAt: z.string(),
  createdAt: z.string(),
});
export type SessionDevice = z.infer<typeof SessionDevice>;

/**
 * 409 from signup, login and verification: every device slot is taken. The
 * ticket authorises exactly one eviction (POST /api/sessions/evict).
 */
export const DeviceLimitReached = z.object({
  code: z.literal("DEVICE_LIMIT_REACHED"),
  message: z.string(),
  ticket: z.string(),
  devices: z.array(SessionDevice),
});
export type DeviceLimitReached = z.infer<typeof DeviceLimitReached>;

/** Any refusal: a message, and for the ones a client acts on, a code. */
export const AuthRefusal = z.object({
  message: z.string(),
  code: z.string().optional(),
});
export type AuthRefusal = z.infer<typeof AuthRefusal>;

/** GET /api/validate-token, 200. */
export const ValidateTokenResponse = z.object({
  success: z.literal(true),
  message: z.string(),
  user: AuthUser,
});
export type ValidateTokenResponse = z.infer<typeof ValidateTokenResponse>;

/** POST /api/logout. */
export const LogoutResponse = z.object({
  success: z.boolean(),
  message: z.string(),
});
export type LogoutResponse = z.infer<typeof LogoutResponse>;

// ── request bodies (types for clients; the controller checks them itself) ──

/** POST /api/signup. Both consents must be exactly `true`. */
export const SignupBody = z.object({
  username: z.string(),
  email: z.string().optional(),
  phoneNumber: z.string().optional(),
  password: z.string(),
  acceptedTerms: z.literal(true),
  acceptedDataConsent: z.literal(true),
  legalVersion: z.string().optional(),
});
export type SignupBody = z.infer<typeof SignupBody>;

/** POST /api/login. */
export const LoginBody = z.object({
  usernameOrEmail: z.string(),
  password: z.string(),
});
export type LoginBody = z.infer<typeof LoginBody>;

/** POST /api/verify-phone. */
export const VerifyPhoneBody = z.object({
  ticket: z.string(),
  code: z.union([z.string(), z.number()]),
});
export type VerifyPhoneBody = z.infer<typeof VerifyPhoneBody>;
