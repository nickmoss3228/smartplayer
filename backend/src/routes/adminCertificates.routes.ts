// routes/adminCertificates.routes.ts — admins withdraw a certificate, mounted at /api/admin/certificates.

import { Router } from "express";
import { revokeCertificate } from "../controllers/certificates.controller.js";
import { adminAuth } from "../middleware/adminAuth.js";

const router = Router();

router.post("/:code/revoke", adminAuth, revokeCertificate);

export default router;
