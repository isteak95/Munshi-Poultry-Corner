import { Router } from "express";
import {
  getAllCurrencies,
  getCurrencyById,
  createCurrency,
  updateCurrency,
  toggleCurrencyStatus,
  deleteCurrency,
} from "../controllers/currency.controller.js";
import { verifyJWT, checkPermission } from "../middlewares/auth.middleware.js";

const router = Router();

router.use(verifyJWT);

router.route("/")
  .get(checkPermission("settings", "view"), getAllCurrencies)
  .post(checkPermission("settings", "add"), createCurrency);

router.route("/:id")
  .get(checkPermission("settings", "view"), getCurrencyById)
  .put(checkPermission("settings", "edit"), updateCurrency)
  .delete(checkPermission("settings", "delete"), deleteCurrency);

router.route("/:id/status")
  .patch(checkPermission("settings", "edit"), toggleCurrencyStatus);

export default router;
