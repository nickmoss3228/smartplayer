// routes/certificates.routes.js — listening-test certificates, mounted at /api/certificates.

import { Router } from "express";
import { getCertificate, getMyCertificates, setCertificateName } from "../controllers/certificates.controller.js";
import { authenticateToken, optionalAuth } from "../middleware/auth.js";
import { asyncHandler } from "../helpers/asyncHandler.js";

const router = Router();

// Before /:code, or "mine" would be read as a code.
router.get("/mine", authenticateToken, asyncHandler(getMyCertificates));
router.get("/:code", optionalAuth, asyncHandler(getCertificate));
router.put("/:code/name", authenticateToken, asyncHandler(setCertificateName));

export default router;
