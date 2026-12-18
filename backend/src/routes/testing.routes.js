// routes/testing.routes.js — taking a listening test, mounted at /api/testing.

import { Router } from "express";
import {
  getAttempt,
  getLevels,
  playClip,
  saveAnswers,
  startAttempt,
  submitAttempt,
} from "../controllers/testing.controller.js";
import { authenticateToken } from "../middleware/auth.js";
import { asyncHandler } from "../helpers/asyncHandler.js";

const router = Router();

router.get("/levels", authenticateToken, asyncHandler(getLevels));
router.post("/attempts", authenticateToken, asyncHandler(startAttempt));
router.get("/attempts/:id", authenticateToken, asyncHandler(getAttempt));
router.post("/attempts/:id/play", authenticateToken, asyncHandler(playClip));
router.put("/attempts/:id/answers", authenticateToken, asyncHandler(saveAnswers));
router.post("/attempts/:id/submit", authenticateToken, asyncHandler(submitAttempt));

export default router;
