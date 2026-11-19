import { Router } from "express";
import {
  getAllCountries,
  getCountryById,
  createCountry,
  updateCountry,
  toggleCountryStatus,
  deleteCountry,
  getAllStates,
  getStateById,
  createState,
  updateState,
  toggleStateStatus,
  deleteState,
} from "../controllers/place.controller.js";
import { verifyJWT, checkPermission } from "../middlewares/auth.middleware.js";

const router = Router();

router.use(verifyJWT);

// Country routes
router.route("/countries")
  .get(checkPermission("settings", "view"), getAllCountries)
  .post(checkPermission("settings", "add"), createCountry);

router.route("/countries/:id")
  .get(checkPermission("settings", "view"), getCountryById)
  .put(checkPermission("settings", "edit"), updateCountry)
  .delete(checkPermission("settings", "delete"), deleteCountry);

router.route("/countries/:id/status")
  .patch(checkPermission("settings", "edit"), toggleCountryStatus);

// State routes
router.route("/states")
  .get(checkPermission("settings", "view"), getAllStates)
  .post(checkPermission("settings", "add"), createState);

router.route("/states/:id")
  .get(checkPermission("settings", "view"), getStateById)
  .put(checkPermission("settings", "edit"), updateState)
  .delete(checkPermission("settings", "delete"), deleteState);

router.route("/states/:id/status")
  .patch(checkPermission("settings", "edit"), toggleStateStatus);

export default router;
