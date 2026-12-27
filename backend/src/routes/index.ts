import { Router } from "express";
import authRoutes from "./auth.routes.js";
import userRoutes from "./user.routes.js";
import progressRoutes from "./progress.routes.js";
import passwordRoutes from "./password.routes.js";
import feedbackRoutes from "./feedback.routes.js";
import adminRoutes from "./admin.routes.js";
import { adminStoryRoutes, publicStoryRoutes } from "./story.routes.js";
import sessionRoutes from "./session.routes.js";
import voiceShareRoutes from "./voiceShare.routes.js";
import testItemRoutes from "./testItems.routes.js";
import testingRoutes from "./testing.routes.js";
import certificateRoutes from "./certificates.routes.js";
import adminCertificateRoutes from "./adminCertificates.routes.js";
import { paymentsRoutes } from "./payments.routes.js";
import { getCatalogConfig } from "../controllers/catalog.controller.js";
import { getPublicEconomy } from "../controllers/experience.controller.js";
import { getSitemap } from "../controllers/sitemap.controller.js";

const router = Router();

router.use("/", authRoutes);
router.use("/", userRoutes);
router.use("/", progressRoutes);
router.use("/", passwordRoutes); // was missing the path
router.use("/sessions", sessionRoutes);   // -> /api/sessions
router.use("/feedback", feedbackRoutes); // -> /api/feedback
router.use("/voice-shares", voiceShareRoutes); // -> /api/voice-shares (trial: disk storage)
router.use("/admin", adminRoutes);       // -> /api/admin/login
router.use("/admin/stories", adminStoryRoutes); // -> /api/admin/stories
router.use("/admin/test-items", testItemRoutes); // -> /api/admin/test-items (the Test Bank)
router.use("/admin/certificates", adminCertificateRoutes); // -> /api/admin/certificates (revoke)
// Public: the shop must price itself for visitors who have not signed up.
router.get("/catalog", getCatalogConfig); // -> /api/catalog
router.get("/economy", getPublicEconomy); // -> /api/economy (XP and level numbers, public)
router.get("/sitemap.xml", getSitemap); // -> /api/sitemap.xml (nginx serves it at /sitemap.xml)
router.use("/payments", paymentsRoutes);   // -> /api/payments
router.use("/testing", testingRoutes);     // -> /api/testing (taking a listening test)
router.use("/certificates", certificateRoutes); // -> /api/certificates (public check, holder name)
router.use("/stories", publicStoryRoutes);      // -> /api/stories/:difficulty/:storyId

export default router;