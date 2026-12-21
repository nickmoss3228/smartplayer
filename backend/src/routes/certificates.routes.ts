// routes/certificates.routes.ts — listening-test certificates, mounted at /api/certificates.

import { Router } from "express";
import { getCertificate, getMyCertificates, setCertificateName } from "../controllers/certificates.controller.js";
import { authed } from "../helpers/authed.js";
import { authenticateToken, optionalAuth } from "../middleware/auth.js";

const router = Router();

// Before /:code, or "mine" would be read as a code.
router.get("/mine", authenticateToken, authed(getMyCertificates));
router.get("/:code", optionalAuth, getCertificate);
router.put("/:code/name", authenticateToken, authed(setCertificateName));

export default router;
