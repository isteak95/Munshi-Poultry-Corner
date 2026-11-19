import { Router } from "express";
import { verifyJWT, checkPermission } from "../middlewares/auth.middleware.js";
import {
  getBusinessSummaryReport,
  getPartiesDueReport,
  getStockHealthReport,
} from "../controllers/report.controller.js";

const router = Router();

router.use(verifyJWT);

router.route("/")
  .get(checkPermission("reports", "view"), getBusinessSummaryReport);

router.route("/summary")
  .get(checkPermission("reports", "view"), getBusinessSummaryReport);

router.route("/parties-due")
  .get(checkPermission("reports", "view"), getPartiesDueReport);

router.route("/stock-health")
  .get(checkPermission("reports", "view"), getStockHealthReport);

export default router;
