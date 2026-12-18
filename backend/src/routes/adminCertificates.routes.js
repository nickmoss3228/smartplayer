// routes/adminCertificates.routes.js — admins withdraw a certificate, mounted at /api/admin/certificates.

import { Router } from "express";
import { revokeCertificate } from "../controllers/certificates.controller.js";
import { adminAuth } from "../middleware/adminAuth.js";
import { asyncHandler } from "../helpers/asyncHandler.js";

const router = Router();

router.post("/:code/revoke", adminAuth, asyncHandler(revokeCertificate));

export default router;
