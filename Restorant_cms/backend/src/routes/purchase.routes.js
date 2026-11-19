import { Router } from "express";
import {
  getAllPurchases,
  getPurchaseById,
  createPurchase,
  updatePurchase,
  deletePurchase,
  addPurchasePayment,
  deletePurchasePayment,
  getSupplierPurchasedItems,
} from "../controllers/purchase.controller.js";
import { verifyJWT, checkPermission } from "../middlewares/auth.middleware.js";

const router = Router();

router.use(verifyJWT);

router.route("/")
  .get(checkPermission("purchases", "view"), getAllPurchases)
  .post(checkPermission("purchases", "add"), createPurchase);

// Must stay above "/:id" (otherwise "supplier-items" is read as an id)
router.get("/supplier-items", checkPermission("purchases", "view"), getSupplierPurchasedItems);

router.route("/:id")
  .get(checkPermission("purchases", "view"), getPurchaseById)
  .put(checkPermission("purchases", "edit"), updatePurchase)
  .delete(checkPermission("purchases", "delete"), deletePurchase);

router.route("/:id/payments")
  .post(checkPermission("purchases", "add"), addPurchasePayment);

router.route("/:id/payments/:paymentId")
  .delete(checkPermission("purchases", "delete"), deletePurchasePayment);

export default router;
