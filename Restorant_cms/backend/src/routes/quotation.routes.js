import { Router } from "express";
import {
  getAllQuotations,
  getQuotationById,
  deleteQuotation,
} from "../controllers/quotation.controller.js";
import { verifyJWT, checkPermission, featureDisabled } from "../middlewares/auth.middleware.js";

const router = Router();

router.use(verifyJWT);

router.route("/")
  .get(checkPermission("quotations", "view"), getAllQuotations)
  // Price Estimate (Quote) is switched off: no new / edited quotes (old ones can still be read / deleted)
  .post(featureDisabled("Price Estimate (Quote)"));

router.route("/:id")
  .get(checkPermission("quotations", "view"), getQuotationById)
  .put(featureDisabled("Price Estimate (Quote)"))
  .delete(checkPermission("quotations", "delete"), deleteQuotation);

export default router;
