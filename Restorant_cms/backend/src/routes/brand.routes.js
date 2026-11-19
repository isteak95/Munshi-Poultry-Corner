import { Router } from "express";
import {
  getAllBrands,
  getBrandById,
  createBrand,
  updateBrand,
  toggleBrandStatus,
  deleteBrand,
} from "../controllers/brand.controller.js";
import { verifyJWT, checkPermission } from "../middlewares/auth.middleware.js";

const router = Router();

router.use(verifyJWT);

router.route("/")
  .get(checkPermission("brands", "view"), getAllBrands)
  .post(checkPermission("brands", "add"), createBrand);

router.route("/:id")
  .get(checkPermission("brands", "view"), getBrandById)
  .put(checkPermission("brands", "edit"), updateBrand)
  .delete(checkPermission("brands", "delete"), deleteBrand);

router.route("/:id/status")
  .patch(checkPermission("brands", "edit"), toggleBrandStatus);

export default router;
