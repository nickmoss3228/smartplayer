// controllers/user.controller.ts
import type { Response } from "express";
import bcrypt from "bcrypt";
import { penguin, userDocs, users as usersRepo } from "../db/index.js";
import { publicLook } from "./penguin.controller.js";
import { recordActivity } from "../helpers/activityDay.js";
import { ownedStoryKeys } from "../config/entitlements.js";
import { CURRENCY } from "../config/priceCatalog.js";
import { getCatalog } from "../helpers/catalogStore.js";
import { isPurchasable } from "../config/basketPricing.js";
import { config } from "../config/env.js";
import {
  ENGLISH_LEVELS,
  LISTENING_EXPERIENCES,
  isEnglishLevel,
  isListeningExperience,
} from "../config/onboarding.js";
import type { AuthedRequest } from "../types/express.js";
import type { UserEntitlement } from "../db/schema.js";
import type { OnboardingState } from "../db/repos/users.repo.js";
import type {
  DeleteAccountResponse,
  EntitlementRow,
  EnglishLevel,
  EntitlementsResponse,
  ListeningExperience,
  HeartbeatResponse,
  OnboardingResponse,
  PlayerPenguinLook,
  ProfileResponse,
  SearchPlayersResponse,
} from "../api/user.js";

/** One of req.user.entitlements, as db/userDoc.ts builds it. */
type HeldEntitlement = Pick<UserEntitlement, "sku" | "grantedAt" | "expiresAt" | "source" | "paymentId">;

const ONLINE_THRESHOLD_MS = 2 * 60 * 1000;
const SEARCH_MIN_LENGTH = 2;
const SEARCH_RESULTS_LIMIT = 20;

export async function getProfile(req: AuthedRequest, res: Response) {
  try {
    const user = await userDocs.loadUser(req.user._id);
    if (!user) return res.status(404).json({ message: "User not found" });

    res.json({
      username: user.username,
      email: user.email,
      nickname: user.nickname ?? user.username,
      passwordChangedAt: (user.passwordChangedAt ?? null) as unknown as string | null,
    } satisfies ProfileResponse);
  } catch (error) {
    console.error("Get profile error:", error);
    res.status(500).json({ message: "Server error" });
  }
}

export async function updateProfile(req: AuthedRequest, res: Response) {
  try {
    const { nickname } = req.body;
    const updates: { nickname?: string } = {};

    if (nickname !== undefined) {
      if (typeof nickname !== "string")
        return res
          .status(400)
          .json({ message: "Nickname must be between 1 and 30 characters" });
      const trimmed = nickname.trim();
      if (trimmed.length < 1 || trimmed.length > 30)
        return res
          .status(400)
          .json({ message: "Nickname must be between 1 and 30 characters" });
      updates.nickname = trimmed;
    }

    const user = await usersRepo.update(req.user._id, updates);
    if (!user) return res.status(404).json({ message: "User not found" });

    res.json({
      username: user.username,
      email: user.email ?? undefined,
      nickname: user.nickname ?? user.username,
      passwordChangedAt: (user.passwordChangedAt ?? null) as unknown as string | null,
    } satisfies ProfileResponse);
  } catch (error) {
    console.error("Update profile error:", error);
    res.status(500).json({ message: "Server error" });
  }
}

// ── /user/onboarding ──────────────────────────────────────────────────────
// The /welcome flow a new account goes through before its first story: two
// questions about the student, then the method slides. See config/onboarding.js.

function invalidAnswer(res: Response, field: string, allowed: readonly string[]) {
  return res.status(400).json({
    code: "INVALID_ONBOARDING_ANSWER",
    message: `${field} must be one of: ${allowed.join(", ")}`,
  });
}

// The columns are CHECK-constrained to the contract's lists, hence the casts;
// onboardedAt is a Date that goes out as its ISO string.
const onboardingBody = (state: OnboardingState) => ({
  onboarding: {
    englishLevel: state.englishLevel as EnglishLevel | null,
    listeningExperience: state.listeningExperience as ListeningExperience | null,
    onboardedAt: state.onboardedAt as unknown as string | null,
  },
});

// PATCH /user/onboarding — saves one or both answers as the student moves
// through the questions, so a flow abandoned halfway resumes where it stopped,
// on any device. Does NOT finish the flow; that is POST …/complete.
export async function saveOnboarding(req: AuthedRequest, res: Response) {
  try {
    const { englishLevel, listeningExperience } = req.body ?? {};
    if (englishLevel === undefined && listeningExperience === undefined) {
      return res.status(400).json({
        code: "INVALID_ONBOARDING_ANSWER",
        message: "Send englishLevel and/or listeningExperience",
      });
    }
    if (englishLevel !== undefined && !isEnglishLevel(englishLevel)) {
      return invalidAnswer(res, "englishLevel", ENGLISH_LEVELS);
    }
    if (listeningExperience !== undefined && !isListeningExperience(listeningExperience)) {
      return invalidAnswer(res, "listeningExperience", LISTENING_EXPERIENCES);
    }

    const state = await usersRepo.saveOnboardingAnswers(req.user._id, {
      englishLevel,
      listeningExperience,
    });
    if (!state) return res.status(404).json({ message: "User not found" });
    res.json(onboardingBody(state) satisfies OnboardingResponse);
  } catch (error) {
    console.error("Save onboarding error:", error);
    res.status(500).json({ message: "Server error" });
  }
}

// POST /user/onboarding/complete — the last slide's button. Takes both answers
// again rather than trusting the PATCHes before it landed (they are
// best-effort), and is idempotent: onboardedAt is set once and kept.
// `skipped: true` (the boolean only) lets the student leave at any step: the
// answers become optional, any that are sent must still be valid, and any left
// out keep what an earlier PATCH stored.
export async function completeOnboarding(req: AuthedRequest, res: Response) {
  try {
    const { englishLevel, listeningExperience, skipped } = req.body ?? {};
    if (skipped !== true && (englishLevel === undefined || listeningExperience === undefined)) {
      return res.status(400).json({
        code: "ONBOARDING_INCOMPLETE",
        message: "Both englishLevel and listeningExperience are required",
      });
    }
    if (englishLevel !== undefined && !isEnglishLevel(englishLevel)) {
      return invalidAnswer(res, "englishLevel", ENGLISH_LEVELS);
    }
    if (listeningExperience !== undefined && !isListeningExperience(listeningExperience)) {
      return invalidAnswer(res, "listeningExperience", LISTENING_EXPERIENCES);
    }

    const state = await usersRepo.completeOnboarding(req.user._id, {
      englishLevel,
      listeningExperience,
    });
    if (!state) return res.status(404).json({ message: "User not found" });
    res.json(onboardingBody(state) satisfies OnboardingResponse);
  } catch (error) {
    console.error("Complete onboarding error:", error);
    res.status(500).json({ message: "Server error" });
  }
}

// POST /user/onboarding/restart — "take the intro again" from the Dashboard.
// Clears the answers and the finish; the client then goes to /welcome, and
// until the flow is done again the gate keeps sending it there.
export async function restartOnboarding(req: AuthedRequest, res: Response) {
  try {
    const state = await usersRepo.restartOnboarding(req.user._id);
    if (!state) return res.status(404).json({ message: "User not found" });
    res.json(onboardingBody(state) satisfies OnboardingResponse);
  } catch (error) {
    console.error("Restart onboarding error:", error);
    res.status(500).json({ message: "Server error" });
  }
}

// PATCH /user/heartbeat — called periodically by the frontend while a
// session is open, so other players see this user as "online" (see
// searchPlayers below). A bumped timestamp is the simplest presence signal.
// It also marks today as an active day in user_activity_day (the pilot's
// "how many days did they use it" measure).
export async function heartbeat(req: AuthedRequest, res: Response) {
  try {
    await usersRepo.touchLastActive(req.user._id);
    await recordActivity(req.user._id, { heartbeats: 1 });
    res.json({ ok: true } satisfies HeartbeatResponse);
  } catch (error) {
    console.error("Heartbeat error:", error);
    res.status(500).json({ message: "Server error" });
  }
}

// GET /user/search?q=... — find a specific player by a partial username or
// nickname, rather than exposing a full browsable roster (no directory of
// every signed-up user — you have to already know who you're looking for).
// Email is deliberately not searchable (see searchUserDocs). The matching rule
// itself lives in searchUserDocs.
export async function searchPlayers(req: AuthedRequest, res: Response) {
  try {
    // `?q=a&q=b` arrives as an array, and `?q[x]=1` as an object.
    const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
    if (q.length < SEARCH_MIN_LENGTH) return res.json({ players: [] } satisfies SearchPlayersResponse);

    const users = await userDocs.searchUserDocs(q, {
      excludeId: req.user._id,
      limit: SEARCH_RESULTS_LIMIT,
    });

    const now = Date.now();
    // the penguin is every player's picture (config/wardrobeCatalog.js)
    const wardrobes = await penguin.findMany(users.map((u) => u._id));
    res.json({
      players: users.map((user) => ({
        id: user._id,
        username: user.username,
        nickname: user.nickname ?? user.username,
        character: user.character,
        penguin: publicLook(wardrobes.get(user._id)) as PlayerPenguinLook,
        online: now - new Date(user.lastActiveAt).getTime() < ONLINE_THRESHOLD_MS,
      })),
    } satisfies SearchPlayersResponse);
  } catch (error) {
    console.error("Search players error:", error);
    res.status(500).json({ message: "Server error" });
  }
}


// ── GET /user/entitlements ─────────────────────────────────────────────────
// What this account owns, already resolved. The client does NOT re-implement
// config/entitlements.js — it is told the answer and does a Set lookup. One
// copy of the rule, on the side that enforces it.
export async function getEntitlements(req: AuthedRequest, res: Response) {
  try {
    const rows: HeldEntitlement[] = req.user.entitlements ?? [];
    const now = Date.now();
    const catalog = await getCatalog();

    res.json({
      // The raw rows, for anything that wants to show when a purchase was made.
      entitlements: rows.map((row) => ({
        sku: row.sku,
        grantedAt: row.grantedAt as unknown as string,
        expiresAt: (row.expiresAt ?? null) as unknown as string | null,
        source: row.source as EntitlementRow["source"],
      })),
      // The resolved answer — every paid story this account owns, with sets and
      // levels already expanded. This is what the UI actually gates on.
      ownedStories: ownedStoryKeys(rows, now, catalog),
      currency: CURRENCY,
      // Which SKUs the server will actually price right now. MUST go through
      // isPurchasable(): reading `p.purchasable` alone ignores the
      // PURCHASABLE_SKUS environment override, so staging reported one
      // sellable SKU while /api/payments/config reported thirteen — and the
      // paywall modal showed "coming soon" on packs it would happily sell.
      purchasableSkus: catalog.products
        .filter((p) => isPurchasable(p.sku, config.payments.purchasableSkus, catalog))
        .map((p) => p.sku),
    } satisfies EntitlementsResponse);
  } catch (error) {
    console.error("Get entitlements error:", error);
    res.status(500).json({ message: "Server error" });
  }
}

// DELETE /user/account — Settings → «Удалить аккаунт». Takes the current
// password, like a password change does, because a signed-in session is
// exactly what a borrowed phone hands over. Every table that belongs to the
// learner goes with the users row (ON DELETE CASCADE). The payment ledger is
// RESTRICT on purpose (schema.ts): an account that has paid is not deleted
// from here, the learner is told to write to support instead.
export async function deleteAccount(req: AuthedRequest, res: Response) {
  try {
    const { password } = (req.body ?? {}) as { password?: unknown };
    if (typeof password !== "string" || !password) {
      return res.status(400).json({ message: "Password is required", code: "PASSWORD_REQUIRED" });
    }
    const user = await usersRepo.findByIdWithPassword(req.user._id);
    if (!user) return res.status(404).json({ message: "User not found" });
    // 400, not 401: a 401 would make the frontend sign the user out for a typo.
    if (!(await bcrypt.compare(password, user.password))) {
      return res.status(400).json({ message: "Password is incorrect", code: "WRONG_PASSWORD" });
    }
    try {
      await userDocs.deleteUser(user.id);
    } catch (error) {
      if ((error as { code?: string })?.code === "23503" || (error as { cause?: { code?: string } })?.cause?.code === "23503") {
        return res.status(409).json({ message: "Account has payments", code: "HAS_PAYMENTS" });
      }
      throw error;
    }
    res.json({ deleted: true } satisfies DeleteAccountResponse);
  } catch (error) {
    console.error("Delete account error:", error);
    res.status(500).json({ message: "Server error" });
  }
}
