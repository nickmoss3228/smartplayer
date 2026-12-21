// routes/testing.routes.ts — taking a listening test, mounted at /api/testing.

import { Router } from "express";
import {
  getAttempt,
  getLevels,
  playClip,
  saveAnswers,
  startAttempt,
  submitAttempt,
} from "../controllers/testing.controller.js";
import { authed } from "../helpers/authed.js";
import { authenticateToken } from "../middleware/auth.js";

const router = Router();

router.get("/levels", authenticateToken, authed(getLevels));
router.post("/attempts", authenticateToken, authed(startAttempt));
router.get("/attempts/:id", authenticateToken, authed(getAttempt));
router.post("/attempts/:id/play", authenticateToken, authed(playClip));
router.put("/attempts/:id/answers", authenticateToken, authed(saveAnswers));
router.post("/attempts/:id/submit", authenticateToken, authed(submitAttempt));

export default router;
