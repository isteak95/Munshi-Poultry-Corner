import { Router } from "express";
import {
  getAllItems,
  getItemById,
  getItemStockHistory,
  createItem,
  updateItem,
  toggleItemStatus,
  deleteItem,
  importItems,
} from "../controllers/item.controller.js";
import { verifyJWT, checkPermission } from "../middlewares/auth.middleware.js";

const router = Router();

router.use(verifyJWT);

router.route("/")
  .get(checkPermission("items", "view"), getAllItems)
  .post(checkPermission("items", "add"), createItem);

router.route("/import")
  .post(checkPermission("items", "add"), importItems);

router.route("/:id")
  .get(checkPermission("items", "view"), getItemById)
  .put(checkPermission("items", "edit"), updateItem)
  .delete(checkPermission("items", "delete"), deleteItem);

router.route("/:id/stock-history")
  .get(checkPermission("items", "view"), getItemStockHistory);

router.route("/:id/status")
  .patch(checkPermission("items", "edit"), toggleItemStatus);

export default router;
