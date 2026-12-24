// Throwaway tester accounts, for the staging site only.
//
// Staging sits behind a password page (see Caddyfile and docs/staging-access.md).
// Whoever is past it may press "Войти как тестер" on the login page and gets a
// brand-new account with no phone, no email and no signup form. The account is
// deleted GUEST_TTL_HOURS after it was made (jobs/expireGuests.js), so nothing a
// tester does there piles up.
//
// Off unless GUEST_LOGIN=true, and refused outright when NODE_ENV=production:
// on the live site this would be a button that mints accounts with paid packs
// and a full wallet for anyone who asks. See config.guestLogin in config/env.js.

import bcrypt from "bcrypt";
import crypto from "crypto";
import { entitlements, userDocs, users as usersRepo, wallet } from "../db/index.js";
import { attachSession } from "../helpers/sessionStore.js";
import { getCatalog } from "../helpers/catalogStore.js";
import { config } from "../config/env.js";

/** Every guest username starts with this; it is how the cleanup finds them. */
export const GUEST_USERNAME_PREFIX = "tester-";

const PRESETS = new Set(["fresh", "unlocked"]);

// Enough milk and cream to try every shop, churn and feeding path without first
// spending an evening earning it. Ice cream is not kept in the wallet: it is
// bought with the cream and eaten at once.
const UNLOCKED_WALLET = { bitAward: 5000, cream: 1000 };

export function isGuestUsername(username) {
  return typeof username === "string" && username.startsWith(GUEST_USERNAME_PREFIX);
}

/** GET /api/guest-login — tells the login page whether to show the tester buttons. */
export function guestLoginStatus(req, res) {
  if (!config.guestLogin.enabled) return res.status(404).json({ message: "Not found" });
  res.json({ enabled: true, ttlHours: config.guestLogin.ttlHours });
}

/**
 * POST /api/guest-login { preset: "fresh" | "unlocked" }
 *
 *   fresh     exactly a new learner: onboarding ahead, empty wallet, nothing owned
 *   unlocked  onboarding done, a full wallet, every level pack granted
 *
 * Answers with the same { token, user } body as login and signup, so the client
 * signs the tester in through the code path every other account uses.
 */
export async function guestLogin(req, res) {
  if (!config.guestLogin.enabled) return res.status(404).json({ message: "Not found" });

  const preset = req.body?.preset ?? "fresh";
  if (!PRESETS.has(preset)) {
    return res.status(400).json({ message: "preset must be fresh or unlocked" });
  }

  try {
    // Nobody ever types this password: the account is reached only through the
    // token handed back below. It exists because the column is NOT NULL.
    const password = await bcrypt.hash(crypto.randomBytes(24).toString("hex"), 10);
    const now = new Date();

    let user = null;
    // Six hex characters is 16 million names; a retry covers the rare clash
    // with a tester made earlier the same day.
    for (let attempt = 0; attempt < 3 && !user; attempt += 1) {
      try {
        user = await userDocs.createUser({
          username: `${GUEST_USERNAME_PREFIX}${crypto.randomBytes(3).toString("hex")}`,
          password,
          pendingRegistration: false,
          legalConsent: { version: "staging-tester", termsAcceptedAt: now, dataConsentAcceptedAt: now },
        });
      } catch (error) {
        if (!userDocs.isUniqueViolation(error)) throw error;
      }
    }
    if (!user) throw new Error("could not find a free tester username");

    if (preset === "unlocked") {
      await usersRepo.completeOnboarding(user._id, {});
      await wallet.award(user._id, UNLOCKED_WALLET);
      // Level packs cover every paid story of their difficulty, so granting
      // them all is "everything unlocked" without listing story by story.
      const catalog = await getCatalog();
      for (const product of catalog.products.filter((p) => p.kind === "level")) {
        await entitlements.grantPerpetual(user._id, product.sku, null, "admin");
      }
    }

    // Re-read so the session is attached to a doc that reflects the writes above.
    const fresh = await userDocs.loadUser(user._id);
    const session = attachSession(fresh, req);
    await fresh.save();

    const onboardedAt = preset === "unlocked" ? (fresh.onboarding?.completedAt ?? now) : null;
    res.status(201).json({
      token: session.token,
      user: {
        id: fresh._id,
        username: fresh.username,
        email: null,
        createdAt: fresh.createdAt,
        onboardedAt,
        englishLevel: null,
        listeningExperience: null,
      },
    });
  } catch (error) {
    console.error("Guest login error:", error);
    res.status(500).json({ message: "Server error" });
  }
}
