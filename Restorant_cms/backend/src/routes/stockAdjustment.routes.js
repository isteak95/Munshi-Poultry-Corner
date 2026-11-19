import { Router } from "express";
import {
  getAllStockAdjustments,
  getStockAdjustmentById,
  createStockAdjustment,
  updateStockAdjustment,
  deleteStockAdjustment,
} from "../controllers/stockAdjustment.controller.js";
import { verifyJWT, checkPermission } from "../middlewares/auth.middleware.js";

const router = Router();

router.use(verifyJWT);

router.route("/")
  .get(checkPermission("stock_adjustments", "view"), getAllStockAdjustments)
  .post(checkPermission("stock_adjustments", "add"), createStockAdjustment);

router.route("/:id")
  .get(checkPermission("stock_adjustments", "view"), getStockAdjustmentById)
  .put(checkPermission("stock_adjustments", "edit"), updateStockAdjustment)
  .delete(checkPermission("stock_adjustments", "delete"), deleteStockAdjustment);

export default router;
