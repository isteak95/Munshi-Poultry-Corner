import { Router } from "express";
import {
  getAllSales,
  getSaleById,
  createSale,
  updateSale,
  deleteSale,
  addSalePayment,
  deleteSalePayment,
} from "../controllers/sale.controller.js";
import { verifyJWT, checkPermission } from "../middlewares/auth.middleware.js";

const router = Router();

router.use(verifyJWT);

router.route("/")
  .get(checkPermission("sales", "view"), getAllSales)
  .post(checkPermission("sales", "add"), createSale);

router.route("/:id")
  .get(checkPermission("sales", "view"), getSaleById)
  .put(checkPermission("sales", "edit"), updateSale)
  .delete(checkPermission("sales", "delete"), deleteSale);

router.route("/:id/payments")
  .post(checkPermission("sales", "add"), addSalePayment);

router.route("/:id/payments/:paymentId")
  .delete(checkPermission("sales", "delete"), deleteSalePayment);

export default router;
