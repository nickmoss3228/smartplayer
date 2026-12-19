import { Router } from "express";
import { authed } from "../helpers/authed.js";
import { authenticateToken } from "../middleware/auth.js";
import { evictLimiter } from "../middleware/rateLimit.js";
import {
  listSessions,
  revokeSession,
  evictSession,
  revokeOtherSessions,
} from "../controllers/session.controller.js";

const router = Router();

// These four have no internal try/catch: Express 5 passes an async throw to
// the error handler in app.ts, which answers 500.

// Unauthenticated by design — reached only from a 409 DEVICE_LIMIT_REACHED,
// where the caller has proved their password but holds no token. The ticket in
// the body is the authorization, and the limiter is here because this is the
// one route in this file an anonymous caller can reach at all.
router.post("/evict", evictLimiter, evictSession);

router.get("/", authenticateToken, authed(listSessions));
router.post("/revoke-others", authenticateToken, authed(revokeOtherSessions));
// The wildcard is scoped to DELETE, so it cannot swallow the POST routes
// above. Keep it last anyway — if a literal DELETE path is ever added here,
// declaring it after this line would silently make it unreachable.
router.delete("/:deviceId", authenticateToken, authed(revokeSession));

export default router;
