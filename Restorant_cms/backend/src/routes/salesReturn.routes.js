import { Router } from "express";
import {
  getAllSalesReturns,
  getSalesReturnById,
  createSalesReturn,
  updateSalesReturn,
  deleteSalesReturn,
  addSalesReturnPayment,
  deleteSalesReturnPayment,
} from "../controllers/salesReturn.controller.js";
import { verifyJWT, checkPermission } from "../middlewares/auth.middleware.js";

const router = Router();

router.use(verifyJWT);

router.route("/")
  .get(checkPermission("sales_returns", "view"), getAllSalesReturns)
  .post(checkPermission("sales_returns", "add"), createSalesReturn);

router.route("/:id")
  .get(checkPermission("sales_returns", "view"), getSalesReturnById)
  .put(checkPermission("sales_returns", "edit"), updateSalesReturn)
  .delete(checkPermission("sales_returns", "delete"), deleteSalesReturn);

router.route("/:id/payments")
  .post(checkPermission("sales_returns", "add"), addSalesReturnPayment);

router.route("/:id/payments/:paymentId")
  .delete(checkPermission("sales_returns", "delete"), deleteSalesReturnPayment);

export default router;
