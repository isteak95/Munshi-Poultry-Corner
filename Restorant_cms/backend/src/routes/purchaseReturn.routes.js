import { Router } from "express";
import {
  getAllPurchaseReturns,
  getPurchaseReturnById,
  createPurchaseReturn,
  updatePurchaseReturn,
  deletePurchaseReturn,
  addPurchaseReturnPayment,
  deletePurchaseReturnPayment,
} from "../controllers/purchaseReturn.controller.js";
import { verifyJWT, checkPermission } from "../middlewares/auth.middleware.js";

const router = Router();

router.use(verifyJWT);

router.route("/")
  .get(checkPermission("purchase_returns", "view"), getAllPurchaseReturns)
  .post(checkPermission("purchase_returns", "add"), createPurchaseReturn);

router.route("/:id")
  .get(checkPermission("purchase_returns", "view"), getPurchaseReturnById)
  .put(checkPermission("purchase_returns", "edit"), updatePurchaseReturn)
  .delete(checkPermission("purchase_returns", "delete"), deletePurchaseReturn);

router.route("/:id/payments")
  .post(checkPermission("purchase_returns", "add"), addPurchaseReturnPayment);

router.route("/:id/payments/:paymentId")
  .delete(checkPermission("purchase_returns", "delete"), deletePurchaseReturnPayment);

export default router;
