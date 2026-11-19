import { Router } from "express";
import { verifyJWT, checkPermission, requireSuperAdmin } from "../middlewares/auth.middleware.js";
import {
  getSettings,
  updateCompanyProfile,
  updateSiteSettings,
  getBranding,
  updateBranding,
  getMemoBrand,
  updateMemoBrand,
  resetMemoBrand,
} from "../controllers/settings.controller.js";

const router = Router();

// PUBLIC (login page): app name / description / logo only
router.get("/branding", getBranding);

router.use(verifyJWT);

router.route("/")
  .get(checkPermission("settings", "view"), getSettings);

// Legacy pages (removed from the menu): Super Admin only
router.route("/company-profile")
  .put(requireSuperAdmin, updateCompanyProfile);

router.route("/site-settings")
  .put(requireSuperAdmin, updateSiteSettings);

router.put("/branding", requireSuperAdmin, updateBranding);

// ONE global memo header. Read: every signed-in user (all roles print with it). Write: Super Admin only.
router.get("/memo-brand", getMemoBrand);
router.put("/memo-brand", requireSuperAdmin, updateMemoBrand);
router.delete("/memo-brand", requireSuperAdmin, resetMemoBrand);

export default router;
