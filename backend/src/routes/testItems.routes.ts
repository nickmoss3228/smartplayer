// routes/testItems.routes.ts — the admin Test Bank, mounted at /api/admin/test-items.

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

const router = Router();

router.get("/", adminAuth, listTestItems);
router.post("/", adminAuth, createTestItem);
router.get("/:id", adminAuth, getTestItem);
router.patch("/:id", adminAuth, updateTestItem);
router.post("/:id/audio", adminAuth, adminUpload, uploadTestItemAudio);
router.post("/:id/status", adminAuth, setTestItemStatus);
router.delete("/:id", adminAuth, deleteTestItem);

export default router;
