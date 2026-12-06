import express from "express";

import {
  create,
  getAll,
  getById,
  update,
  remove,
  updateStatus,
  downloadPdf,
  removeByChallan,
  getDeletionSummary,
  downloadChallan,
} from "../controllers/bilty.controller.js";

import { authMiddleware } from "../middleware/auth.middleware.js";

const router = express.Router();

/**
 * Create Bilty
 */
router.post("/", authMiddleware, create);

/**
 * Get All Bilties
 */
router.get("/", authMiddleware, getAll);

router.get("/challan/:challanId/export", authMiddleware, downloadChallan);
router.get("/challan/:challanId/deletion-summary", authMiddleware, getDeletionSummary);

router.delete(
  "/challan/:challanId",
  authMiddleware,
  removeByChallan
);

/**
 * Get Bilty By ID
 */
router.get("/:id", authMiddleware, getById);

/**
 * Update Bilty
 */
router.put("/:id", authMiddleware, update);

/**
 * Delete Bilty
 */
router.delete("/:id", authMiddleware, remove);

router.patch("/:id/status", authMiddleware, updateStatus);

router.get("/:id/pdf", authMiddleware, downloadPdf);

export default router;