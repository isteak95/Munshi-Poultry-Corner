import { Router } from "express";
import {
  getAllCategories,
  getCategoryById,
  createCategory,
  updateCategory,
  toggleCategoryStatus,
  deleteCategory,
} from "../controllers/category.controller.js";
import { verifyJWT, checkPermission } from "../middlewares/auth.middleware.js";

const router = Router();

router.use(verifyJWT);

router.route("/")
  .get(checkPermission("categories", "view"), getAllCategories)
  .post(checkPermission("categories", "add"), createCategory);

router.route("/:id")
  .get(checkPermission("categories", "view"), getCategoryById)
  .put(checkPermission("categories", "edit"), updateCategory)
  .delete(checkPermission("categories", "delete"), deleteCategory);

router.route("/:id/status")
  .patch(checkPermission("categories", "edit"), toggleCategoryStatus);

export default router;
