import { Router } from "express";
import {
  getAllWarehouses,
  getWarehouseById,
  getWarehouseStock,
  createWarehouse,
  updateWarehouse,
  toggleWarehouseStatus,
  deleteWarehouse,
} from "../controllers/warehouse.controller.js";
import { verifyJWT, checkPermission } from "../middlewares/auth.middleware.js";

const router = Router();

router.use(verifyJWT);

router.route("/")
  .get(checkPermission("warehouses", "view"), getAllWarehouses)
  .post(checkPermission("warehouses", "add"), createWarehouse);

router.route("/:id/stock")
  .get(checkPermission("warehouses", "view"), getWarehouseStock);

router.route("/:id")
  .get(checkPermission("warehouses", "view"), getWarehouseById)
  .put(checkPermission("warehouses", "edit"), updateWarehouse)
  .delete(checkPermission("warehouses", "delete"), deleteWarehouse);

router.route("/:id/status")
  .patch(checkPermission("warehouses", "edit"), toggleWarehouseStatus);

export default router;
