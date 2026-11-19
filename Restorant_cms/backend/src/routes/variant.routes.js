import { Router } from "express";
import {
  getAllVariants,
  getVariantById,
  createVariant,
  updateVariant,
  toggleVariantStatus,
  deleteVariant,
} from "../controllers/variant.controller.js";
import { verifyJWT, checkPermission } from "../middlewares/auth.middleware.js";

const router = Router();

router.use(verifyJWT);

router.route("/")
  .get(checkPermission("variants", "view"), getAllVariants)
  .post(checkPermission("variants", "add"), createVariant);

router.route("/:id")
  .get(checkPermission("variants", "view"), getVariantById)
  .put(checkPermission("variants", "edit"), updateVariant)
  .delete(checkPermission("variants", "delete"), deleteVariant);

router.route("/:id/status")
  .patch(checkPermission("variants", "edit"), toggleVariantStatus);

export default router;
