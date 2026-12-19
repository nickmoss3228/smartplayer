import { Router } from "express";
import { createFeedback, getAllFeedback, deleteFeedback } from "../controllers/feedback.controller.js";
import { adminAuth } from "../middleware/adminAuth.js";
import { optionalAuth } from "../middleware/auth.js";
import { feedbackLimiter } from "../middleware/rateLimit.js";

const router = Router();

// Public — anyone can submit. optionalAuth attaches the sender when they are
// signed in (never rejects), so a message can be read next to their usage.
router.post("/", feedbackLimiter, optionalAuth, createFeedback);
router.get("/", adminAuth, getAllFeedback);    // admin only — read all messages
router.delete("/:id", adminAuth, deleteFeedback); // admin only — delete a message

export default router;