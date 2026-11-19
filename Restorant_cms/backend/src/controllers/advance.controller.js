import mongoose from "mongoose";
import { CustomerAdvance } from "../models/customerAdvance.model.js";
import { Customer } from "../models/customer.model.js";
import { PartyPayment } from "../models/partyPayment.model.js";
import { generatePaymentCode } from "./supplier.controller.js";
import {
  recordAccountTransaction,
  reverseAccountTransaction,
} from "../utils/accountBalanceHelper.js";
import { apiError } from "../utils/apiError.js";
import { apiResponse } from "../utils/apiResponse.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { reconcileCustomerWithInvoices } from "../utils/reconcileHelper.js";
import { rebuildCustomerBalances } from "../utils/customerLedger.js";
import { scoped, findVisible, resolvePartyOwner, withOwner, assertOwned } from "../utils/access.js";
import { toBDDate } from "../utils/bdTime.js";
import { requestBusiness, businessFieldCondition } from "../utils/businessFilterHelper.js";
import { logDeletion } from "../utils/trashHelper.js";
import { logEdit, editSnapshot } from "../utils/editHelper.js";
import { populateCreatorUsers, userIdsMatching } from "../utils/creatorNames.js";

export const generateAdvanceCode = async () => {
  const advances = await CustomerAdvance.find({ advanceCode: /^ADV\d+$/i }, { advanceCode: 1 });
  let maxNum = 0;
  for (const a of advances) {
    const match = a.advanceCode?.match(/\d+$/);
    if (match) {
      const num = parseInt(match[0], 10);
      if (num > maxNum) maxNum = num;
    }
  }
  return `ADV${String(maxNum + 1).padStart(4, "0")}`;
};

// GET /api/v1/advances/next-code
export const getNextAdvanceCode = asyncHandler(async (req, res) => {
  const code = await generateAdvanceCode();
  return res
    .status(200)
    .json(new apiResponse(200, "Next advance code", { advanceCode: code }));
});

// GET /api/v1/advances
export const getAllAdvances = asyncHandler(async (req, res) => {
  const { businessType, customerId, search, warehouseId } = req.query;
  // Shared business rule ("all" / "both" = no filter; locked users stay locked)
  const filter = { ...(businessFieldCondition(requestBusiness(req, businessType)) || {}) };

  if (customerId && mongoose.Types.ObjectId.isValid(customerId)) {
    filter.customerId = customerId;
  }

  if (search) {
    const regex = new RegExp(search.trim(), "i");
    filter.$or = [
      { advanceCode: regex },
      { customerName: regex },
      { paymentTypeName: regex },
      { accountName: regex },
      { note: regex },
      { createdBy: regex },
    ];
    // createdBy holds the creator's user id: also match by the creator's name
    const creatorIds = await userIdsMatching(regex);
    if (creatorIds.length) filter.$or.push({ createdBy: { $in: creatorIds } });
  }

  // ONE visibility rule (Admin / Super Admin: optional ?warehouseId=, Manager: own warehouse only)
  const finalFilter = scoped(req, filter, { warehouseId });

  const advances = await CustomerAdvance.find(finalFilter)
    .populate("customerId", "customerCode name mobile address advanceBalance")
    .populate("paymentTypeId", "name")
    .populate("adminId", "name username email")
    .sort({ createdAt: -1 });
  // createdBy is stored as the creator's user id (a String path, so populate cannot resolve it)
  const rows = await populateCreatorUsers(advances);

  return res
    .status(200)
    .json(
      new apiResponse(
        200,
        "Customer advances fetched successfully",
        rows
      )
    );
});

// GET /api/v1/advances/:id
export const getAdvanceById = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const query = scoped(req, { _id: id });
  const advance = await CustomerAdvance.findOne(query)
    .populate("customerId")
    .populate("paymentTypeId")
    .populate("accountId");

  if (!advance) {
    throw new apiError(404, "Customer advance not found");
  }

  return res
    .status(200)
    .json(
      new apiResponse(
        200,
        "Customer advance fetched successfully",
        (await populateCreatorUsers([advance]))[0]
      )
    );
});

// POST /api/v1/advances
export const createAdvance = asyncHandler(async (req, res) => {
  const {
    advanceDate = new Date(),
    customerId,
    amount,
    paymentTypeId,
    paymentTypeName = "Cash",
    accountId,
    accountName = "Cash Counter",
    note = "",
    businessType,
  } = req.body;

  if (!customerId || !mongoose.Types.ObjectId.isValid(customerId)) {
    throw new apiError(400, "Valid Customer is required");
  }

  const numericAmount = Number(amount);
  if (!numericAmount || numericAmount <= 0) {
    throw new apiError(400, "Amount must be greater than 0");
  }

  const customer = await findVisible(req, Customer, customerId);
  if (!customer) {
    throw new apiError(404, "Customer not found");
  }
  // D5: an advance belongs to the customer's own warehouse; its cashbox must belong to it too
  const owner = await resolvePartyOwner(req, customer, "Customer");

  const advanceCode = await generateAdvanceCode();
  const resolvedBusinessType =
    businessType || customer.businessType || "both";
  const createdBy = req.user?.name || "Administrator";

  // 1. Record Account Transaction (Cash Inflow)
  const accInfo = await recordAccountTransaction({
    req,
    accountId,
    accountName,
    amount: numericAmount,
    direction: "In",
    warehouseId: owner.warehouseId,
  });

  // 2. Log PartyPayment record
  const pCode = await generatePaymentCode();
  const partyPayment = await PartyPayment.create(withOwner(req, owner, {
    paymentCode: pCode,
    paymentDate: toBDDate(advanceDate),
    partyType: "Customer",
    partyId: customer._id,
    partyName: customer.name || customer.customerName,
    businessType: resolvedBusinessType,
    paymentCategory: "AdvancePayment",
    direction: "In",
    amount: numericAmount,
    paymentTypeId:
      paymentTypeId && mongoose.Types.ObjectId.isValid(paymentTypeId)
        ? paymentTypeId
        : null,
    paymentTypeName: paymentTypeName || "Cash",
    accountId: accInfo.accountId,
    accountName: accInfo.accountName,
    referenceInvoiceNo: advanceCode,
    note: note ? note.trim() : `Customer Advance Booking (${advanceCode})`,
  }));

  // 4. Create CustomerAdvance Document
  const advance = await CustomerAdvance.create(withOwner(req, owner, {
    advanceCode,
    advanceDate: toBDDate(advanceDate),
    customerId: customer._id,
    customerName: customer.name || customer.customerName,
    amount: numericAmount,
    paymentTypeId:
      paymentTypeId && mongoose.Types.ObjectId.isValid(paymentTypeId)
        ? paymentTypeId
        : null,
    paymentTypeName: paymentTypeName || "Cash",
    accountId: accInfo.accountId,
    accountName: accInfo.accountName,
    note: note.trim(),
    businessType: resolvedBusinessType,
    createdBy,
    partyPaymentId: partyPayment._id,
  }));

  // 3. Customer balance + memos from the ledger (the advance booking is the credit row)
  await reconcileCustomerWithInvoices(customer._id);

  return res
    .status(201)
    .json(
      new apiResponse(
        201,
        "Customer advance recorded successfully",
        advance
      )
    );
});

// PUT /api/v1/advances/:id
export const updateAdvance = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const {
    advanceDate,
    customerId,
    amount,
    paymentTypeId,
    paymentTypeName,
    accountId,
    accountName,
    note,
    businessType,
  } = req.body;

  const query = scoped(req, { _id: id });
  const advance = await CustomerAdvance.findOne(query);
  if (!advance) {
    throw new apiError(404, "Advance record not found");
  }
  assertOwned(advance, "Advance");

  const editBefore = editSnapshot(advance); // Edit History: state before this edit
  const oldAmount = Number(advance.amount) || 0;
  const newAmount = amount !== undefined ? Number(amount) : oldAmount;
  if (newAmount <= 0) {
    throw new apiError(400, "Amount must be greater than 0");
  }

  const amountDiff = newAmount - oldAmount;

  // If customer changed (both customers are rebuilt from the ledger after the save below)
  const previousCustomerId = advance.customerId;
  if (customerId && customerId.toString() !== advance.customerId.toString()) {
    const newCustomer = await findVisible(req, Customer, customerId);
    if (!newCustomer) throw new apiError(404, "New customer not found");
    // D3 / D5: the advance stays in its warehouse - the new customer must belong to it
    if (String(newCustomer.warehouseId || "") !== String(advance.warehouseId || "")) {
      throw new apiError(400, "অন্য গুদামের গ্রাহকে অগ্রিম সরানো যাবে না। (The new customer belongs to another warehouse.)");
    }
    advance.customerId = newCustomer._id;
    advance.customerName = newCustomer.name || newCustomer.customerName;
  }

  // Adjust Account balance if amount or account changed
  const targetAccountId = accountId || advance.accountId;
  const targetAccountName = accountName || advance.accountName;

  if (
    amountDiff !== 0 ||
    (accountId &&
      accountId.toString() !== (advance.accountId?.toString() || ""))
  ) {
    // Reverse old
    await reverseAccountTransaction({
    req,
      accountId: advance.accountId,
      accountName: advance.accountName,
      amount: oldAmount,
      direction: "In",
    });
    // Record new
    const accInfo = await recordAccountTransaction({
    req,
      accountId: targetAccountId,
      accountName: targetAccountName,
      amount: newAmount,
      direction: "In",
      warehouseId: advance.warehouseId || null,
    });
    advance.accountId = accInfo.accountId;
    advance.accountName = accInfo.accountName;
  }

  // Update PartyPayment if exists
  if (advance.partyPaymentId) {
    await PartyPayment.findByIdAndUpdate(advance.partyPaymentId, {
      paymentDate: advanceDate ? toBDDate(advanceDate) : advance.advanceDate,
      amount: newAmount,
      partyId: advance.customerId,
      partyName: advance.customerName,
      paymentTypeId: paymentTypeId || advance.paymentTypeId,
      paymentTypeName: paymentTypeName || advance.paymentTypeName,
      accountId: advance.accountId,
      accountName: advance.accountName,
      note: note !== undefined ? note.trim() : advance.note,
    });
  }

  if (advanceDate) advance.advanceDate = toBDDate(advanceDate);
  advance.amount = newAmount;
  if (paymentTypeId) advance.paymentTypeId = paymentTypeId;
  if (paymentTypeName) advance.paymentTypeName = paymentTypeName;
  if (note !== undefined) advance.note = note.trim();
  if (businessType) advance.businessType = businessType;

  await advance.save();
  await rebuildCustomerBalances(advance.customerId, previousCustomerId);
  await logEdit(req, "Customer Advance", editBefore, advance);

  return res
    .status(200)
    .json(
      new apiResponse(200, "Customer advance updated successfully", advance)
    );
});

// DELETE /api/v1/advances/:id
export const deleteAdvance = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const query = scoped(req, { _id: id });
  const advance = await CustomerAdvance.findOne(query);
  if (!advance) {
    throw new apiError(404, "Advance record not found");
  }
  assertOwned(advance, "Advance");

  const amount = Number(advance.amount) || 0;

  // 1. Revert Customer.advanceBalance (with guard if advance was already adjusted/spent in sales)
  const customer = await Customer.findById(advance.customerId);
  if (customer) {
    const currentAdvBalance = Number(customer.advanceBalance || 0);
    if (currentAdvBalance < amount) {
      throw new apiError(
        400,
        `Cannot delete this advance: ৳ ${(amount - currentAdvBalance).toLocaleString()} of this advance has already been adjusted/spent in sales invoices! Available customer advance balance is only ৳ ${currentAdvBalance.toLocaleString()}.`
      );
    }
  }

  // 2. Revert Account.currentBalance
  await reverseAccountTransaction({
    req,
    accountId: advance.accountId,
    accountName: advance.accountName,
    amount,
    direction: "In",
  });

  await logDeletion(req, "Customer Advance", advance);
  // 3. Remove PartyPayment if exists
  if (advance.partyPaymentId) {
    await PartyPayment.findByIdAndDelete(advance.partyPaymentId);
  }

  await CustomerAdvance.deleteOne({ _id: advance._id });
  await reconcileCustomerWithInvoices(advance.customerId); // balance + memos from the ledger

  return res
    .status(200)
    .json(
      new apiResponse(
        200,
        "Customer advance deleted successfully",
        { _id: id }
      )
    );
});

