// routes/testItems.routes.js — the admin Test Bank, mounted at /api/admin/test-items.

import { Router } from "express";
import {
  createTestItem,
  deleteTestItem,
  getTestItem,
  listTestItems,
  setTestItemStatus,
  updateTestItem,
  uploadTestItemAudio,
} from "../controllers/testItems.controller.js";
import { adminAuth } from "../middleware/adminAuth.js";
import { adminUpload } from "../middleware/adminUpload.js";
import { asyncHandler } from "../helpers/asyncHandler.js";

const router = Router();

router.get("/", adminAuth, asyncHandler(listTestItems));
router.post("/", adminAuth, asyncHandler(createTestItem));
router.get("/:id", adminAuth, asyncHandler(getTestItem));
router.patch("/:id", adminAuth, asyncHandler(updateTestItem));
router.post("/:id/audio", adminAuth, adminUpload, asyncHandler(uploadTestItemAudio));
router.post("/:id/status", adminAuth, asyncHandler(setTestItemStatus));
router.delete("/:id", adminAuth, asyncHandler(deleteTestItem));

export default router;
