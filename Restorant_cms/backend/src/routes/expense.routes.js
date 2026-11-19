import { Router } from "express";
import { verifyJWT, checkPermission } from "../middlewares/auth.middleware.js";
import {
  getAllExpenseCategories,
  createExpenseCategory,
  updateExpenseCategory,
  toggleExpenseCategoryStatus,
  deleteExpenseCategory,
  getAllExpenses,
  getExpenseById,
  createExpense,
  updateExpense,
  deleteExpense,
} from "../controllers/expense.controller.js";

const router = Router();

router.use(verifyJWT);

// Categories
router.route("/categories")
  .get(checkPermission("expense_categories", "view"), getAllExpenseCategories)
  .post(checkPermission("expense_categories", "add"), createExpenseCategory);

router.route("/categories/:id")
  .put(checkPermission("expense_categories", "edit"), updateExpenseCategory)
  .delete(checkPermission("expense_categories", "delete"), deleteExpenseCategory);

router.route("/categories/:id/status")
  .patch(checkPermission("expense_categories", "edit"), toggleExpenseCategoryStatus);

// Expenses
router.route("/")
  .get(checkPermission("expenses", "view"), getAllExpenses)
  .post(checkPermission("expenses", "add"), createExpense);

router.route("/:id")
  .get(checkPermission("expenses", "view"), getExpenseById)
  .put(checkPermission("expenses", "edit"), updateExpense)
  .delete(checkPermission("expenses", "delete"), deleteExpense);

export default router;
