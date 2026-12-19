// routes/user.routes.ts
import { Router } from "express";
import { authed } from "../helpers/authed.js";
import { authenticateToken } from "../middleware/auth.js";
import { passwordChangeLimiter } from "../middleware/rateLimit.js";
import {
  getProfile,
  updateProfile,
  heartbeat,
  searchPlayers,
  getEntitlements,
  saveOnboarding,
  completeOnboarding,
  restartOnboarding,
  deleteAccount,
} from "../controllers/user.controller.js";

const router = Router();

router.get("/user/profile", authenticateToken, authed(getProfile));
router.patch("/user/profile", authenticateToken, authed(updateProfile));
// The /welcome flow after sign-up: answers as they are given, then the finish.
router.patch("/user/onboarding", authenticateToken, authed(saveOnboarding));
router.post("/user/onboarding/complete", authenticateToken, authed(completeOnboarding));
router.post("/user/onboarding/restart", authenticateToken, authed(restartOnboarding));
router.patch("/user/heartbeat", authenticateToken, authed(heartbeat));
router.get("/user/search", authenticateToken, authed(searchPlayers));
// What this account has paid for. Authenticated: a guest owns nothing by
// definition, and the starter pack is a property of having an account.
// Settings → «Удалить аккаунт». The password limiter guards it: it takes a password. It keys by user, so it comes after authenticateToken.
router.delete("/user/account", authenticateToken, passwordChangeLimiter, authed(deleteAccount));
router.get("/user/entitlements", authenticateToken, authed(getEntitlements));

export default router;