import mongoose from "mongoose";
import { Expense } from "../models/expense.model.js";
import { ExpenseCategory } from "../models/expenseCategory.model.js";
import { PaymentType } from "../models/paymentType.model.js";
import { recordAccountTransaction, reverseAccountTransaction } from "../utils/accountBalanceHelper.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { apiError } from "../utils/apiError.js";
import { apiResponse } from "../utils/apiResponse.js";
import { scoped, findVisible, resolveCompany, resolveOwner, withCompany, withOwner, assertOwned } from "../utils/access.js";

// Expense categories are shared company master data; expenses belong to a warehouse
const COMPANY = { scope: "company" };
import { toBDDate, toBDDateKeepTime, bdStartOfDay, bdEndOfDay } from "../utils/bdTime.js";
import { logDeletion } from "../utils/trashHelper.js";
import { logEdit, editSnapshot } from "../utils/editHelper.js";
import { requestBusiness } from "../utils/businessFilterHelper.js";

// Helper: Generate next Expense Category Code EC0001+
export const generateExpenseCategoryCode = async () => {
  const categories = await ExpenseCategory.find({ categoryCode: /^EC\d+$/i }, { categoryCode: 1 });
  let maxNum = 0;
  for (const c of categories) {
    const match = c.categoryCode?.match(/\d+$/);
    if (match) {
      const num = parseInt(match[0], 10);
      if (num > maxNum) maxNum = num;
    }
  }
  return `EC${String(maxNum + 1).padStart(4, "0")}`;
};

// Helper: Generate next Expense Code EX0001+
export const generateExpenseCode = async () => {
  const expenses = await Expense.find({ expenseCode: /^EX\d+$/i }, { expenseCode: 1 });
  let maxNum = 0;
  for (const e of expenses) {
    const match = e.expenseCode?.match(/\d+$/);
    if (match) {
      const num = parseInt(match[0], 10);
      if (num > maxNum) maxNum = num;
    }
  }
  return `EX${String(maxNum + 1).padStart(4, "0")}`;
};

// ============================================================
// EXPENSE CATEGORIES CONTROLLERS
// ============================================================

// GET /api/v1/expenses/categories
export const getAllExpenseCategories = asyncHandler(async (req, res) => {
  const { businessType, search, status } = req.query;
  const query = {};

  const effectiveBusiness = requestBusiness(req, businessType);
  if (effectiveBusiness && effectiveBusiness !== "all") {
    query.businessType = { $in: [effectiveBusiness, "both"] };
  }

  if (status && status !== "all") {
    query.status = status;
  }

  if (search && search.trim()) {
    const searchRegex = new RegExp(search.trim(), "i");
    query.$or = [{ name: searchRegex }, { categoryCode: searchRegex }, { description: searchRegex }];
  }

  const finalQuery = scoped(req, query, COMPANY);

  const categories = await ExpenseCategory.find(finalQuery).sort({ createdAt: -1 });
  return res.status(200).json(new apiResponse(200, "Expense categories fetched successfully", categories));
});

// POST /api/v1/expenses/categories
export const createExpenseCategory = asyncHandler(async (req, res) => {
  // No business sent: a single-business user's own business (never the other one), else poultry
  const { name, description = "", businessType = req.businessLocked ? req.businessType : "poultry", status = "Active" } = req.body;

  if (!name || !name.trim()) {
    throw new apiError(400, "Category name is required");
  }

  const allowedBusiness = ["poultry", "medicine", "both"];
  const safeBusinessType = allowedBusiness.includes(businessType) ? businessType : "poultry";
  const safeStatus = status === "Inactive" ? "Inactive" : "Active";

  // categoryCode is unique: if two saves race for the same code, regenerate and retry
  let category = null;
  for (let attempt = 0; attempt < 5 && !category; attempt++) {
    const categoryCode = await generateExpenseCategoryCode();
    try {
      category = await ExpenseCategory.create(withCompany(req, await resolveCompany(req, req.body), {
        categoryCode,
        name: name.trim(),
        description: String(description || "").trim(),
        businessType: safeBusinessType,
        status: safeStatus,
      }));
    } catch (err) {
      const isCodeClash = err?.code === 11000 && (!err.keyPattern || err.keyPattern.categoryCode);
      if (!isCodeClash) {
        if (err?.code === 11000) {
          throw new apiError(409, "An expense category with the same details already exists");
        }
        throw err;
      }
    }
  }
  if (!category) {
    throw new apiError(500, "Could not generate a unique expense category code. Please try again.");
  }

  return res.status(201).json(new apiResponse(201, "Expense category created successfully", category));
});

// PUT /api/v1/expenses/categories/:id
export const updateExpenseCategory = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { name, description, businessType, status } = req.body;

  const category = await findVisible(req, ExpenseCategory, id, COMPANY);
  if (!category) {
    throw new apiError(404, "Expense category not found");
  }

  if (name !== undefined) category.name = name.trim();
  if (description !== undefined) category.description = description.trim();
  if (businessType !== undefined) category.businessType = businessType;
  if (status !== undefined) category.status = status;

  await category.save();

  // If name changed, update categoryName in linked expenses
  if (name !== undefined) {
    await Expense.updateMany({ categoryId: category._id }, { categoryName: category.name });
  }

  return res.status(200).json(new apiResponse(200, "Expense category updated successfully", category));
});

// PATCH /api/v1/expenses/categories/:id/status
export const toggleExpenseCategoryStatus = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const category = await findVisible(req, ExpenseCategory, id, COMPANY);
  if (!category) {
    throw new apiError(404, "Expense category not found");
  }

  category.status = category.status === "Active" ? "Inactive" : "Active";
  await category.save();

  return res.status(200).json(new apiResponse(200, "Status updated successfully", category));
});

// DELETE /api/v1/expenses/categories/:id
export const deleteExpenseCategory = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const category = await findVisible(req, ExpenseCategory, id, COMPANY);
  if (!category) {
    throw new apiError(404, "Expense category not found");
  }

  const expenseCount = await Expense.countDocuments({ categoryId: id });
  if (expenseCount > 0) {
    throw new apiError(
      400,
      `এই ক্যাটাগরিটি মুছে ফেলা যাবে না! কারণ এর অধীনে ${expenseCount}টি খরচের হিসাব বিদ্যমান রয়েছে। (Cannot delete category: linked to ${expenseCount} expense record(s))`
    );
  }

  await logDeletion(req, "Expense Category", category);
  await ExpenseCategory.findByIdAndDelete(id);
  return res.status(200).json(new apiResponse(200, "Expense category deleted successfully", { id }));
});

// ============================================================
// EXPENSES CONTROLLERS
// ============================================================

// GET /api/v1/expenses
export const getAllExpenses = asyncHandler(async (req, res) => {
  const {
    businessType,
    categoryId,
    warehouseId,
    startDate,
    endDate,
    search,
    page = 1,
    limit = 100,
  } = req.query;

  const query = {};

  const effectiveBusiness = requestBusiness(req, businessType);
  if (effectiveBusiness && effectiveBusiness !== "all") {
    query.businessType = { $in: [effectiveBusiness, "both"] };
  }

  if (categoryId && mongoose.Types.ObjectId.isValid(categoryId)) {
    query.categoryId = categoryId;
  }

  if (startDate || endDate) {
    query.expenseDate = {};
    if (startDate) query.expenseDate.$gte = bdStartOfDay(startDate);
    if (endDate) query.expenseDate.$lte = bdEndOfDay(endDate);
  }

  if (search && search.trim()) {
    const searchRegex = new RegExp(search.trim(), "i");
    query.$or = [
      { expenseCode: searchRegex },
      { expenseFor: searchRegex },
      { categoryName: searchRegex },
      { referenceNo: searchRegex },
      { paymentTypeName: searchRegex },
      { note: searchRegex },
    ];
  }

  // Admin / Super Admin: optional ?warehouseId=. Manager: always their own warehouse.
  const finalQuery = scoped(req, query, { warehouseId });

  const expenses = await Expense.find(finalQuery)
    .populate("categoryId", "name categoryCode")
    .populate("warehouseId", "name warehouseName")
    .populate("paymentTypeId", "name paymentTypeName")
    .populate("createdBy", "name email username roleName")
    .populate("adminId", "name username email")
    .sort({ expenseDate: -1, createdAt: -1 });

  // Calculate Summary Statistics
  const summary = {
    totalExpenses: expenses.length,
    totalExpenseAmount: 0,
    poultryExpenseAmount: 0,
    medicineExpenseAmount: 0,
  };

  expenses.forEach((exp) => {
    const amt = Number(exp.amount) || 0;
    summary.totalExpenseAmount += amt;
    if (exp.businessType === "poultry") {
      summary.poultryExpenseAmount += amt;
    } else if (exp.businessType === "medicine") {
      summary.medicineExpenseAmount += amt;
    } else {
      summary.poultryExpenseAmount += amt / 2;
      summary.medicineExpenseAmount += amt / 2;
    }
  });

  return res.status(200).json(
    new apiResponse(200, "Expenses fetched successfully", {
      expenses,
      summary,
      total: expenses.length,
    })
  );
});

// GET /api/v1/expenses/:id
export const getExpenseById = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const expense = await findVisible(req, Expense, id)
    .populate("categoryId", "name categoryCode")
    .populate("warehouseId", "name warehouseName")
    .populate("paymentTypeId", "name paymentTypeName")
    .populate("createdBy", "name email username roleName")
    .populate("adminId", "name username email");

  if (!expense) {
    throw new apiError(404, "Expense record not found");
  }

  return res.status(200).json(new apiResponse(200, "Expense fetched successfully", expense));
});

// POST /api/v1/expenses
export const createExpense = asyncHandler(async (req, res) => {
  const {
    expenseDate = new Date(),
    categoryId,
    warehouseId,
    expenseFor = "",
    paymentTypeId,
    paymentTypeName = "Cash",
    amount,
    referenceNo = "",
    note = "",
    businessType = req.businessLocked ? req.businessType : "poultry", // single-business user: own business
  } = req.body;

  const expenseAmount = Number(amount);
  if (isNaN(expenseAmount) || expenseAmount <= 0) {
    throw new apiError(400, "A valid positive expense amount is required");
  }

  // The expense's warehouse (Super Admin must choose one; Manager: own) decides its company
  const owner = await resolveOwner(req, warehouseId);

  let catName = "General Expense";
  if (categoryId && mongoose.Types.ObjectId.isValid(categoryId)) {
    const cat = await ExpenseCategory.findOne({ _id: categoryId, adminId: owner.adminId });
    if (!cat) throw new apiError(404, "Expense category not found in this company");
    catName = cat.name;
  }

  let pTypeName = paymentTypeName || "Cash";
  if (paymentTypeId && mongoose.Types.ObjectId.isValid(paymentTypeId)) {
    const pType = await PaymentType.findById(paymentTypeId);
    if (pType) pTypeName = pType.name || pType.paymentTypeName || pTypeName;
  }

  const accInfo = await recordAccountTransaction({
    req,
    accountId: req.body.accountId,
    accountName: req.body.accountName,
    amount: expenseAmount,
    direction: "Out",
    warehouseId: owner.warehouseId,
  });

  const expenseCode = await generateExpenseCode();
  const expense = await Expense.create(withOwner(req, owner, {
    expenseCode,
    expenseDate: toBDDate(expenseDate),
    categoryId: categoryId && mongoose.Types.ObjectId.isValid(categoryId) ? categoryId : null,
    categoryName: catName,
    expenseFor: expenseFor.trim(),
    paymentTypeId: paymentTypeId && mongoose.Types.ObjectId.isValid(paymentTypeId) ? paymentTypeId : null,
    paymentTypeName: pTypeName,
    accountId: accInfo.accountId,
    accountName: accInfo.accountName,
    amount: expenseAmount,
    referenceNo: referenceNo.trim(),
    note: note.trim(),
    businessType,
  }));

  return res.status(201).json(new apiResponse(201, "Expense recorded successfully", expense));
});

// PUT /api/v1/expenses/:id
export const updateExpense = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const {
    expenseDate,
    categoryId,
    warehouseId,
    expenseFor,
    paymentTypeId,
    paymentTypeName,
    amount,
    referenceNo,
    note,
    businessType,
  } = req.body;

  const expense = await findVisible(req, Expense, id);
  if (!expense) {
    throw new apiError(404, "Expense record not found");
  }
  assertOwned(expense, "Expense");
  if (expense.saleId) {
    throw new apiError(
      400,
      `এই গাড়ি ভাড়ার খরচটি বিক্রয় মেমো ${expense.salesCode || ""} থেকে তৈরি। মেমো এডিট করে পরিবর্তন করুন। (This vehicle rent expense belongs to sales memo ${expense.salesCode || ""}; change it by editing that memo.)`
    );
  }
  const editBefore = editSnapshot(expense); // Edit History: state before this edit

  // Moving the expense to another warehouse: same ownership rule as a new one (same company only)
  const targetOwner = await resolveOwner(
    req,
    warehouseId !== undefined && mongoose.Types.ObjectId.isValid(warehouseId) ? warehouseId : expense.warehouseId
  );
  if (String(targetOwner.adminId) !== String(expense.adminId)) {
    throw new apiError(400, "খরচটি অন্য কোম্পানির গুদামে সরানো যাবে না। (An expense cannot move to another company.)");
  }
  const warehouseChanged = String(targetOwner.warehouseId) !== String(expense.warehouseId || "");

  if (expenseDate !== undefined) expense.expenseDate = toBDDateKeepTime(expenseDate, expense.expenseDate);
  if (expenseFor !== undefined) expense.expenseFor = expenseFor.trim();
  if (referenceNo !== undefined) expense.referenceNo = referenceNo.trim();
  if (note !== undefined) expense.note = note.trim();
  if (businessType !== undefined) expense.businessType = businessType;

  // Account Balance Atomic Sync on Amount or Account change
  const oldAmount = Number(expense.amount) || 0;
  const oldAccountId = expense.accountId;
  const oldAccountName = expense.accountName;

  const newAmount = amount !== undefined ? Number(amount) : oldAmount;
  const newAccountId = req.body.accountId !== undefined ? req.body.accountId : oldAccountId;
  let newAccountName = req.body.accountName !== undefined ? req.body.accountName : oldAccountName;

  if (isNaN(newAmount) || newAmount <= 0) {
    throw new apiError(400, "A valid positive expense amount is required");
  }

  const accountChanged = String(oldAccountId || "") !== String(newAccountId || "");
  const amountChanged = oldAmount !== newAmount;

  if (accountChanged || amountChanged || warehouseChanged) {
    // 1. Refund the old account
    if (oldAmount > 0) {
      await reverseAccountTransaction({
    req,
        accountId: oldAccountId,
        accountName: oldAccountName,
        amount: oldAmount,
        direction: "Out",
      });
    }

    // 2. Deduct new amount from target account
    const accInfo = await recordAccountTransaction({
    req,
      accountId: newAccountId,
      accountName: newAccountName,
      amount: newAmount,
      direction: "Out",
      warehouseId: targetOwner.warehouseId,
    });

    expense.accountId = accInfo.accountId;
    expense.accountName = accInfo.accountName;
    expense.amount = newAmount;
  }

  if (categoryId !== undefined) {
    if (categoryId && mongoose.Types.ObjectId.isValid(categoryId)) {
      const cat = await ExpenseCategory.findOne({ _id: categoryId, adminId: expense.adminId });
      if (cat) {
        expense.categoryId = cat._id;
        expense.categoryName = cat.name;
      }
    } else {
      expense.categoryId = null;
    }
  }

  expense.warehouseId = targetOwner.warehouseId;

  if (paymentTypeId !== undefined) {
    if (paymentTypeId && mongoose.Types.ObjectId.isValid(paymentTypeId)) {
      const pType = await PaymentType.findById(paymentTypeId);
      if (pType) {
        expense.paymentTypeId = pType._id;
        expense.paymentTypeName = pType.name || pType.paymentTypeName || "Cash";
      }
    } else {
      expense.paymentTypeId = null;
    }
  }

  if (paymentTypeName !== undefined) {
    expense.paymentTypeName = paymentTypeName;
  }

  await expense.save();
  await logEdit(req, "Expense", editBefore, expense);
  return res.status(200).json(new apiResponse(200, "Expense updated successfully", expense));
});

// DELETE /api/v1/expenses/:id
export const deleteExpense = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const expense = await findVisible(req, Expense, id);
  if (!expense) {
    throw new apiError(404, "Expense record not found");
  }
  assertOwned(expense, "Expense");
  if (expense.saleId) {
    throw new apiError(
      400,
      `এই গাড়ি ভাড়ার খরচটি বিক্রয় মেমো ${expense.salesCode || ""} থেকে তৈরি। মেমো থেকে গাড়ি ভাড়া বাদ দিন অথবা মেমো ডিলিট করুন। (This vehicle rent expense belongs to sales memo ${expense.salesCode || ""}; remove the fare on that memo or delete the memo.)`
    );
  }

  // Reverse Account balance
  await reverseAccountTransaction({
    req,
    accountId: expense.accountId,
    accountName: expense.accountName,
    amount: expense.amount,
    direction: "Out",
  });

  await logDeletion(req, "Expense", expense);
  await Expense.findByIdAndDelete(id);

  return res.status(200).json(new apiResponse(200, "Expense deleted successfully", { id }));
});
