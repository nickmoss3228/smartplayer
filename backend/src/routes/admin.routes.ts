import { getAdminEconomy, getEconomyParts, saveAdminEconomy } from "../controllers/experience.controller.js";
import { Router } from "express";
import {
  adminLogin,
  grantCurrency,
  grantEntitlement,
  revokeEntitlement,
  listPlayers,
  getLearnerStats,
  setPlayerBanned,
  logoutAllPlayerSessions,
  getPlayerProgress,
  resetPlayerOnboarding,
  listAuditLog,
} from "../controllers/admin.controller.js";
import { adminAuth } from "../middleware/adminAuth.js";
import { adminLoginLimiter } from "../middleware/rateLimit.js";

const router = Router();

// These handlers have no internal try/catch: Express 5 passes an async throw
// to the error handler in app.ts, which answers 500.
// adminLoginLimiter is back on. It had been removed on request, which left one
// shared code word guessable at roughly 4000 attempts/hour/IP — the global
// apiLimiter (1000 per 15 min) was the only ceiling, and a hit grants the Story
// Builder, the ban button and currency granting.
//
// The budget was widened from 5 to 10 when restoring it, specifically so this
// does not get removed a second time: with skipSuccessfulRequests the only
// thing that burns quota is a wrong code, so 10 absorbs a run of typos while
// still leaving brute force nowhere to go.
router.post("/login", adminLoginLimiter, adminLogin);
router.post("/grant-currency", adminAuth, grantCurrency);
router.post("/grant-entitlement", adminAuth, grantEntitlement);
router.delete("/entitlement", adminAuth, revokeEntitlement);
router.get("/players", adminAuth, listPlayers);
router.get("/stats", adminAuth, getLearnerStats);
router.patch("/players/:userId/ban", adminAuth, setPlayerBanned);
router.post("/players/:userId/logout-all", adminAuth, logoutAllPlayerSessions);
router.get("/players/:userId/progress", adminAuth, getPlayerProgress);
router.post("/players/:userId/reset-onboarding", adminAuth, resetPlayerOnboarding);
router.get("/audit", adminAuth, listAuditLog);

// The Experience tab: XP, milk and levels.
router.get("/economy", adminAuth, getAdminEconomy);
router.put("/economy", adminAuth, saveAdminEconomy);
router.get("/economy/parts", adminAuth, getEconomyParts);

export default router;