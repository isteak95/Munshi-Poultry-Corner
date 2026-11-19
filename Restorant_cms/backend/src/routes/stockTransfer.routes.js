import { Router } from "express";
import {
  getAllStockTransfers,
  getStockTransferById,
  createStockTransfer,
  updateStockTransfer,
  deleteStockTransfer,
} from "../controllers/stockTransfer.controller.js";
import { verifyJWT, checkPermission } from "../middlewares/auth.middleware.js";

const router = Router();

router.use(verifyJWT);

router.route("/")
  .get(checkPermission("stock_transfers", "view"), getAllStockTransfers)
  .post(checkPermission("stock_transfers", "add"), createStockTransfer);

router.route("/:id")
  .get(checkPermission("stock_transfers", "view"), getStockTransferById)
  .put(checkPermission("stock_transfers", "edit"), updateStockTransfer)
  .delete(checkPermission("stock_transfers", "delete"), deleteStockTransfer);

export default router;
