import { Router } from "express";
import {
  getAllTaxes,
  getTaxById,
  createTax,
  updateTax,
  toggleTaxStatus,
  deleteTax,
} from "../controllers/tax.controller.js";
import { verifyJWT, checkPermission } from "../middlewares/auth.middleware.js";

const router = Router();

router.use(verifyJWT);

router.route("/")
  .get(checkPermission("taxes", "view"), getAllTaxes)
  .post(checkPermission("taxes", "add"), createTax);

router.route("/:id")
  .get(checkPermission("taxes", "view"), getTaxById)
  .put(checkPermission("taxes", "edit"), updateTax)
  .delete(checkPermission("taxes", "delete"), deleteTax);

router.route("/:id/status")
  .patch(checkPermission("taxes", "edit"), toggleTaxStatus);

export default router;
