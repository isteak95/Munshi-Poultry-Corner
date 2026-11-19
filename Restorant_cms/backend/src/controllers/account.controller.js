import mongoose from "mongoose";
import { Account } from "../models/account.model.js";
import { MoneyTransfer } from "../models/moneyTransfer.model.js";
import { MoneyDeposit } from "../models/moneyDeposit.model.js";
import { MoneyWithdrawal } from "../models/moneyWithdrawal.model.js";
import { Sale } from "../models/sale.model.js";
import { Purchase } from "../models/purchase.model.js";
import { PartyPayment } from "../models/partyPayment.model.js";
import { Expense } from "../models/expense.model.js";
import { CustomerAdvance } from "../models/customerAdvance.model.js";
import { apiError } from "../utils/apiError.js";
import { apiResponse } from "../utils/apiResponse.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { Warehouse } from "../models/warehouse.model.js";
import { User } from "../models/user.model.js";
import {
  scoped,
  visibilityFilter,
  resolveOwner,
  resolveCompany,
  withOwner,
  withCompany,
  assertOwned,
  roleOf,
  companyOf,
  warehouseOf,
} from "../utils/access.js";

// Cashboxes: company-level documents bound to a warehouse; a Manager also sees company-wide ones
const ACCOUNT_SCOPE = { companyWide: true };
// Move Money documents carry two warehouses
const TRANSFER_FIELDS = ["fromWarehouseId", "toWarehouseId"];
import { escapeRegex } from "../utils/searchHelper.js";
import { toBDDate, toBDDateKeepTime, bdStartOfDay, bdEndOfDay } from "../utils/bdTime.js";
import { logDeletion } from "../utils/trashHelper.js";
import { logEdit, editSnapshot } from "../utils/editHelper.js";

// A cashbox the user may use (ONE access rule): own company; a Manager only their warehouse's (or a
// company-wide) cashbox. otherWarehouse: the DESTINATION of a Move Money may be another warehouse of
// the same company. manage: edit / delete of the cashbox itself - a Manager only their OWN warehouse's
// cashbox; a company-wide cashbox (no warehouse) only Admin / Super Admin.
const assertAccountAccess = (req, account, { otherWarehouse = false, manage = false } = {}) => {
  assertOwned(account, "Cashbox");
  const role = roleOf(req.user);
  if (role === "super") return;
  if (String(account.adminId || "") !== String(companyOf(req) || "")) {
    throw new apiError(403, "এই ক্যাশবক্সে আপনার অ্যাক্সেস নেই (Access denied)");
  }
  if (role === "manager" && manage && !account.warehouseId) {
    throw new apiError(403, "কোম্পানি-ওয়াইড (সব ওয়্যারহাউসের) ক্যাশবক্স শুধু Admin এডিট / ডিলিট করতে পারবেন (Only an Admin can edit or delete a company-wide cashbox)");
  }
  if (role === "manager" && !otherWarehouse && account.warehouseId && String(account.warehouseId) !== String(warehouseOf(req))) {
    throw new apiError(403, "আপনি শুধু আপনার নিজের ওয়্যারহাউসের ক্যাশবক্স ব্যবহার করতে পারবেন");
  }
};

/** May the current user edit / delete this cashbox? (same rule as assertAccountAccess manage) */
const canManageAccount = (req, account) => {
  const role = roleOf(req.user);
  if (role === "super") return true;
  if (String(account.adminId || "") !== String(companyOf(req) || "")) return false;
  if (role !== "manager") return true;
  return !!account.warehouseId && String(account.warehouseId?._id || account.warehouseId) === String(warehouseOf(req));
};

/**
 * Cashbox rows for the UI: createdBy resolved to the creator's name (createdById keeps the id),
 * createdByRole, and canManage (may this user edit / delete it).
 */
const withAccountMeta = async (req, docs) => {
  const plain = docs.map((d) => (d.toObject ? d.toObject() : { ...d }));
  const ids = [...new Set(plain.map((d) => String(d.createdBy || "")).filter((v) => /^[0-9a-fA-F]{24}$/.test(v)))];
  const users = ids.length ? await User.find({ _id: { $in: ids } }).select("name username roleName").lean() : [];
  const byId = new Map(users.map((u) => [String(u._id), u]));
  return plain.map((d) => {
    const u = byId.get(String(d.createdBy || ""));
    return {
      ...d,
      createdById: u ? String(u._id) : null,
      createdBy: u ? u.name || u.username || "" : d.createdBy || "",
      createdByRole: u?.roleName || "",
      canManage: canManageAccount(req, d),
    };
  });
};

/**
 * Ownership of a cash document (Add Money / Withdraw / Move Money side): the warehouse of its cashbox;
 * a company-wide cashbox takes the warehouse chosen on the form (Manager: their own). The company is
 * the cashbox's company, which must also own that warehouse.
 */
const cashOwner = async (req, account, chosenWarehouseId = null) => {
  const owner = await resolveOwner(req, account.warehouseId || chosenWarehouseId);
  if (String(owner.adminId) !== String(account.adminId || "")) {
    throw new apiError(400, "ক্যাশবক্স এবং গুদাম ভিন্ন কোম্পানির। (The cashbox and the warehouse belong to different companies.)");
  }
  return owner;
};

/** Move Money destination warehouse: the credit cashbox's (or the chosen one), same company only. */
const transferTarget = async (account, chosenWarehouseId, companyId) => {
  const wid = account.warehouseId || chosenWarehouseId;
  if (!wid || !mongoose.Types.ObjectId.isValid(String(wid))) {
    throw new apiError(400, "প্রাপক গুদাম নির্বাচন করুন। (Select the receiving warehouse.)");
  }
  const wh = await Warehouse.findById(wid).select("name adminId").lean();
  if (!wh) throw new apiError(404, "Warehouse not found");
  if (String(wh.adminId || "") !== String(companyId) || String(account.adminId || "") !== String(companyId)) {
    throw new apiError(400, "অন্য কোম্পানিতে Move Money করা যাবে না। (Money cannot move to another company.)");
  }
  return { warehouseId: wh._id, warehouseName: wh.name || "" };
};

const assertSufficientBalance = (account, amount) => {
  if ((account.currentBalance || 0) + 1e-9 < amount) {
    throw new apiError(400, `ক্যাশবক্সে পর্যাপ্ত ব্যালেন্স নেই (${account.accountName}: ${account.currentBalance || 0}) — Insufficient balance`);
  }
};

// Access to a cash document (transfer / deposit / withdrawal): the same ONE visibility rule as the
// lists - own company, and a Manager only documents of their warehouse.
const assertDocTenant = (req, doc, fields = ["warehouseId"]) => {
  assertOwned(doc, "Cash");
  const role = roleOf(req.user);
  if (role === "super") return;
  if (String(doc.adminId || "") !== String(companyOf(req) || "")) {
    throw new apiError(403, "এই রেকর্ডে আপনার অ্যাক্সেস নেই (Access denied)");
  }
  if (role === "manager" && !fields.some((f) => String(doc[f] || "") === String(warehouseOf(req)))) {
    throw new apiError(403, "এই রেকর্ডে আপনার অ্যাক্সেস নেই (Access denied)");
  }
};

// createdBy on cash documents/accounts is stored as the creator's user id (needed for scoping).
// Resolve it to a readable name for list responses so the UI never shows a raw ObjectId.
const withCreatorNames = async (docs) => {
  const plain = docs.map((d) => (d.toObject ? d.toObject() : { ...d }));
  const ids = [...new Set(plain.map((d) => String(d.createdBy || "")).filter((v) => /^[0-9a-fA-F]{24}$/.test(v)))];
  if (ids.length === 0) return plain;
  const users = await User.find({ _id: { $in: ids } }).select("name").lean();
  const names = new Map(users.map((u) => [String(u._id), u.name]));
  return plain.map((d) => {
    const n = names.get(String(d.createdBy));
    return n ? { ...d, createdBy: n } : d;
  });
};

// Resolve a mixed list of creator values (ObjectId / id string / already a name) to user names.
const isUserId = (v) => /^[0-9a-fA-F]{24}$/.test(String(v || ""));
const resolveUserNames = async (values) => {
  const ids = [...new Set(values.map((v) => String(v?._id || v || "")).filter(isUserId))];
  if (ids.length === 0) return new Map();
  const users = await User.find({ _id: { $in: ids } }).select("name username").lean();
  return new Map(users.map((u) => [String(u._id), u.name || u.username || ""]));
};

// Next free sequential code (e.g. DP0007). Codes are globally unique, so derive from the highest
// existing number - a document count collides as soon as one record has been deleted.
const nextCode = async (Model, field, prefix) => {
  const rows = await Model.find({ [field]: new RegExp(`^${prefix}\\d+$`) }).select(field).lean();
  const max = rows.reduce((m, r) => Math.max(m, parseInt(String(r[field]).slice(prefix.length), 10) || 0), 0);
  return `${prefix}${String(max + 1).padStart(4, "0")}`;
};

// ==========================================
// 1. ACCOUNTS CRUD & ACCOUNT BOOK
// ==========================================

// GET /api/v1/accounts
export const getAllAccounts = asyncHandler(async (req, res) => {
  // Cashboxes are NOT separated by business (Poultry / Medicine): the topbar business and any
  // ?businessType= are ignored - every cashbox of the user's scope is listed.
  const { search, status, warehouseId: queryWarehouseId } = req.query;
  const filter = {};
  const extra = [];

  // ?warehouseId= -> the cashboxes usable by that warehouse: the ones bound to it PLUS the
  // company-wide ones (no warehouse) of the same company.
  if (queryWarehouseId && mongoose.Types.ObjectId.isValid(queryWarehouseId)) {
    const whId = new mongoose.Types.ObjectId(String(queryWarehouseId));
    const wh = await Warehouse.findById(whId).select("adminId").lean();
    const companyWide = { $or: [{ warehouseId: null }, { warehouseId: { $exists: false } }] };
    extra.push({
      $or: [
        { warehouseId: whId },
        wh?.adminId ? { $and: [companyWide, { adminId: wh.adminId }] } : companyWide,
      ],
    });
  }

  if (status && status !== "all") {
    filter.status = status;
  }

  if (search) {
    const regex = new RegExp(escapeRegex(search.trim()), "i");
    filter.$or = [
      { accountNumber: regex },
      { accountName: regex },
      { parentAccountName: regex },
      { createdBy: regex },
    ];
  }

  // Admin: whole company. Manager: own-warehouse cashboxes + company-wide cashboxes
  const finalFilter = scoped(req, extra.length ? { $and: [filter, ...extra] } : filter, ACCOUNT_SCOPE);

  const accounts = await Account.find(finalFilter).sort({ createdAt: -1 });

  return res
    .status(200)
    .json(new apiResponse(200, "Accounts fetched successfully", await withAccountMeta(req, accounts)));
});

// GET /api/v1/accounts/next-number
export const getNextAccountNumber = asyncHandler(async (req, res) => {
  // accountNumber is globally unique (all companies), so derive the next free number from
  // the highest existing ACxxxx instead of a count (counts collide after deletions).
  const existing = await Account.find({ accountNumber: /^AC\d+$/ }).select("accountNumber").lean();
  const maxNum = existing.reduce((m, a) => Math.max(m, parseInt(a.accountNumber.slice(2), 10) || 0), 0);
  const suggestedNumber = `AC${String(maxNum + 1).padStart(4, "0")}`;
  return res
    .status(200)
    .json(new apiResponse(200, "Next account number", { accountNumber: suggestedNumber }));
});

// GET /api/v1/accounts/:id
export const getAccountById = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const account = await Account.findOne(scoped(req, { _id: id }, ACCOUNT_SCOPE));
  if (!account) {
    throw new apiError(404, "Account not found");
  }
  const [withMeta] = await withAccountMeta(req, [account]);
  return res
    .status(200)
    .json(new apiResponse(200, "Account fetched successfully", withMeta));
});

// POST /api/v1/accounts
export const createAccount = asyncHandler(async (req, res) => {
  const {
    accountNumber,
    accountName,
    accountType = "Cash",
    parentAccountId,
    openingBalance = 0,
    note = "",
    status = "Active",
    warehouseId = null,
    warehouseName = "",
    adminId: bodyAdminId = null,
  } = req.body;

  if (!accountNumber || !accountName) {
    throw new apiError(400, "Account Number and Account Name are required");
  }

  // Warehouse binding (ONE ownership rule, utils/access.js):
  //  - Manager  -> ALWAYS their own warehouse
  //  - Admin / Super Admin -> the selected warehouse (its company owns the cashbox); blank -> a
  //    company-wide cashbox of the user's company (Super Admin: the chosen company)
  let resolvedWarehouseId = null;
  let resolvedWarehouseName = "";
  let ownerAdminId = null;
  if (warehouseOf(req) || mongoose.Types.ObjectId.isValid(warehouseId)) {
    const owner = await resolveOwner(req, warehouseId);
    resolvedWarehouseId = owner.warehouseId;
    resolvedWarehouseName = owner.warehouseName || (warehouseName || "").trim();
    ownerAdminId = owner.adminId;
  } else {
    ownerAdminId = await resolveCompany(req, { adminId: bodyAdminId });
    // A company with exactly ONE warehouse: the cashbox belongs to it
    const only = await Warehouse.find({ adminId: ownerAdminId }).select("_id name").limit(2).lean();
    if (only.length === 1) {
      resolvedWarehouseId = only[0]._id;
      resolvedWarehouseName = only[0].name || "";
    }
  }

  const existing = await Account.findOne({
    accountNumber: accountNumber.trim(),
  });
  if (existing) {
    throw new apiError(400, "An account with this Account Number already exists");
  }

  let parentAccountName = "";
  if (parentAccountId) {
    const parent = await Account.findById(parentAccountId);
    if (parent) {
      parentAccountName = parent.accountName;
    }
  }

  const opening = Number(openingBalance) || 0;
  // Cashboxes are shared by both businesses: always saved as "both"
  const normalizedBusinessType = "both";

  const newAccount = await Account.create(withCompany(req, ownerAdminId, {
    accountNumber: accountNumber.trim(),
    accountName: accountName.trim(),
    accountType,
    parentAccountId: parentAccountId || null,
    parentAccountName,
    openingBalance: opening,
    currentBalance: opening,
    note: note.trim(),
    businessType: normalizedBusinessType,
    status,
    warehouseId: resolvedWarehouseId || null,
    warehouseName: resolvedWarehouseName,
  }));

  return res
    .status(201)
    .json(new apiResponse(201, "Account created successfully", newAccount));
});

// PUT /api/v1/accounts/:id
export const updateAccount = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const {
    accountNumber,
    accountName,
    accountType,
    parentAccountId,
    openingBalance,
    note,
    status,
    warehouseId,
  } = req.body;

  const account = await Account.findOne(scoped(req, { _id: id }, ACCOUNT_SCOPE));
  if (!account) {
    throw new apiError(404, "Account not found");
  }
  // Manager: only their own warehouse's cashbox; company-wide cashbox -> Admin / Super Admin only
  assertAccountAccess(req, account, { manage: true });
  const editBefore = editSnapshot(account); // Edit History: state before this edit

  // Admin / Super Admin may (re)bind the cashbox to another warehouse OF THE SAME COMPANY or make it
  // company-wide; managers cannot move it
  if (warehouseId !== undefined && roleOf(req.user) !== "manager") {
    if (warehouseId && mongoose.Types.ObjectId.isValid(warehouseId)) {
      const owner = await resolveOwner(req, warehouseId);
      if (account.adminId && String(owner.adminId) !== String(account.adminId)) {
        throw new apiError(400, "ক্যাশবক্স অন্য কোম্পানির গুদামে সরানো যাবে না। (A cashbox cannot move to another company.)");
      }
      account.warehouseId = owner.warehouseId;
      account.warehouseName = owner.warehouseName;
    } else {
      account.warehouseId = null;
      account.warehouseName = "";
    }
  }

  if (accountNumber && accountNumber.trim() !== account.accountNumber) {
    const duplicate = await Account.findOne({
      accountNumber: accountNumber.trim(),
      _id: { $ne: id },
    });
    if (duplicate) {
      throw new apiError(400, "Account Number already in use by another account");
    }
    account.accountNumber = accountNumber.trim();
  }

  if (accountName) account.accountName = accountName.trim();
  if (accountType) account.accountType = accountType;
  if (note !== undefined) account.note = note.trim();
  // Cashboxes are shared by both businesses (an older single-business cashbox is healed on edit)
  account.businessType = "both";
  if (status) account.status = status;

  if (parentAccountId !== undefined) {
    if (parentAccountId) {
      const parent = await Account.findById(parentAccountId);
      account.parentAccountId = parent ? parent._id : null;
      account.parentAccountName = parent ? parent.accountName : "";
    } else {
      account.parentAccountId = null;
      account.parentAccountName = "";
    }
  }

  if (openingBalance !== undefined) {
    const newOpening = Number(openingBalance) || 0;
    const diff = newOpening - account.openingBalance;
    account.openingBalance = newOpening;
    account.currentBalance = account.currentBalance + diff;
  }

  await account.save();
  await logEdit(req, "Cashbox / Account", editBefore, account, {
    amountBefore: editBefore.currentBalance,
    amountAfter: account.currentBalance,
  });

  return res
    .status(200)
    .json(new apiResponse(200, "Account updated successfully", account));
});

// DELETE /api/v1/accounts/:id
export const deleteAccount = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const account = await Account.findOne(scoped(req, { _id: id }, ACCOUNT_SCOPE));
  if (!account) {
    throw new apiError(404, "Account not found");
  }
  // Manager: only their own warehouse's cashbox; company-wide cashbox -> Admin / Super Admin only
  assertAccountAccess(req, account, { manage: true });

  // 1. Protect default Main Cash account from deletion
  const accNum = account.accountNumber?.toUpperCase();
  const accName = account.accountName?.toLowerCase() || "";
  if (
    accNum === "AC0001" ||
    accNum === "SAFAYET-01" ||
    accName.includes("safayet") ||
    accName.includes("main cash") ||
    accName.includes("মেইন ক্যাশ")
  ) {
    throw new apiError(400, "Cannot delete default Main Cash account (মেইন ক্যাশ একাউন্ট ডিলিট করা সম্ভব নয়)");
  }

  // 2. Guard against deleting an account with an active/non-zero balance
  if (account.currentBalance !== 0) {
    throw new apiError(
      400,
      `Cannot delete account with an active balance of ৳ ${Number(account.currentBalance).toLocaleString()}. Please transfer or withdraw funds first.`
    );
  }

  // 3. Guard against deleting an account that has existing transaction records
  const transferCount = await MoneyTransfer.countDocuments({
    $or: [{ debitAccountId: id }, { creditAccountId: id }],
  });
  if (transferCount > 0) {
    throw new apiError(400, "Cannot delete account because it has money transfer records");
  }

  const depositCount = await MoneyDeposit.countDocuments({
    $or: [{ debitAccountId: id }, { creditAccountId: id }],
  });
  if (depositCount > 0) {
    throw new apiError(400, "Cannot delete account because it has money deposit records");
  }

  const saleCount = await Sale.countDocuments({ "payments.accountId": id });
  if (saleCount > 0) {
    throw new apiError(400, "Cannot delete account because it has sales payment records");
  }

  const purCount = await Purchase.countDocuments({ "payments.accountId": id });
  if (purCount > 0) {
    throw new apiError(400, "Cannot delete account because it has purchase payment records");
  }

  const expCount = await Expense.countDocuments({ accountId: id });
  if (expCount > 0) {
    throw new apiError(400, "Cannot delete account because it has expense records");
  }

  const ppCount = await PartyPayment.countDocuments({ accountId: id });
  if (ppCount > 0) {
    throw new apiError(400, "Cannot delete account because it has party payment records");
  }

  await logDeletion(req, "Account", account);
  await Account.findByIdAndDelete(id);

  return res
    .status(200)
    .json(new apiResponse(200, "Account deleted successfully", null));
});

// GET /api/v1/accounts/:id/book
export const getAccountBook = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const account = await Account.findOne(scoped(req, { _id: id }, ACCOUNT_SCOPE));
  if (!account) {
    throw new apiError(404, "Account not found");
  }

  const entries = [];
  // Documents of this cashbox the user may see (same rule as every list; Move Money: either side)
  const scopedFilter = (base) => scoped(req, base);
  const scopedTransferFilter = (base) => scoped(req, base, { fields: TRANSFER_FIELDS });

  // 1. Initial Opening Balance - only when the cash box was actually opened with money.
  // (An account opened with 0 used to get a pointless "Opening 0" row.)
  if (Math.abs(Number(account.openingBalance) || 0) >= 0.005) entries.push({
    date: account.createdAt || new Date(),
    type: "Opening Balance",
    category: "Initial",
    code: account.accountNumber,
    description: "Opening Account Balance",
    debit: 0,
    credit: account.openingBalance || 0,
    rawAmount: account.openingBalance || 0,
    note: account.note || "Initial Balance",
    creatorId: account.createdBy || null,
    createdAt: account.createdAt || null,
  });

  // 2. Sales Payments (Inflow / Credit)
  const sales = await Sale.find(scopedFilter({
    $or: [{ "payments.accountId": id }, { "payments.accountName": account.accountName }],
  })).select("salesCode salesDate customerName payments createdBy createdAt");

  for (const s of sales) {
    for (const p of s.payments || []) {
      const isMatched =
        (p.accountId && p.accountId.toString() === id.toString()) ||
        (!p.accountId && p.accountName === account.accountName);

      if (isMatched) {
        entries.push({
          date: p.paymentDate || s.salesDate,
          type: "Sales Payment",
          category: "Sales",
          code: p.paymentCode || s.salesCode,
          description: `Sale to ${s.customerName || "Customer"}`,
          method: p.paymentTypeName || p.paymentType || "Cash",
          partyName: s.customerName || "Customer",
          partyRole: "Customer",
          flow: "Received from",
          reference: s.salesCode,
          creatorId: p.createdBy || s.createdBy || null,
          createdAt: p.createdAt || s.createdAt || null,
          debit: 0,
          credit: Number(p.amount) || 0,
          rawAmount: Number(p.amount) || 0,
          note: p.note || `Memo: ${s.salesCode}`,
        });
      }
    }
  }

  // 3. Purchase Payments (Outflow / Debit)
  const purchases = await Purchase.find(scopedFilter({
    $or: [{ "payments.accountId": id }, { "payments.accountName": account.accountName }],
  })).select("purchaseCode purchaseDate supplierName payments createdBy createdAt");

  for (const pr of purchases) {
    for (const p of pr.payments || []) {
      const isMatched =
        (p.accountId && p.accountId.toString() === id.toString()) ||
        (!p.accountId && p.accountName === account.accountName);

      if (isMatched) {
        entries.push({
          date: p.paymentDate || pr.purchaseDate,
          type: "Purchase Payment",
          category: "Purchase",
          code: p.paymentCode || pr.purchaseCode,
          description: `Purchase from ${pr.supplierName || "Supplier"}`,
          method: p.paymentTypeName || "Cash",
          partyName: pr.supplierName || "Supplier",
          partyRole: "Supplier",
          flow: "Paid to",
          reference: pr.purchaseCode,
          creatorId: p.createdBy || pr.createdBy || null,
          createdAt: p.createdAt || pr.createdAt || null,
          debit: Number(p.amount) || 0,
          credit: 0,
          rawAmount: -Number(p.amount) || 0,
          note: p.note || `PO: ${pr.purchaseCode}`,
        });
      }
    }
  }

  // 4. Party Payments (Due Receive -> Inflow, Due Pay -> Outflow)
  // Avoid duplicating payments already captured in Sales and Purchases
  const recordedCodes = new Set(entries.map((e) => e.code).filter(Boolean));
  const recordedPartyPaymentIds = new Set();
  for (const s of sales) {
    for (const p of s.payments || []) {
      if (p.partyPaymentId) recordedPartyPaymentIds.add(p.partyPaymentId.toString());
    }
  }
  for (const pr of purchases) {
    for (const p of pr.payments || []) {
      if (p.partyPaymentId) recordedPartyPaymentIds.add(p.partyPaymentId.toString());
    }
  }

  const partyPayments = await PartyPayment.find(scopedFilter({
    $or: [{ accountId: id }, { accountName: account.accountName }],
  }));

  for (const pp of partyPayments) {
    if (
      (pp.paymentCode && recordedCodes.has(pp.paymentCode)) ||
      recordedPartyPaymentIds.has(pp._id.toString()) ||
      (pp.referenceInvoiceNo && recordedCodes.has(pp.referenceInvoiceNo))
    ) {
      continue;
    }

    if (pp.paymentCategory === "Discount") continue; // Overall Discount never moves cash
    const isIn = pp.direction === "In";
    const isAdv = pp.referenceInvoiceNo?.startsWith("ADV") || pp.paymentCategory === "AdvancePayment";
    const isSupplier = pp.partyType === "Supplier";
    // Exact nature of the movement (the old label called every inflow a "Customer Due Receive")
    let ppType;
    if (isAdv) ppType = "Customer Advance";
    else if (pp.paymentCategory === "BalanceAdd") ppType = isSupplier ? "Supplier Advance Paid" : "Customer Balance Add";
    else if (pp.paymentCategory === "BalanceWithdraw") ppType = isSupplier ? "Supplier Advance Refund" : "Customer Balance Withdraw";
    else if (pp.paymentCategory === "ReturnDuePayment") ppType = isSupplier ? "Purchase Return Refund" : "Sales Return Refund";
    else if (isSupplier) ppType = isIn ? "Received From Supplier" : "Supplier Due Payment";
    else ppType = isIn ? "Customer Due Receive" : "Customer Refund";
    entries.push({
      date: pp.paymentDate,
      type: ppType,
      category: isAdv ? "Advance" : "Party Due",
      code: isAdv ? pp.referenceInvoiceNo || pp.paymentCode : pp.paymentCode,
      method: pp.paymentTypeName || "Cash",
      partyName: pp.partyName || "",
      partyRole: pp.partyType || "",
      flow: isIn ? "Received from" : "Paid to",
      reference: pp.referenceInvoiceNo || "",
      creatorId: pp.createdBy || null,
      createdAt: pp.createdAt || null,
      description: isAdv ? `Advance from ${pp.partyName}` : `${isIn ? "Received from" : "Paid to"} ${pp.partyName}`,
      debit: isIn ? 0 : Number(pp.amount) || 0,
      credit: isIn ? Number(pp.amount) || 0 : 0,
      rawAmount: isIn ? Number(pp.amount) || 0 : -Number(pp.amount) || 0,
      note: pp.note || (pp.referenceInvoiceNo ? `Ref: ${pp.referenceInvoiceNo}` : "-"),
    });
  }

  // 5. Expenses (Outflow / Debit)
  const expenses = await Expense.find(scopedFilter({
    $or: [{ accountId: id }, { accountName: account.accountName }],
  }));

  for (const exp of expenses) {
    // Vehicle rent paid for a sales memo: show the customer (name + code) and the invoice
    const fareWho = exp.saleId
      ? `${exp.customerName || "Customer"}${exp.customerCode ? ` (${exp.customerCode})` : ""}`
      : "";
    entries.push({
      date: exp.expenseDate,
      type: exp.saleId ? "Vehicle Rent (গাড়ি ভাড়া)" : "Expense Payment",
      category: "Expense",
      code: exp.expenseCode,
      description: exp.saleId
        ? `Vehicle Rent paid for ${fareWho} - Invoice ${exp.salesCode || "-"}`
        : `Expense: ${exp.categoryName || "General"}`,
      method: exp.paymentTypeName || "Cash",
      partyName: exp.saleId ? fareWho : exp.expenseFor || exp.categoryName || "General Expense",
      partyRole: exp.saleId ? "Customer (vehicle rent)" : "Expense",
      flow: "Paid to",
      reference: exp.salesCode || exp.referenceNo || "",
      creatorId: exp.createdBy || null,
      createdAt: exp.createdAt || null,
      debit: Number(exp.amount) || 0,
      credit: 0,
      rawAmount: -Number(exp.amount) || 0,
      note: exp.note || (exp.expenseFor ? `For: ${exp.expenseFor}` : "-"),
      customerName: exp.customerName || "",
      customerCode: exp.customerCode || "",
      salesCode: exp.salesCode || "",
    });
  }

  // 6. Money Transfers
  const transfers = await MoneyTransfer.find(scopedTransferFilter({
    $or: [{ debitAccountId: id }, { creditAccountId: id }],
  }));

  for (const mt of transfers) {
    const isDebit = mt.debitAccountId.toString() === id.toString();
    entries.push({
      date: mt.transferDate,
      type: isDebit ? "Money Transfer Out" : "Money Transfer In",
      category: "Transfer",
      code: mt.transferCode,
      description: isDebit
        ? `Transfer to ${mt.creditAccountName}`
        : `Transfer from ${mt.debitAccountName}`,
      method: "Move Money",
      partyName: isDebit
        ? `${mt.creditAccountName || ""}${mt.toWarehouseName ? ` (${mt.toWarehouseName})` : ""}`
        : `${mt.debitAccountName || ""}${mt.fromWarehouseName ? ` (${mt.fromWarehouseName})` : ""}`,
      partyRole: "Cash Box",
      flow: isDebit ? "Sent to" : "Received from",
      reference: mt.referenceNo || "",
      creatorId: mt.createdBy || null,
      createdAt: mt.createdAt || null,
      debit: isDebit ? Number(mt.amount) || 0 : 0,
      credit: isDebit ? 0 : Number(mt.amount) || 0,
      rawAmount: isDebit ? -Number(mt.amount) || 0 : Number(mt.amount) || 0,
      note: mt.note || (mt.referenceNo ? `Ref: ${mt.referenceNo}` : "-"),
    });
  }

  // 7. Money Deposits
  const deposits = await MoneyDeposit.find(scopedFilter({
    $or: [{ creditAccountId: id }, { debitAccountId: id }],
  }));

  for (const dp of deposits) {
    const isCredit = dp.creditAccountId.toString() === id.toString();
    entries.push({
      date: dp.depositDate,
      type: isCredit ? "Deposit In" : "Deposit Out (Source)",
      category: "Deposit",
      code: dp.depositCode,
      description: isCredit
        ? `Deposit received ${dp.sourceName ? `from ${dp.sourceName}` : dp.debitAccountName ? `from ${dp.debitAccountName}` : ""}`
        : `Deposit sent to ${dp.creditAccountName}`,
      method: dp.paymentType || "Cash",
      partyName: isCredit ? dp.sourceName || dp.debitAccountName || "" : dp.creditAccountName || "",
      partyRole: isCredit ? "Source" : "Cash Box",
      flow: isCredit ? "Received from" : "Sent to",
      reference: dp.referenceNo || "",
      creatorId: dp.createdBy || null,
      createdAt: dp.createdAt || null,
      debit: isCredit ? 0 : Number(dp.amount) || 0,
      credit: isCredit ? Number(dp.amount) || 0 : 0,
      rawAmount: isCredit ? Number(dp.amount) || 0 : -Number(dp.amount) || 0,
      note: dp.note || (dp.referenceNo ? `Ref: ${dp.referenceNo}` : "-"),
    });
  }

  // 8. Money Withdrawals (Outflow / Debit)
  const withdrawals = await MoneyWithdrawal.find(scopedFilter({
    $or: [{ accountId: id }, { accountName: account.accountName }],
  }));

  for (const wd of withdrawals) {
    entries.push({
      date: wd.withdrawalDate,
      type: "Cash Withdrawal",
      category: "Withdrawal",
      code: wd.withdrawalCode,
      description: `Cash Withdrawal (${wd.purpose || "Owner Drawings"})`,
      method: wd.paymentType || "Cash",
      partyName: wd.recipientName || wd.purpose || "Owner Drawings",
      partyRole: "Recipient",
      flow: "Given to",
      reference: wd.referenceNo || "",
      creatorId: wd.createdBy || null,
      createdAt: wd.createdAt || null,
      debit: Number(wd.amount) || 0,
      credit: 0,
      rawAmount: -Number(wd.amount) || 0,
      note: wd.note || (wd.referenceNo ? `Ref: ${wd.referenceNo}` : "-"),
    });
  }

  // Sort chronological
  entries.sort((a, b) => new Date(a.date) - new Date(b.date));

  // Who recorded each movement ("paid by" / "received by")
  const creatorNames = await resolveUserNames(entries.map((e) => e.creatorId));
  for (const e of entries) {
    e.createdByName = creatorNames.get(String(e.creatorId || "")) || (isUserId(e.creatorId) ? "" : String(e.creatorId || ""));
    delete e.creatorId;
  }

  // Compute running balance
  let running = 0;
  const ledger = entries.map((item, idx) => {
    if (idx === 0) {
      running = item.rawAmount;
    } else {
      running += item.rawAmount;
    }
    return {
      ...item,
      runningBalance: running,
      balance: running,
    };
  });

  // Sync account doc currentBalance with computed running ledger balance
  if (account.currentBalance !== running) {
    account.currentBalance = running;
    await Account.findByIdAndUpdate(id, { currentBalance: running });
  }

  return res.status(200).json(
    new apiResponse(200, "Account Book statement fetched successfully", {
      account,
      ledger,
      currentBalance: running,
    })
  );
});

// ==========================================
// 2. MONEY TRANSFERS
// ==========================================

// GET /api/v1/accounts/transfers
export const getAllTransfers = asyncHandler(async (req, res) => {
  const { transferDate, debitAccountId, creditAccountId, createdBy, search, warehouseId } = req.query;
  const filter = {};


  if (transferDate) {
    filter.transferDate = { $gte: bdStartOfDay(transferDate), $lte: bdEndOfDay(transferDate) };
  }

  if (debitAccountId && debitAccountId !== "all") {
    filter.debitAccountId = debitAccountId;
  }

  if (creditAccountId && creditAccountId !== "all") {
    filter.creditAccountId = creditAccountId;
  }

  if (createdBy && createdBy !== "all") {
    filter.createdBy = createdBy;
  }

  if (search) {
    const regex = new RegExp(escapeRegex(search.trim()), "i");
    filter.$or = [
      { transferCode: regex },
      { referenceNo: regex },
      { debitAccountName: regex },
      { creditAccountName: regex },
    ];
  }

  // ONE visibility rule on either side of the move (Admin / Super Admin: optional ?warehouseId=)
  const finalFilter = scoped(req, filter, { warehouseId, fields: TRANSFER_FIELDS });

  const transfers = await MoneyTransfer.find(finalFilter).sort({ transferDate: -1, createdAt: -1 });

  return res
    .status(200)
    .json(new apiResponse(200, "Transfers fetched successfully", await withCreatorNames(transfers)));
});

// GET /api/v1/accounts/transfers/next-code
export const getNextTransferCode = asyncHandler(async (req, res) => {
  const code = await nextCode(MoneyTransfer, "transferCode", "MT");
  return res
    .status(200)
    .json(new apiResponse(200, "Next transfer code", { transferCode: code }));
});

// POST /api/v1/accounts/transfers
export const createTransfer = asyncHandler(async (req, res) => {
  const {
    transferCode,
    transferDate = new Date(),
    debitAccountId,
    creditAccountId,
    amount,
    referenceNo = "",
    note = "",
    fromWarehouseId = null,
    fromWarehouseName = "",
    toWarehouseId = null,
    toWarehouseName = "",
  } = req.body;

  if (!debitAccountId || !creditAccountId || !amount) {
    throw new apiError(400, "Debit Account, Credit Account, and Amount are required");
  }

  if (debitAccountId === creditAccountId) {
    throw new apiError(400, "Debit Account and Credit Account cannot be the same");
  }

  const transferAmt = Number(amount);
  if (isNaN(transferAmt) || transferAmt <= 0) {
    throw new apiError(400, "Transfer amount must be a positive number");
  }

  const debitAcc = await Account.findOne(scoped(req, { _id: debitAccountId }, ACCOUNT_SCOPE));
  if (!debitAcc) {
    throw new apiError(404, "Debit account not found");
  }

  const creditAcc = await Account.findById(creditAccountId);
  if (!creditAcc) {
    throw new apiError(404, "Credit account not found");
  }

  // Move Money is strictly Warehouse -> Warehouse
  // Company-wide cashboxes (no warehouse) may move money to/from any cashbox; two cashboxes of the
  // SAME warehouse cannot be used for a warehouse-to-warehouse move.
  if (debitAcc.warehouseId && creditAcc.warehouseId && String(debitAcc.warehouseId) === String(creditAcc.warehouseId)) {
    throw new apiError(400, "একই ওয়্যারহাউসের মধ্যে Move Money করা যাবে না — দুটি ভিন্ন ওয়্যারহাউস নির্বাচন করুন");
  }
  assertAccountAccess(req, debitAcc);
  assertAccountAccess(req, creditAcc, { otherWarehouse: true });
  assertSufficientBalance(debitAcc, transferAmt);
  // Source side = the user's warehouse rule; destination = a warehouse of the SAME company
  const fromOwner = await cashOwner(req, debitAcc, fromWarehouseId);
  const toSide = await transferTarget(creditAcc, toWarehouseId, fromOwner.adminId);
  if (String(fromOwner.warehouseId) === String(toSide.warehouseId)) {
    throw new apiError(400, "একই ওয়্যারহাউসের মধ্যে Move Money করা যাবে না — দুটি ভিন্ন ওয়্যারহাউস নির্বাচন করুন");
  }

  let code = transferCode;
  if (!code) {
    code = await nextCode(MoneyTransfer, "transferCode", "MT");
  }

  // Cash documents are business-neutral (Poultry / Medicine share every cashbox): always "both"
  const normalizedBusinessType = "both";

  const newTransfer = await MoneyTransfer.create(withCompany(req, fromOwner.adminId, {
    transferCode: code,
    transferDate: toBDDate(transferDate),
    debitAccountId,
    debitAccountName: debitAcc.accountName,
    creditAccountId,
    creditAccountName: creditAcc.accountName,
    amount: transferAmt,
    referenceNo,
    note,
    businessType: normalizedBusinessType,
    fromWarehouseId: fromOwner.warehouseId,
    fromWarehouseName: fromOwner.warehouseName || (fromWarehouseName || "").trim(),
    toWarehouseId: toSide.warehouseId,
    toWarehouseName: toSide.warehouseName || (toWarehouseName || "").trim(),
  }));

  // Atomically update account balances
  await Account.findByIdAndUpdate(debitAccountId, {
    $inc: { currentBalance: -transferAmt },
  });
  await Account.findByIdAndUpdate(creditAccountId, {
    $inc: { currentBalance: transferAmt },
  });

  return res
    .status(201)
    .json(new apiResponse(201, "Money transfer completed successfully", newTransfer));
});

// PUT /api/v1/accounts/transfers/:id
export const updateTransfer = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const {
    transferDate,
    debitAccountId,
    creditAccountId,
    amount,
    referenceNo,
    note,
  } = req.body;

  const transfer = await MoneyTransfer.findById(id);
  if (!transfer) {
    throw new apiError(404, "Transfer record not found");
  }
  assertDocTenant(req, transfer, TRANSFER_FIELDS);
  const editBefore = editSnapshot(transfer); // Edit History: state before this edit

  const oldDebitId = transfer.debitAccountId;
  const oldCreditId = transfer.creditAccountId;
  const oldAmount = transfer.amount;

  const newDebitId = debitAccountId || oldDebitId;
  const newCreditId = creditAccountId || oldCreditId;
  const newAmount = amount !== undefined ? Number(amount) : oldAmount;

  if (newDebitId.toString() === newCreditId.toString()) {
    throw new apiError(400, "Debit and Credit accounts cannot be the same");
  }

  const debitAcc = await Account.findById(newDebitId);
  const creditAcc = await Account.findById(newCreditId);
  if (!debitAcc || !creditAcc) {
    throw new apiError(404, "Target accounts not found");
  }
  // Company-wide cashboxes (no warehouse) may move money to/from any cashbox; two cashboxes of the
  // SAME warehouse cannot be used for a warehouse-to-warehouse move.
  if (debitAcc.warehouseId && creditAcc.warehouseId && String(debitAcc.warehouseId) === String(creditAcc.warehouseId)) {
    throw new apiError(400, "একই ওয়্যারহাউসের মধ্যে Move Money করা যাবে না");
  }
  assertAccountAccess(req, debitAcc);
  assertAccountAccess(req, creditAcc, { otherWarehouse: true });
  if (!(newAmount > 0)) throw new apiError(400, "Transfer amount must be a positive number");
  const fromOwner = await cashOwner(req, debitAcc, transfer.fromWarehouseId);
  if (String(fromOwner.adminId) !== String(transfer.adminId)) {
    throw new apiError(400, "অন্য কোম্পানির ক্যাশবক্স ব্যবহার করা যাবে না। (Another company's cashbox cannot be used.)");
  }
  const toSide = await transferTarget(creditAcc, transfer.toWarehouseId, fromOwner.adminId);
  if (String(fromOwner.warehouseId) === String(toSide.warehouseId)) {
    throw new apiError(400, "একই ওয়্যারহাউসের মধ্যে Move Money করা যাবে না");
  }
  {
    // Balance check on the (old-amount-reversed) source: only the increase over the old amount must be covered
    const alreadyTaken = String(newDebitId) === String(oldDebitId) ? oldAmount : 0;
    assertSufficientBalance({ ...debitAcc.toObject(), currentBalance: (debitAcc.currentBalance || 0) + alreadyTaken }, newAmount);
  }

  // Reverse old transaction balances
  await Account.findByIdAndUpdate(oldDebitId, { $inc: { currentBalance: oldAmount } });
  await Account.findByIdAndUpdate(oldCreditId, { $inc: { currentBalance: -oldAmount } });

  // Apply new balances
  await Account.findByIdAndUpdate(newDebitId, { $inc: { currentBalance: -newAmount } });
  await Account.findByIdAndUpdate(newCreditId, { $inc: { currentBalance: newAmount } });

  transfer.transferDate = toBDDateKeepTime(transferDate, transfer.transferDate);
  transfer.debitAccountId = newDebitId;
  transfer.debitAccountName = debitAcc.accountName;
  transfer.creditAccountId = newCreditId;
  transfer.creditAccountName = creditAcc.accountName;
  transfer.fromWarehouseId = fromOwner.warehouseId;
  transfer.fromWarehouseName = fromOwner.warehouseName || transfer.fromWarehouseName;
  transfer.toWarehouseId = toSide.warehouseId;
  transfer.toWarehouseName = toSide.warehouseName || transfer.toWarehouseName;
  transfer.amount = newAmount;
  if (referenceNo !== undefined) transfer.referenceNo = referenceNo;
  if (note !== undefined) transfer.note = note;
  transfer.businessType = "both"; // cash documents are business-neutral

  await transfer.save();
  await logEdit(req, "Money Transfer", editBefore, transfer);

  return res
    .status(200)
    .json(new apiResponse(200, "Money transfer updated successfully", transfer));
});

// DELETE /api/v1/accounts/transfers/:id
export const deleteTransfer = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const transfer = await MoneyTransfer.findById(id);
  if (!transfer) {
    throw new apiError(404, "Transfer record not found");
  }
  assertDocTenant(req, transfer, TRANSFER_FIELDS);

  // Reverse balances
  await Account.findByIdAndUpdate(transfer.debitAccountId, {
    $inc: { currentBalance: transfer.amount },
  });
  await Account.findByIdAndUpdate(transfer.creditAccountId, {
    $inc: { currentBalance: -transfer.amount },
  });

  await logDeletion(req, "Money Transfer", transfer);
  await MoneyTransfer.findByIdAndDelete(id);

  return res
    .status(200)
    .json(new apiResponse(200, "Money transfer deleted and balances restored", null));
});

// ==========================================
// 3. MONEY DEPOSITS
// ==========================================

// GET /api/v1/accounts/deposits
export const getAllDeposits = asyncHandler(async (req, res) => {
  const { depositDate, debitAccountId, creditAccountId, createdBy, search, warehouseId } = req.query;
  const filter = {};


  if (depositDate) {
    filter.depositDate = { $gte: bdStartOfDay(depositDate), $lte: bdEndOfDay(depositDate) };
  }

  if (debitAccountId && debitAccountId !== "all") {
    filter.debitAccountId = debitAccountId;
  }

  if (creditAccountId && creditAccountId !== "all") {
    filter.creditAccountId = creditAccountId;
  }

  if (createdBy && createdBy !== "all") {
    filter.createdBy = createdBy;
  }

  if (search) {
    const regex = new RegExp(escapeRegex(search.trim()), "i");
    filter.$or = [
      { depositCode: regex },
      { referenceNo: regex },
      { creditAccountName: regex },
      { debitAccountName: regex },
    ];
  }

  // ONE visibility rule (Admin / Super Admin: optional ?warehouseId=, Manager: own warehouse only)
  const finalFilter = scoped(req, filter, { warehouseId });

  const deposits = await MoneyDeposit.find(finalFilter).sort({ depositDate: -1, createdAt: -1 });

  return res
    .status(200)
    .json(new apiResponse(200, "Deposits fetched successfully", await withCreatorNames(deposits)));
});

// GET /api/v1/accounts/deposits/next-code
export const getNextDepositCode = asyncHandler(async (req, res) => {
  const code = await nextCode(MoneyDeposit, "depositCode", "DP");
  return res
    .status(200)
    .json(new apiResponse(200, "Next deposit code", { depositCode: code }));
});

// POST /api/v1/accounts/deposits
export const createDeposit = asyncHandler(async (req, res) => {
  const {
    depositCode,
    depositDate = new Date(),
    referenceNo = "",
    debitAccountId = null,
    creditAccountId,
    amount,
    note = "",
    sourceName = "",
    paymentType = "Cash",
    warehouseId = null,
    warehouseName = "",
  } = req.body;

  if (!creditAccountId || !amount) {
    throw new apiError(400, "Credit Account and Amount are required");
  }

  const depositAmt = Number(amount);
  if (isNaN(depositAmt) || depositAmt <= 0) {
    throw new apiError(400, "Deposit amount must be a positive number");
  }

  const creditAcc = await Account.findById(creditAccountId);
  if (!creditAcc) {
    throw new apiError(404, "Credit receiving account not found");
  }
  assertAccountAccess(req, creditAcc);
  // The deposit belongs to the receiving cashbox's warehouse (company-wide cashbox: the chosen one)
  const owner = await cashOwner(req, creditAcc, warehouseId);

  let debitAccountName = "";
  if (debitAccountId) {
    const debitAcc = await Account.findById(debitAccountId);
    if (debitAcc) {
      assertAccountAccess(req, debitAcc);
      if (String(debitAcc.adminId || "") !== String(owner.adminId)) {
        throw new apiError(400, "অন্য কোম্পানির ক্যাশবক্স ব্যবহার করা যাবে না। (Another company's cashbox cannot be used.)");
      }
      debitAccountName = debitAcc.accountName;
    }
  }

  let code = depositCode;
  if (!code) {
    code = await nextCode(MoneyDeposit, "depositCode", "DP");
  }

  // Cash documents are business-neutral (Poultry / Medicine share every cashbox): always "both"
  const normalizedBusinessType = "both";

  const newDeposit = await MoneyDeposit.create(withOwner(req, owner, {
    depositCode: code,
    depositDate: toBDDate(depositDate),
    referenceNo,
    debitAccountId: debitAccountId || null,
    debitAccountName,
    creditAccountId,
    creditAccountName: creditAcc.accountName,
    amount: depositAmt,
    note,
    businessType: normalizedBusinessType,
    sourceName: (sourceName || "").trim(),
    paymentType: (paymentType || "Cash").trim(),
    warehouseName: owner.warehouseName || (warehouseName || "").trim(),
  }));

  // Credit receiving account balance increases
  await Account.findByIdAndUpdate(creditAccountId, {
    $inc: { currentBalance: depositAmt },
  });

  // If a debit source account was specified, deduct from it
  if (debitAccountId) {
    await Account.findByIdAndUpdate(debitAccountId, {
      $inc: { currentBalance: -depositAmt },
    });
  }

  return res
    .status(201)
    .json(new apiResponse(201, "Money deposit created successfully", newDeposit));
});

// PUT /api/v1/accounts/deposits/:id
export const updateDeposit = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const {
    depositDate,
    referenceNo,
    debitAccountId,
    creditAccountId,
    amount,
    note,
  } = req.body;

  const deposit = await MoneyDeposit.findById(id);
  if (!deposit) {
    throw new apiError(404, "Deposit record not found");
  }
  assertDocTenant(req, deposit);
  const editBefore = editSnapshot(deposit); // Edit History: state before this edit

  const oldCreditId = deposit.creditAccountId;
  const oldDebitId = deposit.debitAccountId;
  const oldAmount = deposit.amount;

  const newCreditId = creditAccountId || oldCreditId;
  const newDebitId = debitAccountId !== undefined ? debitAccountId : oldDebitId;
  const newAmount = amount !== undefined ? Number(amount) : oldAmount;

  const creditAcc = await Account.findById(newCreditId);
  if (!creditAcc) {
    throw new apiError(404, "Credit receiving account not found");
  }
  assertAccountAccess(req, creditAcc);
  const depositOwner = await cashOwner(req, creditAcc, deposit.warehouseId);
  if (String(depositOwner.adminId) !== String(deposit.adminId)) {
    throw new apiError(400, "অন্য কোম্পানির ক্যাশবক্স ব্যবহার করা যাবে না। (Another company's cashbox cannot be used.)");
  }

  let debitAccountName = "";
  if (newDebitId) {
    const debitAcc = await Account.findById(newDebitId);
    if (debitAcc) {
      assertAccountAccess(req, debitAcc);
      debitAccountName = debitAcc.accountName;
    }
  }

  // Reverse old balances
  await Account.findByIdAndUpdate(oldCreditId, { $inc: { currentBalance: -oldAmount } });
  if (oldDebitId) {
    await Account.findByIdAndUpdate(oldDebitId, { $inc: { currentBalance: oldAmount } });
  }

  // Apply new balances
  await Account.findByIdAndUpdate(newCreditId, { $inc: { currentBalance: newAmount } });
  if (newDebitId) {
    await Account.findByIdAndUpdate(newDebitId, { $inc: { currentBalance: -newAmount } });
  }

  deposit.depositDate = toBDDateKeepTime(depositDate, deposit.depositDate);
  if (referenceNo !== undefined) deposit.referenceNo = referenceNo;
  deposit.creditAccountId = newCreditId;
  deposit.creditAccountName = creditAcc.accountName;
  deposit.debitAccountId = newDebitId || null;
  deposit.debitAccountName = debitAccountName;
  deposit.warehouseId = depositOwner.warehouseId;
  deposit.warehouseName = depositOwner.warehouseName;
  deposit.amount = newAmount;
  if (note !== undefined) deposit.note = note;
  deposit.businessType = "both"; // cash documents are business-neutral

  await deposit.save();
  await logEdit(req, "Money Deposit", editBefore, deposit);

  return res
    .status(200)
    .json(new apiResponse(200, "Money deposit updated successfully", deposit));
});

// DELETE /api/v1/accounts/deposits/:id
export const deleteDeposit = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const deposit = await MoneyDeposit.findById(id);
  if (!deposit) {
    throw new apiError(404, "Deposit record not found");
  }
  assertDocTenant(req, deposit);

  // Reverse balances
  await Account.findByIdAndUpdate(deposit.creditAccountId, {
    $inc: { currentBalance: -deposit.amount },
  });
  if (deposit.debitAccountId) {
    await Account.findByIdAndUpdate(deposit.debitAccountId, {
      $inc: { currentBalance: deposit.amount },
    });
  }

  await logDeletion(req, "Deposit", deposit);
  await MoneyDeposit.findByIdAndDelete(id);

  return res
    .status(200)
    .json(new apiResponse(200, "Deposit deleted and balance reversed", null));
});

// ==========================================
// 4. CASH TRANSACTIONS & LINK ACCOUNT
// ==========================================

// Internal settlements (return/advance adjustment, balance transfer) carry no real account:
// they change invoice dues but never move money in the cashbox.
const isNonCashSettlement = (p) =>
  !p.accountId && !p.accountName && /adjust|advance|transfer|return/i.test(`${p.paymentTypeName || ""} ${p.paymentType || ""}`);

// GET /api/v1/accounts/cash-transactions
export const getCashTransactions = asyncHandler(async (req, res) => {
  const { startDate, endDate, accountId, accountName, direction, search, warehouseId: queryWarehouseId } = req.query;

  const transactions = [];
  // ONE visibility rule for every source (company + warehouse; Admin / Super Admin may filter by
  // ?warehouseId=, a Manager always gets their own warehouse). Move Money: either side.
  const scopeFilter = visibilityFilter(req, { warehouseId: queryWarehouseId });
  const cashDocScope = scopeFilter;
  const transferScope = visibilityFilter(req, { warehouseId: queryWarehouseId, fields: TRANSFER_FIELDS });

  // 1. Sales Payments (Inflow)
  const sales = await Sale.find(scopeFilter).select(
    "salesCode salesDate createdBy createdAt customerName payments adminId"
  );
  for (const s of sales) {
    for (const p of s.payments || []) {
      if (isNonCashSettlement(p)) continue;
      transactions.push({
        _id: `sale_${s._id}_${p._id}`, adminId: s.adminId || null,
        sourceType: "Sale",
        sourceId: s._id,
        paymentId: p._id,
        date: p.paymentDate || s.salesDate,
        paymentCode: p.paymentCode || s.salesCode,
        paymentType: (p.paymentTypeName || "CASH").toUpperCase(),
        amount: Number(p.amount) || 0,
        paymentNote: p.note || (p.paymentTypeName ? `Paid By ${p.paymentTypeName}` : "Paid By Cash"),
        createdBy: p.createdBy || s.createdBy || null,
        createdAt: p.createdAt || s.createdAt || null, // Created at (when it was recorded)
        accountId: p.accountId || null,
        accountName: p.accountName || "",
        direction: "In",
        reference: s.salesCode,
        partyName: s.customerName || "Customer",
        partyType: "Customer",
        txType: "Sales Payment",
        flow: "Received from",
        counterparty: s.customerName || "Customer",
      });
    }
  }

  // 2. Purchases Payments (Outflow)
  const purchases = await Purchase.find(scopeFilter).select(
    "purchaseCode purchaseDate createdBy createdAt supplierName payments adminId"
  );
  for (const pr of purchases) {
    for (const p of pr.payments || []) {
      if (isNonCashSettlement(p)) continue;
      transactions.push({
        _id: `purchase_${pr._id}_${p._id}`, adminId: pr.adminId || null,
        sourceType: "Purchase",
        sourceId: pr._id,
        paymentId: p._id,
        date: p.paymentDate || pr.purchaseDate,
        paymentCode: p.paymentCode || pr.purchaseCode,
        paymentType: (p.paymentTypeName || "CASH").toUpperCase(),
        amount: Number(p.amount) || 0,
        paymentNote: p.note || (p.paymentTypeName ? `Paid By ${p.paymentTypeName}` : "Paid By Cash"),
        createdBy: p.createdBy || pr.createdBy || null,
        createdAt: p.createdAt || pr.createdAt || null, // Created at (when it was recorded)
        accountId: p.accountId || null,
        accountName: p.accountName || "",
        direction: "Out",
        reference: pr.purchaseCode,
        partyName: pr.supplierName || "Supplier",
        partyType: "Supplier",
        txType: "Purchase Payment",
        flow: "Paid to",
        counterparty: pr.supplierName || "Supplier",
      });
    }
  }

  // 3. Party Payments (Due Settlements & Advances)
  const recordedCashCodes = new Set(transactions.map((t) => t.paymentCode).filter(Boolean));
  const recordedPartyIds = new Set(transactions.map((t) => t.paymentId?.toString()).filter(Boolean));
  const partyPayments = await PartyPayment.find(scopeFilter);
  for (const pp of partyPayments) {
    if (pp.paymentCategory === "Discount") continue; // Overall Discount: no cash movement at all
    if (
      (pp.paymentCode && recordedCashCodes.has(pp.paymentCode)) ||
      recordedPartyIds.has(pp._id.toString())
    ) {
      continue;
    }
    transactions.push({
      _id: `party_${pp._id}`, adminId: pp.adminId || null,
      sourceType: "PartyPayment",
      sourceId: pp._id,
      paymentId: pp._id,
      date: pp.paymentDate,
      paymentCode: pp.paymentCode,
      paymentType: (pp.paymentTypeName || "CASH").toUpperCase(),
      amount: Number(pp.amount) || 0,
      paymentNote: pp.note || (pp.referenceInvoiceNo ? `Ref: ${pp.referenceInvoiceNo}` : "Due Payment"),
      createdBy: pp.createdBy || null,
      createdAt: pp.createdAt || null, // Created at (when it was recorded)
      txType:
        pp.paymentCategory === "BalanceAdd"
          ? `${pp.partyType} Balance Add`
          : pp.paymentCategory === "BalanceWithdraw"
            ? `${pp.partyType} Balance Withdraw`
            : pp.paymentCategory === "ReturnDuePayment"
              ? `${pp.partyType === "Supplier" ? "Purchase" : "Sales"} Return Refund`
              : pp.paymentCategory === "AdvancePayment"
                ? "Customer Advance"
                : pp.partyType === "Supplier"
                  ? pp.direction === "In" ? "Received From Supplier" : "Supplier Due Payment"
                  : pp.direction === "In" ? "Customer Due Receive" : "Customer Refund",
      flow: pp.direction === "In" ? "Received from" : "Paid to",
      counterparty: pp.partyName || "",
      accountId: pp.accountId || null,
      accountName: pp.accountName || "",
      direction: pp.direction,
      reference: pp.referenceInvoiceNo || pp.paymentCode,
      partyName: pp.partyName,
      partyType: pp.partyType,
    });
  }

  // 4. Expenses (Outflow)
  const expenses = await Expense.find(scopeFilter);
  for (const exp of expenses) {
    transactions.push({
      _id: `expense_${exp._id}`, adminId: exp.adminId || null,
      sourceType: "Expense",
      sourceId: exp._id,
      paymentId: exp._id,
      date: exp.expenseDate,
      paymentCode: exp.expenseCode,
      paymentType: (exp.paymentTypeName || "CASH").toUpperCase(),
      amount: Number(exp.amount) || 0,
      paymentNote: exp.note || (exp.expenseFor ? `For: ${exp.expenseFor}` : exp.categoryName),
      createdBy: exp.createdBy || null,
      createdAt: exp.createdAt || null, // Created at (when it was recorded)
      txType: exp.saleId ? "Vehicle Rent" : "Expense",
      flow: "Paid to",
      counterparty: exp.saleId
        ? `${exp.customerName || "Customer"}${exp.customerCode ? ` (${exp.customerCode})` : ""}`
        : exp.expenseFor || exp.categoryName || "General Expense",
      accountId: exp.accountId || null,
      accountName: exp.accountName || "",
      direction: "Out",
      // Vehicle rent of a sales memo: reference = invoice, party = customer name (code)
      reference: exp.saleId && exp.salesCode ? exp.salesCode : exp.expenseCode,
      partyName: exp.saleId
        ? `${exp.customerName || "Customer"}${exp.customerCode ? ` (${exp.customerCode})` : ""} - Vehicle Rent (গাড়ি ভাড়া)`
        : exp.categoryName || "General Expense",
      partyType: exp.saleId ? "Customer" : undefined,
    });
  }

  // 5. Money Deposits (Inflow into Credit Account)
  const deposits = await MoneyDeposit.find(cashDocScope);
  for (const dp of deposits) {
    transactions.push({
      _id: `deposit_${dp._id}`, adminId: dp.adminId || null,
      sourceType: "MoneyDeposit",
      sourceId: dp._id,
      paymentId: dp._id,
      date: dp.depositDate,
      paymentCode: dp.depositCode,
      paymentType: "DEPOSIT",
      txType: "Add Money (Deposit)",
      method: dp.paymentType || "Cash",
      flow: "Received from",
      counterparty: dp.sourceName || dp.debitAccountName || "",
      sourceName: dp.sourceName || dp.debitAccountName || "",
      warehouseId: dp.warehouseId || null,
      warehouseName: dp.warehouseName || "",
      amount: Number(dp.amount) || 0,
      paymentNote: dp.note || (dp.referenceNo ? `Ref: ${dp.referenceNo}` : "Money Deposit"),
      createdBy: dp.createdBy || "Administrator",
      createdAt: dp.createdAt || null, // Created at (when it was recorded)
      accountId: dp.creditAccountId || null,
      accountName: dp.creditAccountName || "",
      direction: "In",
      reference: dp.referenceNo || dp.depositCode,
      partyName: dp.debitAccountName ? `Deposit from ${dp.debitAccountName}` : "Money Deposit",
    });
  }

  // 6. Money Transfers (Outflow from Debit, Inflow to Credit)
  const transfers = await MoneyTransfer.find(transferScope);
  for (const tr of transfers) {
    transactions.push({
      _id: `transfer_out_${tr._id}`, adminId: tr.adminId || null,
      sourceType: "MoneyTransfer",
      sourceId: tr._id,
      paymentId: tr._id,
      date: tr.transferDate,
      paymentCode: tr.transferCode,
      paymentType: "TRANSFER",
      txType: "Move Money Out",
      method: "Move Money",
      flow: "Sent to",
      counterparty: `${tr.creditAccountName || ""}${tr.toWarehouseName ? ` (${tr.toWarehouseName})` : ""}`,
      fromWarehouseName: tr.fromWarehouseName || "",
      toWarehouseName: tr.toWarehouseName || "",
      warehouseId: tr.fromWarehouseId || null,
      warehouseName: tr.fromWarehouseName || "",
      amount: Number(tr.amount) || 0,
      paymentNote: tr.note || `Transfer to ${tr.creditAccountName}`,
      createdBy: tr.createdBy || "Administrator",
      createdAt: tr.createdAt || null, // Created at (when it was recorded)
      accountId: tr.debitAccountId || null,
      accountName: tr.debitAccountName || "",
      direction: "Out",
      reference: tr.referenceNo || tr.transferCode,
      partyName: `Transfer to ${tr.creditAccountName}`,
    });
    transactions.push({
      _id: `transfer_in_${tr._id}`, adminId: tr.adminId || null,
      sourceType: "MoneyTransfer",
      sourceId: tr._id,
      paymentId: tr._id,
      date: tr.transferDate,
      paymentCode: tr.transferCode,
      paymentType: "TRANSFER",
      txType: "Move Money In",
      method: "Move Money",
      flow: "Received from",
      counterparty: `${tr.debitAccountName || ""}${tr.fromWarehouseName ? ` (${tr.fromWarehouseName})` : ""}`,
      fromWarehouseName: tr.fromWarehouseName || "",
      toWarehouseName: tr.toWarehouseName || "",
      warehouseId: tr.toWarehouseId || null,
      warehouseName: tr.toWarehouseName || "",
      amount: Number(tr.amount) || 0,
      paymentNote: tr.note || `Transfer from ${tr.debitAccountName}`,
      createdBy: tr.createdBy || "Administrator",
      createdAt: tr.createdAt || null, // Created at (when it was recorded)
      accountId: tr.creditAccountId || null,
      accountName: tr.creditAccountName || "",
      direction: "In",
      reference: tr.referenceNo || tr.transferCode,
      partyName: `Transfer from ${tr.debitAccountName}`,
    });
  }

  // 7. Money Withdrawals (Outflow from Account)
  const withdrawals = await MoneyWithdrawal.find(cashDocScope);
  for (const wd of withdrawals) {
    transactions.push({
      _id: `withdrawal_${wd._id}`, adminId: wd.adminId || null,
      sourceType: "MoneyWithdrawal",
      sourceId: wd._id,
      paymentId: wd._id,
      date: wd.withdrawalDate,
      paymentCode: wd.withdrawalCode,
      paymentType: "WITHDRAWAL",
      txType: "Withdraw",
      method: wd.paymentType || "Cash",
      flow: "Given to",
      counterparty: wd.recipientName || wd.purpose || "Owner Drawings",
      recipientName: wd.recipientName || "",
      purpose: wd.purpose || "",
      warehouseId: wd.warehouseId || null,
      warehouseName: wd.warehouseName || "",
      amount: Number(wd.amount) || 0,
      paymentNote:
        wd.note ||
        (wd.referenceNo
          ? `Ref: ${wd.referenceNo}`
          : `Withdrawal: ${wd.purpose || "Owner Drawings"}`),
      createdBy: wd.createdBy || "Administrator",
      createdAt: wd.createdAt || null, // Created at (when it was recorded)
      accountId: wd.accountId || null,
      accountName: wd.accountName || "",
      direction: "Out",
      reference: wd.referenceNo || wd.withdrawalCode,
      partyName: wd.purpose || "Owner Drawings",
    });
  }

  // Every row: payment method + the real name of whoever recorded it (never a raw id / "Administrator")
  const txCreatorNames = await resolveUserNames(transactions.map((t) => t.createdBy));
  for (const t of transactions) {
    const raw = t.createdBy;
    t.createdBy = txCreatorNames.get(String(raw?._id || raw || "")) || (raw && !isUserId(raw) ? String(raw) : "Administrator");
    if (!t.method) t.method = t.paymentType ? String(t.paymentType).replace(/\b\w+/g, (w) => w[0] + w.slice(1).toLowerCase()) : "Cash";
    if (!t.txType) t.txType = t.sourceType;
    if (!t.flow) t.flow = t.direction === "In" ? "Received from" : "Paid to";
    if (t.counterparty === undefined) t.counterparty = t.partyName || "";
  }

  // Filters
  let filtered = transactions;

  if (startDate) {
    const s = bdStartOfDay(startDate);
    filtered = filtered.filter((t) => new Date(t.date) >= s);
  }

  if (endDate) {
    const e = bdEndOfDay(endDate);
    filtered = filtered.filter((t) => new Date(t.date) <= e);
  }

  if (direction && direction !== "all") {
    filtered = filtered.filter((t) => t.direction === direction);
  }

  if (accountId && accountId !== "all") {
    filtered = filtered.filter(
      (t) => t.accountId && t.accountId.toString() === accountId.toString()
    );
  }

  if (accountName && accountName !== "all") {
    filtered = filtered.filter((t) => t.accountName === accountName);
  }

  if (search) {
    const q = search.toLowerCase().trim();
    filtered = filtered.filter(
      (t) =>
        t.paymentCode?.toLowerCase().includes(q) ||
        t.accountName?.toLowerCase().includes(q) ||
        t.paymentNote?.toLowerCase().includes(q) ||
        t.partyName?.toLowerCase().includes(q) ||
        String(t.counterparty || "").toLowerCase().includes(q) ||
        String(t.txType || "").toLowerCase().includes(q)
    );
  }

  // Warehouse: every row inherits the warehouse of its cashbox account (unless it already has one).
  const accDocs = await Account.find(scoped(req, {}, ACCOUNT_SCOPE))
    .select("_id warehouseId warehouseName")
    .lean();
  const accWh = new Map(accDocs.map((a) => [String(a._id), a]));
  filtered.forEach((t) => {
    const a = t.accountId ? accWh.get(String(t.accountId)) : null;
    if (!t.warehouseId && a?.warehouseId) t.warehouseId = a.warehouseId;
    if (!t.warehouseName && a?.warehouseName) t.warehouseName = a.warehouseName;
  });

  // Move Money produces one row per side: only the side(s) in the effective warehouse are listed
  // (Manager: own warehouse; Admin / Super Admin: ?warehouseId= when given)
  const effectiveWh = warehouseOf(req) || (mongoose.Types.ObjectId.isValid(queryWarehouseId) ? queryWarehouseId : null);
  if (effectiveWh) {
    filtered = filtered.filter((t) => t.sourceType !== "MoneyTransfer" || String(t.warehouseId || "") === String(effectiveWh));
  }

  // Sort descending by date
  filtered.sort((a, b) => new Date(b.date) - new Date(a.date));

  return res
    .status(200)
    .json(new apiResponse(200, "Cash transactions fetched successfully", filtered));
});

// PATCH /api/v1/accounts/cash-transactions/link-account
export const linkAccountToTransaction = asyncHandler(async (req, res) => {
  let sourceType = req.body.sourceType || req.body.targetType || req.body.type;
  let sourceId = req.body.sourceId || req.body.id || req.body._id;
  let paymentId = req.body.paymentId || req.body.id || req.body._id;
  const accountId = req.body.accountId;
  let direction = req.body.direction || "In"; // "In" adds to account, "Out" deducts

  // Normalize sourceType if provided
  if (typeof sourceType === "string") {
    const s = sourceType.toLowerCase().trim();
    if (s.includes("sale")) sourceType = "Sale";
    else if (s.includes("purchase")) sourceType = "Purchase";
    else if (s.includes("party")) sourceType = "PartyPayment";
    else if (s.includes("expense")) sourceType = "Expense";
    else if (s.includes("deposit")) sourceType = "MoneyDeposit";
    else if (s.includes("transfer")) sourceType = "MoneyTransfer";
    else if (s.includes("advance")) sourceType = "CustomerAdvance";
  }

  // Defensive fallback: parse compound ID (e.g. sale_<id>_<paymentId>, party_<id>, transfer_out_<id>)
  const compoundCandidates = [req.body._id, req.body.id, req.body.sourceId, req.body.paymentId].filter(
    (c) => typeof c === "string" && c.includes("_")
  );

  if (compoundCandidates.length > 0) {
    const candidateId = compoundCandidates[0];
    const parts = candidateId.split("_");
    const prefix = (parts[0] || "").toLowerCase();

    if (!sourceType) {
      if (prefix === "sale") sourceType = "Sale";
      else if (prefix === "purchase") sourceType = "Purchase";
      else if (prefix === "party") sourceType = "PartyPayment";
      else if (prefix === "expense") sourceType = "Expense";
      else if (prefix === "deposit") sourceType = "MoneyDeposit";
      else if (prefix === "transfer") {
        sourceType = "MoneyTransfer";
        if (parts[1]?.toLowerCase() === "out") direction = "Out";
        else if (parts[1]?.toLowerCase() === "in") direction = "In";
      } else if (prefix === "advance") sourceType = "CustomerAdvance";
    }

    if (prefix === "transfer") {
      sourceId = parts[2] || parts[1];
      paymentId = parts[2] || parts[1];
    } else {
      sourceId = parts[1] || sourceId;
      if (parts[2]) paymentId = parts[2];
    }
  }

  // Automatic entity resolution fallback if sourceType is still not determined
  if (!sourceType && sourceId) {
    const cleanId = String(sourceId).replace(/^(sale|purchase|party|expense|deposit|transfer|advance)_/i, "");
    if (mongoose.Types.ObjectId.isValid(cleanId)) {
      if (await Sale.findById(cleanId)) {
        sourceType = "Sale";
        sourceId = cleanId;
      } else if (await Purchase.findById(cleanId)) {
        sourceType = "Purchase";
        sourceId = cleanId;
      } else if (await PartyPayment.findById(cleanId)) {
        sourceType = "PartyPayment";
        sourceId = cleanId;
      } else if (await Expense.findById(cleanId)) {
        sourceType = "Expense";
        sourceId = cleanId;
      } else if (await MoneyDeposit.findById(cleanId)) {
        sourceType = "MoneyDeposit";
        sourceId = cleanId;
      } else if (await MoneyTransfer.findById(cleanId)) {
        sourceType = "MoneyTransfer";
        sourceId = cleanId;
      } else if (await CustomerAdvance.findById(cleanId)) {
        sourceType = "CustomerAdvance";
        sourceId = cleanId;
      }
    }
  }

  if (!accountId) {
    throw new apiError(400, "Please select an Account to link (accountId is required)");
  }
  if (!sourceId) {
    throw new apiError(400, "Transaction record ID (sourceId) is required");
  }
  if (!sourceType) {
    throw new apiError(400, "Unable to determine transaction type (sourceType is required)");
  }

  const newAccount = await Account.findOne(scoped(req, { _id: accountId }, ACCOUNT_SCOPE));
  if (!newAccount) {
    throw new apiError(404, "Target account not found");
  }
  assertAccountAccess(req, newAccount);
  // The linked cashbox must be of the document's company and (unless company-wide) its warehouse
  const linkCheck = (doc, whField = "warehouseId") => {
    if (String(newAccount.adminId || "") !== String(doc.adminId || "")) {
      throw new apiError(400, "অন্য কোম্পানির ক্যাশবক্স যুক্ত করা যাবে না। (Another company's cashbox cannot be linked.)");
    }
    const wh = doc[whField];
    if (newAccount.warehouseId && wh && String(newAccount.warehouseId) !== String(wh)) {
      throw new apiError(400, "অন্য গুদামের ক্যাশবক্স যুক্ত করা যাবে না। (A cashbox of another warehouse cannot be linked.)");
    }
  };

  let transactionAmount = 0;
  let oldAccountId = null;

  if (sourceType === "Sale") {
    const sale = await Sale.findOne(scoped(req, { _id: sourceId }));
    if (!sale) throw new apiError(404, "Sale not found");
    linkCheck(sale);
    let payment = sale.payments?.id ? sale.payments.id(paymentId) : (sale.payments || []).find(p => p._id.toString() === paymentId?.toString());
    if (!payment && sale.payments?.length > 0) payment = sale.payments[0];
    if (!payment) throw new apiError(404, "Payment record not found in sale");

    transactionAmount = Number(payment.amount) || 0;
    direction = "In";
    oldAccountId = payment.accountId;

    payment.accountId = newAccount._id;
    payment.accountName = newAccount.accountName;
    await sale.save();
  } else if (sourceType === "Purchase") {
    const purchase = await Purchase.findOne(scoped(req, { _id: sourceId }));
    if (!purchase) throw new apiError(404, "Purchase not found");
    linkCheck(purchase);
    let payment = purchase.payments?.id ? purchase.payments.id(paymentId) : (purchase.payments || []).find(p => p._id.toString() === paymentId?.toString());
    if (!payment && purchase.payments?.length > 0) payment = purchase.payments[0];
    if (!payment) throw new apiError(404, "Payment record not found in purchase");

    transactionAmount = Number(payment.amount) || 0;
    direction = "Out";
    oldAccountId = payment.accountId;

    payment.accountId = newAccount._id;
    payment.accountName = newAccount.accountName;
    await purchase.save();
  } else if (sourceType === "PartyPayment") {
    const pp = await PartyPayment.findOne(scoped(req, { _id: sourceId }));
    if (!pp) throw new apiError(404, "Party payment not found");
    linkCheck(pp);

    transactionAmount = Number(pp.amount) || 0;
    direction = pp.direction || "In";
    oldAccountId = pp.accountId;

    pp.accountId = newAccount._id;
    pp.accountName = newAccount.accountName;
    await pp.save();
  } else if (sourceType === "Expense") {
    const exp = await Expense.findOne(scoped(req, { _id: sourceId }));
    if (!exp) throw new apiError(404, "Expense not found");
    linkCheck(exp);

    transactionAmount = Number(exp.amount) || 0;
    direction = "Out";
    oldAccountId = exp.accountId;

    exp.accountId = newAccount._id;
    exp.accountName = newAccount.accountName;
    await exp.save();
  } else if (sourceType === "MoneyDeposit") {
    const dp = await MoneyDeposit.findOne(scoped(req, { _id: sourceId }));
    if (!dp) throw new apiError(404, "Money deposit record not found");
    linkCheck(dp);

    transactionAmount = Number(dp.amount) || 0;
    direction = "In";
    oldAccountId = dp.creditAccountId;

    dp.creditAccountId = newAccount._id;
    dp.creditAccountName = newAccount.accountName;
    await dp.save();
  } else if (sourceType === "MoneyTransfer") {
    const tr = await MoneyTransfer.findOne(scoped(req, { _id: sourceId }, { fields: TRANSFER_FIELDS }));
    if (!tr) throw new apiError(404, "Money transfer record not found");
    linkCheck(tr, direction === "Out" ? "fromWarehouseId" : "toWarehouseId");

    transactionAmount = Number(tr.amount) || 0;
    if (direction === "Out") {
      direction = "Out";
      oldAccountId = tr.debitAccountId;
      tr.debitAccountId = newAccount._id;
      tr.debitAccountName = newAccount.accountName;
    } else {
      direction = "In";
      oldAccountId = tr.creditAccountId;
      tr.creditAccountId = newAccount._id;
      tr.creditAccountName = newAccount.accountName;
    }
    await tr.save();
  } else if (sourceType === "CustomerAdvance") {
    const adv = await CustomerAdvance.findOne(scoped(req, { _id: sourceId }));
    if (!adv) throw new apiError(404, "Customer advance record not found");
    linkCheck(adv);

    transactionAmount = Number(adv.amount) || 0;
    direction = "In";
    oldAccountId = adv.accountId;

    adv.accountId = newAccount._id;
    adv.accountName = newAccount.accountName;
    await adv.save();
  } else if (sourceType === "MoneyWithdrawal") {
    const wd = await MoneyWithdrawal.findById(sourceId);
    if (!wd) throw new apiError(404, "Money withdrawal record not found");

    transactionAmount = Number(wd.amount) || 0;
    direction = "Out";
    oldAccountId = wd.accountId;

    wd.accountId = newAccount._id;
    wd.accountName = newAccount.accountName;
    await wd.save();
  } else {
    throw new apiError(400, "Invalid sourceType");
  }

  // Adjust balances:
  // If previously linked to an account, reverse that old link
  if (oldAccountId && oldAccountId.toString() !== newAccount._id.toString()) {
    if (direction === "In") {
      await Account.findByIdAndUpdate(oldAccountId, {
        $inc: { currentBalance: -transactionAmount },
      });
    } else {
      await Account.findByIdAndUpdate(oldAccountId, {
        $inc: { currentBalance: transactionAmount },
      });
    }
  }

  // Apply to new account
  if (!oldAccountId || oldAccountId.toString() !== newAccount._id.toString()) {
    if (direction === "In") {
      await Account.findByIdAndUpdate(newAccount._id, {
        $inc: { currentBalance: transactionAmount },
      });
    } else {
      await Account.findByIdAndUpdate(newAccount._id, {
        $inc: { currentBalance: -transactionAmount },
      });
    }
  }

  return res.status(200).json(
    new apiResponse(200, `Successfully linked to account ${newAccount.accountName}`, {
      accountId: newAccount._id,
      accountName: newAccount.accountName,
    })
  );
});

// ==========================================
// 4. MONEY WITHDRAWALS (OWNER DRAWINGS / CASH OUTFLOW)
// ==========================================

// GET /api/v1/accounts/withdrawals
export const getAllWithdrawals = asyncHandler(async (req, res) => {
  // Cash documents are NOT filtered by business (Poultry / Medicine): warehouse + role only
  const { startDate, endDate, accountId, search, warehouseId } = req.query;
  const filter = {};



  if (accountId) {
    filter.accountId = accountId;
  }

  if (startDate || endDate) {
    filter.withdrawalDate = {};
    if (startDate) filter.withdrawalDate.$gte = bdStartOfDay(startDate);
    if (endDate) filter.withdrawalDate.$lte = bdEndOfDay(endDate);
  }

  if (search) {
    const regex = new RegExp(escapeRegex(search.trim()), "i");
    filter.$or = [
      { withdrawalCode: regex },
      { accountName: regex },
      { referenceNo: regex },
      { purpose: regex },
      { note: regex },
      { createdBy: regex },
    ];
  }

  // ONE visibility rule (Admin / Super Admin: optional ?warehouseId=, Manager: own warehouse only)
  const finalFilter = scoped(req, filter, { warehouseId });

  const withdrawals = await MoneyWithdrawal.find(finalFilter).sort({
    withdrawalDate: -1,
    createdAt: -1,
  });

  return res
    .status(200)
    .json(new apiResponse(200, "Money withdrawals fetched successfully", await withCreatorNames(withdrawals)));
});

// GET /api/v1/accounts/withdrawals/next-code
export const getNextWithdrawalCode = asyncHandler(async (req, res) => {
  const suggestedCode = await nextCode(MoneyWithdrawal, "withdrawalCode", "WD");
  return res
    .status(200)
    .json(new apiResponse(200, "Next withdrawal code", { withdrawalCode: suggestedCode }));
});

// POST /api/v1/accounts/withdrawals
export const createWithdrawal = asyncHandler(async (req, res) => {
  const {
    withdrawalCode,
    withdrawalDate = new Date(),
    referenceNo = "",
    accountId,
    amount,
    purpose = "Owner Drawings",
    note = "",
    recipientName = "",
    paymentType = "Cash",
    warehouseId = null,
    warehouseName = "",
  } = req.body;

  if (!accountId || !amount) {
    throw new apiError(400, "Account and Amount are required");
  }

  const withdrawalAmt = Number(amount);
  if (isNaN(withdrawalAmt) || withdrawalAmt <= 0) {
    throw new apiError(400, "Withdrawal amount must be a positive number greater than 0");
  }

  const acc = await Account.findById(accountId);
  if (!acc) {
    throw new apiError(404, "Source account not found");
  }
  assertAccountAccess(req, acc);
  assertSufficientBalance(acc, withdrawalAmt);
  // The withdrawal belongs to the cashbox's warehouse (company-wide cashbox: the chosen one)
  const owner = await cashOwner(req, acc, warehouseId);

  let code = withdrawalCode;
  if (!code) {
    code = await nextCode(MoneyWithdrawal, "withdrawalCode", "WD");
  }

  // Cash documents are business-neutral (Poultry / Medicine share every cashbox): always "both"
  const normalizedBusinessType = "both";

  const newWithdrawal = await MoneyWithdrawal.create(withOwner(req, owner, {
    withdrawalCode: code,
    withdrawalDate: toBDDate(withdrawalDate),
    referenceNo,
    accountId,
    accountName: acc.accountName,
    amount: withdrawalAmt,
    purpose: purpose?.trim() || "Owner Drawings",
    note: note?.trim() || "",
    businessType: normalizedBusinessType,
    recipientName: (recipientName || "").trim(),
    paymentType: (paymentType || "Cash").trim(),

    warehouseName: (warehouseName || acc.warehouseName || "").trim(),
  }));

  // Deduct from account balance atomically
  await Account.findByIdAndUpdate(accountId, {
    $inc: { currentBalance: -withdrawalAmt },
  });

  return res
    .status(201)
    .json(new apiResponse(201, "Cash withdrawal recorded successfully", newWithdrawal));
});

// PUT /api/v1/accounts/withdrawals/:id
export const updateWithdrawal = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const {
    withdrawalDate,
    referenceNo,
    accountId,
    amount,
    purpose,
    note,
  } = req.body;

  const existing = await MoneyWithdrawal.findById(id);
  if (!existing) {
    throw new apiError(404, "Withdrawal record not found");
  }
  assertDocTenant(req, existing);
  const editBefore = editSnapshot(existing); // Edit History: state before this edit

  const oldAmt = Number(existing.amount) || 0;
  const oldAccId = existing.accountId?.toString();

  let newAmt = oldAmt;
  if (amount !== undefined) {
    newAmt = Number(amount);
    if (isNaN(newAmt) || newAmt <= 0) {
      throw new apiError(400, "Withdrawal amount must be greater than 0");
    }
  }

  let targetAcc = null;
  const newAccId = accountId ? accountId.toString() : oldAccId;
  {
    const chk = await Account.findById(newAccId);
    if (!chk) throw new apiError(404, "Target account not found");
    assertAccountAccess(req, chk);
    const chkOwner = await cashOwner(req, chk, existing.warehouseId);
    if (String(chkOwner.adminId) !== String(existing.adminId)) {
      throw new apiError(400, "অন্য কোম্পানির ক্যাশবক্স ব্যবহার করা যাবে না। (Another company's cashbox cannot be used.)");
    }
    existing.warehouseId = chkOwner.warehouseId;
    existing.warehouseName = chkOwner.warehouseName;
    const alreadyTaken = newAccId === oldAccId ? oldAmt : 0;
    assertSufficientBalance({ ...chk.toObject(), currentBalance: (chk.currentBalance || 0) + alreadyTaken }, newAmt);
  }
  if (newAccId !== oldAccId) {
    targetAcc = await Account.findById(newAccId);
    if (!targetAcc) throw new apiError(404, "Target account not found");
  } else {
    targetAcc = await Account.findById(oldAccId);
  }

  // Rollback old amount from old account
  if (oldAccId) {
    await Account.findByIdAndUpdate(oldAccId, {
      $inc: { currentBalance: oldAmt },
    });
  }

  // Deduct new amount from new account
  if (newAccId) {
    await Account.findByIdAndUpdate(newAccId, {
      $inc: { currentBalance: -newAmt },
    });
  }

  if (withdrawalDate) existing.withdrawalDate = toBDDateKeepTime(withdrawalDate, existing.withdrawalDate);
  if (referenceNo !== undefined) existing.referenceNo = referenceNo;
  if (newAccId) {
    existing.accountId = newAccId;
    existing.accountName = targetAcc ? targetAcc.accountName : existing.accountName;
  }
  existing.amount = newAmt;
  if (purpose) existing.purpose = purpose.trim();
  if (note !== undefined) existing.note = note.trim();
  // Cash documents are business-neutral: always "both" (an older single-business one is healed)
  existing.businessType = "both";

  await existing.save();
  await logEdit(req, "Money Withdrawal", editBefore, existing);

  return res
    .status(200)
    .json(new apiResponse(200, "Withdrawal updated successfully", existing));
});

// DELETE /api/v1/accounts/withdrawals/:id
export const deleteWithdrawal = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const existing = await MoneyWithdrawal.findById(id);
  if (!existing) {
    throw new apiError(404, "Withdrawal record not found");
  }
  assertDocTenant(req, existing);

  const amt = Number(existing.amount) || 0;
  const accId = existing.accountId;

  // Refund the amount back to the account
  if (accId) {
    await Account.findByIdAndUpdate(accId, {
      $inc: { currentBalance: amt },
    });
  }

  await logDeletion(req, "Withdrawal", existing);
  await MoneyWithdrawal.findByIdAndDelete(id);

  return res
    .status(200)
    .json(new apiResponse(200, "Withdrawal deleted and balance restored successfully"));
});
