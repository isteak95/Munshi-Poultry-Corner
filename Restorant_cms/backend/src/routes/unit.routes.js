import { Router } from "express";
import {
  getAllUnits,
  getUnitById,
  createUnit,
  updateUnit,
  toggleUnitStatus,
  deleteUnit,
} from "../controllers/unit.controller.js";
import { verifyJWT, checkPermission } from "../middlewares/auth.middleware.js";

const router = Router();

router.use(verifyJWT);

router.route("/")
  .get(checkPermission("units", "view"), getAllUnits)
  .post(checkPermission("units", "add"), createUnit);

router.route("/:id")
  .get(checkPermission("units", "view"), getUnitById)
  .put(checkPermission("units", "edit"), updateUnit)
  .delete(checkPermission("units", "delete"), deleteUnit);

router.route("/:id/status")
  .patch(checkPermission("units", "edit"), toggleUnitStatus);

export default router;
