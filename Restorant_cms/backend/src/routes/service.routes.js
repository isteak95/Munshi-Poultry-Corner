import { Router } from "express";
import {
  getAllServices,
  getServiceById,
  deleteService,
} from "../controllers/service.controller.js";
import { verifyJWT, checkPermission, featureDisabled } from "../middlewares/auth.middleware.js";

// Services & Visits is switched off: no create / edit / status / import (old records can still be read / deleted)
const off = featureDisabled("Services & Visits");

const router = Router();

router.use(verifyJWT);

router.route("/")
  .get(checkPermission("services", "view"), getAllServices)
  .post(off);

router.route("/import")
  .post(off);

router.route("/:id")
  .get(checkPermission("services", "view"), getServiceById)
  .put(off)
  .delete(checkPermission("services", "delete"), deleteService);

router.route("/:id/status")
  .patch(off);

export default router;
