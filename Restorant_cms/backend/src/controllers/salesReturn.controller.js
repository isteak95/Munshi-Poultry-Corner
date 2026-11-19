import mongoose from "mongoose";
import { SalesReturn } from "../models/salesReturn.model.js";
import { Sale } from "../models/sale.model.js";
import { Customer } from "../models/customer.model.js";
import { Warehouse } from "../models/warehouse.model.js";
import { Item } from "../models/item.model.js";
import { Tax } from "../models/tax.model.js";
import { PartyPayment } from "../models/partyPayment.model.js";
import { generatePaymentCode } from "./supplier.controller.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { apiError } from "../utils/apiError.js";
import { apiResponse } from "../utils/apiResponse.js";
import { scoped, findVisible, resolveOwner, withOwner, assertPartyWarehouse, assertOwned } from "../utils/access.js";
import { buildSearchCondition } from "../utils/searchHelper.js";
import { deductStock, restoreStock } from "../utils/stockHelper.js";
import { reconcileCustomerWithInvoices } from "../utils/reconcileHelper.js";
import { issueCode, maxCodeNumber, isSequenceCode } from "../utils/codeSequence.js";
import { toBDDate, toBDDateKeepTime, bdStartOfDay, bdEndOfDay } from "../utils/bdTime.js";
import { recordAccountTransaction, reverseAccountTransaction } from "../utils/accountBalanceHelper.js";
import { logDeletion } from "../utils/trashHelper.js";
import {
  resolveLinkedMemo,
  assertReturnQuantities,
  cashRefundCap,
  salePaidByCustomer,
  refundCapNote,
} from "../utils/returnRules.js";
import {
  buildBusinessDocCondition,
  requestBusiness,
  deriveBusinessFromLines,
  businessFallback,
  syncPartyBusiness,
  syncMemoPaymentsBusiness,
} from "../utils/businessFilterHelper.js";

// Single-record access: the same visibility rule as the list endpoint (utils/access.js)
const assertReturnAccess = async (req, id) => {
  if (!(await SalesReturn.exists(scoped(req, { _id: id })))) {
    throw new apiError(404, "Sales return voucher not found or access denied");
  }
};

/**
 * Ownership of a sales return (new or edited): its warehouse decides the company, the customer must
 * belong to that warehouse, and a linked sale must be the same customer's sale of the same warehouse.
 */
const resolveReturnOwnership = async (req, { warehouseId, customerId, saleId }) => {
  const owner = await resolveOwner(req, warehouseId);
  const customer = await findVisible(req, Customer, customerId);
  if (!customer) throw new apiError(404, "Customer not found");
  assertPartyWarehouse(customer, owner, "Customer");
  if (saleId && mongoose.Types.ObjectId.isValid(saleId)) {
    const sale = await Sale.findOne(scoped(req, { _id: saleId })).select("customerId warehouseId salesCode").lean();
    if (!sale) throw new apiError(404, "Linked sale memo not found");
    if (String(sale.customerId) !== String(customer._id) || String(sale.warehouseId) !== String(owner.warehouseId)) {
      throw new apiError(
        400,
        `বিক্রয় মেমো ${sale.salesCode} এই গ্রাহক / গুদামের নয়। (Sale ${sale.salesCode} belongs to another customer or warehouse.)`
      );
    }
  }
  return { owner, customer };
};

// Return Code SR0001+ from a never-decreasing counter: a deleted return's number is never reused
// (SR0001 had been issued twice - its "Sales Return Adjustment" rows became ambiguous).
const liveReturnMax = async () =>
  maxCodeNumber((await SalesReturn.find({ returnCode: /^SR\d+$/i }, { returnCode: 1 }).lean()).map((r) => r.returnCode), "SR");

export const generateReturnCode = async () => issueCode({ key: "salesReturns", prefix: "SR", liveMax: liveReturnMax });

// GET /api/v1/sales-returns
// Adds `categoryNames` (item categories of the returned products) to each return for the list page.
// Return lines do not store a category, so it is read from the product's current category.
const attachReturnCategories = async (returns) => {
  const itemIds = new Set();
  for (const r of returns) {
    for (const it of r.items || []) {
      if (it.itemId) itemIds.add(String(it.itemId));
    }
  }
  const categoryByItem = new Map();
  if (itemIds.size > 0) {
    const itemDocs = await Item.find({ _id: { $in: Array.from(itemIds) } })
      .select("categoryId")
      .populate("categoryId", "name")
      .lean();
    for (const d of itemDocs) categoryByItem.set(String(d._id), d.categoryId?.name || "");
  }
  return returns.map((r) => {
    const names = [];
    for (const it of r.items || []) {
      const name =
        String(it.categoryName || "").trim() || (it.itemId ? categoryByItem.get(String(it.itemId)) || "" : "");
      if (name && !names.some((n) => n.toLowerCase() === name.toLowerCase())) names.push(name);
    }
    return { ...r.toObject({ virtuals: true }), categoryNames: names };
  });
};

export const getAllSalesReturns = asyncHandler(async (req, res) => {
  const {
    businessType,
    warehouseId,
    customerId,
    returnStatus,
    paymentStatus,
    startDate,
    endDate,
    search,
    page = 1,
    limit = 100,
  } = req.query;

  const query = {};

  const effectiveBusiness = requestBusiness(req, businessType);
  // Business by saved type OR by the category of the products (see utils/businessFilterHelper.js)
  const businessCond = await buildBusinessDocCondition(effectiveBusiness);
  if (businessCond) query.$and = [...(query.$and || []), businessCond];

  if (customerId && mongoose.Types.ObjectId.isValid(customerId)) {
    query.customerId = customerId;
  }

  if (returnStatus && returnStatus !== "all") {
    query.returnStatus = new RegExp(`^${returnStatus}$`, "i");
  }

  if (paymentStatus && ["Paid", "Partial", "Unpaid"].includes(paymentStatus)) {
    query.paymentStatus = paymentStatus;
  }

  if (startDate || endDate) {
    query.returnDate = {};
    if (startDate) query.returnDate.$gte = bdStartOfDay(startDate);
    if (endDate) query.returnDate.$lte = bdEndOfDay(endDate);
  }

  if (search) {
    const searchCond = await buildSearchCondition(search, ["returnCode", "originalSalesCode", "referenceNo", "customerName", "warehouseName", "items.itemName"], { Model: Customer, codeField: "customerCode", idField: "customerId" });
    if (searchCond) query.$and = [...(query.$and || []), searchCond];
  }

  // ONE visibility rule (Admin / Super Admin: optional ?warehouseId=, Manager: own warehouse only)
  const finalQuery = scoped(req, query, { warehouseId });

  const salesReturns = await SalesReturn.find(finalQuery)
    .populate("customerId", "name customerName mobile email address salesReturnDue")
    .populate("warehouseId", "name")
    .populate("saleId", "salesCode grandTotal")
    .populate("createdBy", "name email username roleName")
    .populate("adminId", "name username email")
    .sort({ returnDate: -1, createdAt: -1 })
    .limit(Number(limit))
    .skip((Number(page) - 1) * Number(limit));

  const total = await SalesReturn.countDocuments(finalQuery);

  // Summary statistics matching sales-return-2.png
  const allMatching = await SalesReturn.find(finalQuery);
  const summary = allMatching.reduce(
    (acc, curr) => {
      acc.totalInvoices += 1;
      acc.totalInvoicesAmount += curr.grandTotal || 0;
      acc.totalReturnedAmount += curr.paidAmount || 0;
      acc.totalPaidAmount += curr.paidAmount || 0;
      acc.totalSalesReturnDue += curr.dueAmount || 0;
      return acc;
    },
    {
      totalInvoices: 0,
      totalInvoicesAmount: 0,
      totalReturnedAmount: 0,
      totalPaidAmount: 0,
      totalSalesReturnDue: 0,
    }
  );

  return res.status(200).json(
    new apiResponse(200, "Sales returns retrieved successfully", {
      salesReturns: await attachReturnCategories(salesReturns),
      total,
      summary,
      page: Number(page),
      totalPages: Math.ceil(total / Number(limit)),
    })
  );
});

// GET /api/v1/sales-returns/:id
export const getSalesReturnById = asyncHandler(async (req, res) => {
  const { id } = req.params;
  await assertReturnAccess(req, id);
  const salesReturn = await SalesReturn.findById(id)
    .populate("customerId", "name customerName mobile phone email address gstNumber")
    .populate("warehouseId", "name address")
    .populate("saleId", "salesCode salesDate grandTotal")
    .populate("createdBy", "name email")
    .populate("payments.createdBy", "name email");

  if (!salesReturn) {
    throw new apiError(404, "Sales return voucher not found");
  }

  return res.status(200).json(new apiResponse(200, "Sales return retrieved successfully", salesReturn));
});

// POST /api/v1/sales-returns
export const createSalesReturn = asyncHandler(async (req, res) => {
  const {
    returnCode,
    saleId = null,
    originalSalesCode = "",
    referenceNo = "",
    returnDate = new Date(),
    customerId,
    customerName,
    warehouseId,
    warehouseName,
    businessType,
    returnStatus: inputReturnStatus,
    status: inputStatus,
    items = [],
    otherCharges = 0,
    discountOnAll = 0,
    discountOnAllType = "Fixed",
    roundOff = 0,
    paidAmount = 0,
    paymentTypeId = null,
    paymentTypeName = "Cash",
    paymentNote = "",
    note = "",
  } = req.body;

  const rawStatus = String(inputReturnStatus || inputStatus || "Return").trim();
  const returnStatus =
    rawStatus.toLowerCase() === "cancel" || rawStatus.toLowerCase() === "cancelled"
      ? "Cancel"
      : "Return";

  if (!customerId || !mongoose.Types.ObjectId.isValid(customerId)) {
    throw new apiError(400, "A valid Customer is required");
  }

  if (!warehouseId || !mongoose.Types.ObjectId.isValid(warehouseId)) {
    throw new apiError(400, "A valid Warehouse is required");
  }

  if (!Array.isArray(items) || items.length === 0) {
    throw new apiError(400, "At least one item must be included in the return");
  }

  // Ownership (warehouse -> company) + customer / linked sale of the same warehouse (D3)
  const { owner, customer } = await resolveReturnOwnership(req, { warehouseId, customerId, saleId });

  // Link to the original memo: the chosen sale, else the memo number of this customer + warehouse
  // (unknown number -> rejected). Linked returns obey the quantity and cash-refund limits.
  const linkedSale = await resolveLinkedMemo(req, {
    Model: Sale,
    id: saleId,
    code: originalSalesCode,
    codeField: "salesCode",
    partyField: "customerId",
    partyId: customer._id,
    warehouseId: owner.warehouseId,
    label: "Sale",
  });
  const otherReturns = linkedSale ? await SalesReturn.find({ saleId: linkedSale._id }).lean() : [];
  if (linkedSale && returnStatus === "Return") {
    assertReturnQuantities({ memo: linkedSale, memoCode: linkedSale.salesCode, otherReturns, items });
  }

  const warehouse = await Warehouse.findById(owner.warehouseId);
  if (!warehouse) {
    throw new apiError(404, "Warehouse not found");
  }

  // SRxxxx numbers are always issued by the server (never reused); a custom code is kept if unused
  const requestedCode = String(returnCode || "").trim();
  const finalReturnCode =
    requestedCode && !isSequenceCode(requestedCode, "SR") && !(await SalesReturn.exists({ returnCode: requestedCode }))
      ? requestedCode
      : await generateReturnCode();

  // SAVING RULE: the business comes from the memo's own products (all poultry / all medicine / mixed
  // -> "both"); the active business is only the fallback when no line can be classified
  const resolvedBusinessType = await deriveBusinessFromLines(items, businessFallback(req, businessType, customer.businessType));

  // Calculate line items
  let subtotal = 0;
  let totalQuantity = 0;
  const processedItems = [];

  for (const row of items) {
    const qty = Number(row.quantity) || 0;
    const price = Number(row.unitPrice || row.price) || 0;
    if (qty <= 0) {
      throw new apiError(400, `Invalid quantity for return item ${row.itemName || "Row"}`);
    }

    const discountVal = Number(row.discount) || 0;
    const priceAfterDiscount = Math.max(0, price * qty - discountVal);
    const taxPercentage = Number(row.taxPercentage) || 0;
    const taxAmount = (priceAfterDiscount * taxPercentage) / 100;
    const lineTotal = priceAfterDiscount + taxAmount;

    subtotal += lineTotal;
    totalQuantity += qty;

    processedItems.push({
      itemId: row.itemId || row._id,
      itemName: row.itemName || row.name || "Item",
      itemCode: row.itemCode || "",
      unitName: row.unitName || row.unit || "Piece",
      lotNumber: row.lotNumber || "",
      expiryDate: row.expiryDate ? new Date(row.expiryDate) : null,
      quantity: qty,
      unitPrice: price,
      discount: discountVal,
      taxPercentage,
      taxAmount: Math.round(taxAmount * 100) / 100,
      totalAmount: Math.round(lineTotal * 100) / 100,
    });
  }

  const otherChargesVal = Number(otherCharges) || 0;
  const discOnAllVal = Number(discountOnAll) || 0;
  const discountOnAllAmount =
    discountOnAllType === "Percentage" ? (subtotal * discOnAllVal) / 100 : discOnAllVal;

  const roundOffVal = Number(roundOff) || 0;
  const rawGrandTotal = subtotal + otherChargesVal - discountOnAllAmount + roundOffVal;
  const grandTotal = Math.max(0, Math.round(rawGrandTotal * 100) / 100);

  // Cash refund <= what the customer actually paid on the linked memo (net of earlier refunds);
  // the rest is not paid out - it reduces the due / becomes credit through the ledger rebuild.
  const requestedRefund = Math.min(grandTotal, Number(paidAmount) || 0);
  const refundAllowed = linkedSale ? cashRefundCap(salePaidByCustomer(linkedSale), otherReturns) : requestedRefund;
  const initialRefund = Math.round(Math.min(requestedRefund, refundAllowed) * 100) / 100;
  const dueAmount = Math.max(0, Math.round((grandTotal - initialRefund) * 100) / 100);
  const paymentStatus =
    initialRefund >= grandTotal && grandTotal > 0 ? "Paid" : initialRefund > 0 ? "Partial" : "Unpaid";

  const paymentsList = [];
  let partyPaymentRecord = null;

  if (initialRefund > 0) {
    // Cash refunded to the customer leaves the warehouse cashbox
    const accInfo = await recordAccountTransaction({
    req,
      accountId: req.body.accountId,
      accountName: req.body.accountName,
      amount: initialRefund,
      direction: "Out",
      warehouseId: warehouse._id,
    });
    const pCode = await generatePaymentCode();
    partyPaymentRecord = await PartyPayment.create({
      paymentCode: pCode,
      paymentDate: toBDDate(returnDate),
      partyType: "Customer",
      partyId: customer._id,
      partyName: customer.name || customer.customerName,
      businessType: resolvedBusinessType,
      paymentCategory: "ReturnDuePayment",
      direction: "Out",
      amount: initialRefund,
      paymentTypeId: paymentTypeId && mongoose.Types.ObjectId.isValid(paymentTypeId) ? paymentTypeId : null,
      paymentTypeName: paymentTypeName || "Cash",
      accountId: accInfo.accountId,
      accountName: accInfo.accountName,
      referenceInvoiceNo: finalReturnCode,
      note: paymentNote || `Refund payment for sales return ${finalReturnCode}`,
      adminId: owner.adminId,
      warehouseId: owner.warehouseId,
      warehouseName: owner.warehouseName,
      createdBy: req.user ? req.user._id : null,
    });

    paymentsList.push({
      paymentCode: pCode,
      paymentDate: toBDDate(returnDate),
      amount: initialRefund,
      accountId: accInfo.accountId,
      accountName: accInfo.accountName,
      paymentTypeId: paymentTypeId && mongoose.Types.ObjectId.isValid(paymentTypeId) ? paymentTypeId : null,
      paymentTypeName: paymentTypeName || "Cash",
      note: paymentNote || "",
      createdBy: req.user ? req.user._id : null,
      partyPaymentId: partyPaymentRecord._id,
    });
  }

  const returnPayload = withOwner(req, owner, {
    returnCode: finalReturnCode,
    saleId: linkedSale ? linkedSale._id : null,
    originalSalesCode: linkedSale ? linkedSale.salesCode : originalSalesCode.trim(),
    referenceNo: referenceNo.trim(),
    returnDate: toBDDate(returnDate),
    customerId: customer._id,
    customerName: customer.name || customer.customerName,
    warehouseId: warehouse._id,
    warehouseName: warehouse.name,
    businessType: resolvedBusinessType,
    returnStatus,
    items: processedItems,
    totalQuantity,
    subtotal: Math.round(subtotal * 100) / 100,
    otherCharges: otherChargesVal,
    discountOnAll: discOnAllVal,
    discountOnAllType,
    discountOnAllAmount: Math.round(discountOnAllAmount * 100) / 100,
    roundOff: roundOffVal,
    grandTotal,
    paidAmount: initialRefund,
    dueAmount,
    paymentStatus,
    payments: paymentsList,
    note: note.trim(),
    createdBy: req.user ? req.user._id : null,
  });

  const newReturn = await SalesReturn.create(returnPayload);

  // Increment stock back into currentStock and warehouseStocks if status is Return
  if (returnStatus === "Return") {
    for (const item of processedItems) {
      const itemDoc = await Item.findById(item.itemId);
      if (itemDoc) {
        if (!itemDoc.name) itemDoc.name = itemDoc.itemName || item.itemName;
        restoreStock(itemDoc, warehouse._id, item.quantity);
        await itemDoc.save();
      }
    }
  }

  // Mark original sale if linked
  if (linkedSale) {
    await Sale.findByIdAndUpdate(linkedSale._id, { hasReturn: true });
  }

  // Return credit -> linked memo first, then oldest dues, surplus advance: rebuilt from the ledger
  await reconcileCustomerWithInvoices(customer._id);

  await syncPartyBusiness(Customer, customer._id, resolvedBusinessType);
  const capNote = linkedSale ? refundCapNote(requestedRefund, initialRefund, linkedSale.salesCode) : "";
  return res.status(201).json(new apiResponse(201, `Sales return created successfully.${capNote}`, newReturn));
});

// PUT /api/v1/sales-returns/:id
export const updateSalesReturn = asyncHandler(async (req, res) => {
  const { id } = req.params;
  await assertReturnAccess(req, id);
  const existingReturn = await SalesReturn.findById(id);

  if (!existingReturn) {
    throw new apiError(404, "Sales return voucher not found");
  }
  assertOwned(existingReturn, "Sales return");

  const {
    referenceNo,
    returnDate,
    customerId,
    warehouseId,
    businessType,
    returnStatus,
    items,
    otherCharges,
    discountOnAll,
    discountOnAllType,
    roundOff,
    note,
  } = req.body;

  // Same ownership rule as a new return (D3); a return never moves to another company
  const { owner: editOwner } = await resolveReturnOwnership(req, {
    warehouseId: mongoose.Types.ObjectId.isValid(warehouseId) ? warehouseId : existingReturn.warehouseId,
    customerId: mongoose.Types.ObjectId.isValid(customerId) ? customerId : existingReturn.customerId,
    saleId: existingReturn.saleId,
  });
  if (String(editOwner.adminId) !== String(existingReturn.adminId)) {
    throw new apiError(400, "ফেরতটি অন্য কোম্পানির গুদামে সরানো যাবে না। (A return cannot move to another company.)");
  }

  // Linked memo: the edited quantities must still fit (memo quantity - other returns of that memo)
  if (existingReturn.saleId) {
    const linkedSale = await Sale.findById(existingReturn.saleId).lean();
    const editStatus = String(req.body.returnStatus || req.body.status || existingReturn.returnStatus || "Return").toLowerCase();
    if (linkedSale && !editStatus.startsWith("cancel")) {
      const otherReturns = await SalesReturn.find({ saleId: linkedSale._id, _id: { $ne: existingReturn._id } }).lean();
      assertReturnQuantities({
        memo: linkedSale,
        memoCode: linkedSale.salesCode,
        otherReturns,
        items: Array.isArray(items) && items.length ? items : existingReturn.items,
      });
    }
  }

  const prevCustomer = await Customer.findById(existingReturn.customerId);
  const prevWarehouse = await Warehouse.findById(existingReturn.warehouseId);

  // 1. Reverse Previous Stock if was Return
  if (existingReturn.returnStatus === "Return" && prevWarehouse) {
    for (const item of existingReturn.items) {
      const itemDoc = await Item.findById(item.itemId);
      if (itemDoc) {
        if (!itemDoc.name) itemDoc.name = itemDoc.itemName || item.itemName;
        deductStock(itemDoc, prevWarehouse._id, item.quantity, { allowNegative: true });
        await itemDoc.save();
      }
    }
  }

  // 2. Reverse Previous Customer Return Due
  // (previous customer is rebuilt from the ledger after the save, step 7)

  // 3. Resolve target
  const targetCustomerId = customerId && mongoose.Types.ObjectId.isValid(customerId) ? customerId : existingReturn.customerId;
  const targetWarehouseId = warehouseId && mongoose.Types.ObjectId.isValid(warehouseId) ? warehouseId : existingReturn.warehouseId;

  const targetCustomer = await Customer.findById(targetCustomerId);
  if (!targetCustomer) throw new apiError(404, "Customer not found");

  const targetWarehouse = await Warehouse.findById(targetWarehouseId);
  if (!targetWarehouse) throw new apiError(404, "Warehouse not found");

  const rawStatus = req.body.returnStatus || req.body.status || existingReturn.returnStatus || "Return";
  const newReturnStatus =
    String(rawStatus).toLowerCase() === "cancel" || String(rawStatus).toLowerCase() === "cancelled"
      ? "Cancel"
      : "Return";
  const targetItems = items || existingReturn.items;

  // 4. Recalculate items
  let subtotal = 0;
  let totalQuantity = 0;
  const processedItems = [];

  for (const row of targetItems) {
    const qty = Number(row.quantity) || 0;
    const price = Number(row.unitPrice || row.price) || 0;
    if (qty <= 0) {
      throw new apiError(400, `Invalid quantity for return item ${row.itemName || "Row"}`);
    }

    const discountVal = Number(row.discount) || 0;
    const priceAfterDiscount = Math.max(0, price * qty - discountVal);
    const taxPercentage = Number(row.taxPercentage) || 0;
    const taxAmount = (priceAfterDiscount * taxPercentage) / 100;
    const lineTotal = priceAfterDiscount + taxAmount;

    subtotal += lineTotal;
    totalQuantity += qty;

    processedItems.push({
      itemId: row.itemId || row._id,
      itemName: row.itemName || row.name || "Item",
      itemCode: row.itemCode || "",
      unitName: row.unitName || row.unit || "Piece",
      lotNumber: row.lotNumber || "",
      expiryDate: row.expiryDate ? new Date(row.expiryDate) : null,
      quantity: qty,
      unitPrice: price,
      discount: discountVal,
      taxPercentage,
      taxAmount: Math.round(taxAmount * 100) / 100,
      totalAmount: Math.round(lineTotal * 100) / 100,
    });
  }

  const otherChargesVal = otherCharges !== undefined ? Number(otherCharges) : existingReturn.otherCharges;
  const discOnAllVal = discountOnAll !== undefined ? Number(discountOnAll) : existingReturn.discountOnAll;
  const discOnAllType = discountOnAllType || existingReturn.discountOnAllType;
  const discountOnAllAmount =
    discOnAllType === "Percentage" ? (subtotal * discOnAllVal) / 100 : discOnAllVal;

  const roundOffVal = roundOff !== undefined ? Number(roundOff) : existingReturn.roundOff;
  const rawGrandTotal = subtotal + otherChargesVal - discountOnAllAmount + roundOffVal;
  const grandTotal = Math.max(0, Math.round(rawGrandTotal * 100) / 100);

  const totalRefundSoFar = (existingReturn.payments || []).reduce((sum, p) => sum + (p.amount || 0), 0);
  const dueAmount = Math.max(0, Math.round((grandTotal - totalRefundSoFar) * 100) / 100);
  const paymentStatus =
    totalRefundSoFar >= grandTotal && grandTotal > 0
      ? "Paid"
      : totalRefundSoFar > 0
      ? "Partial"
      : "Unpaid";

  // 5. Apply New Stock if status is Return
  if (newReturnStatus === "Return") {
    for (const item of processedItems) {
      const itemDoc = await Item.findById(item.itemId);
      if (itemDoc) {
        if (!itemDoc.name) itemDoc.name = itemDoc.itemName || item.itemName;
        restoreStock(itemDoc, targetWarehouse._id, item.quantity);
        await itemDoc.save();
      }
    }
  }

  // 6. Update Document
  existingReturn.referenceNo = referenceNo !== undefined ? referenceNo.trim() : existingReturn.referenceNo;
  existingReturn.returnDate = returnDate ? toBDDateKeepTime(returnDate, existingReturn.returnDate) : existingReturn.returnDate;
  existingReturn.customerId = targetCustomer._id;
  existingReturn.customerName = targetCustomer.name || targetCustomer.customerName;
  existingReturn.warehouseId = targetWarehouse._id;
  existingReturn.warehouseName = targetWarehouse.name;
  // SAVING RULE: business from the memo's products (new lines if sent, otherwise the saved ones)
  existingReturn.businessType = await deriveBusinessFromLines(
    Array.isArray(req.body.items) && req.body.items.length ? req.body.items : existingReturn.items,
    businessFallback(req, businessType, existingReturn.businessType)
  );
  existingReturn.returnStatus = newReturnStatus;
  existingReturn.items = processedItems;
  existingReturn.totalQuantity = totalQuantity;
  existingReturn.subtotal = Math.round(subtotal * 100) / 100;
  existingReturn.otherCharges = otherChargesVal;
  existingReturn.discountOnAll = discOnAllVal;
  existingReturn.discountOnAllType = discOnAllType;
  existingReturn.discountOnAllAmount = Math.round(discountOnAllAmount * 100) / 100;
  existingReturn.roundOff = roundOffVal;
  existingReturn.grandTotal = grandTotal;
  existingReturn.paidAmount = totalRefundSoFar;
  existingReturn.dueAmount = dueAmount;
  existingReturn.paymentStatus = paymentStatus;
  if (note !== undefined) existingReturn.note = note.trim();

  await existingReturn.save();

  // 7. Update Customer return due
  await reconcileCustomerWithInvoices(targetCustomer._id); // balances + memo allocations from the ledger
  if (prevCustomer && String(prevCustomer._id) !== String(targetCustomer._id)) {
    await reconcileCustomerWithInvoices(prevCustomer._id);
  }

  await syncMemoPaymentsBusiness(existingReturn, existingReturn.businessType);
  // The return's own refund rows follow its customer and warehouse
  {
    const refundIds = (existingReturn.payments || []).map((p) => p.partyPaymentId).filter(Boolean);
    if (refundIds.length) {
      await PartyPayment.updateMany(
        { _id: { $in: refundIds } },
        { $set: { partyId: targetCustomer._id, partyName: targetCustomer.name || targetCustomer.customerName } }
      );
      // warehouse / company: only rows that already carry one (old rows: data-fix script only)
      await PartyPayment.updateMany(
        { _id: { $in: refundIds }, warehouseId: { $ne: null } },
        { $set: { adminId: editOwner.adminId, warehouseId: editOwner.warehouseId, warehouseName: editOwner.warehouseName } }
      );
    }
  }
  await syncPartyBusiness(Customer, targetCustomer._id, existingReturn.businessType);
  return res.status(200).json(new apiResponse(200, "Sales return updated successfully", existingReturn));
});

// DELETE /api/v1/sales-returns/:id
export const deleteSalesReturn = asyncHandler(async (req, res) => {
  const { id } = req.params;
  await assertReturnAccess(req, id);
  const salesReturn = await SalesReturn.findById(id);

  if (!salesReturn) {
    throw new apiError(404, "Sales return voucher not found");
  }
  assertOwned(salesReturn, "Sales return");

  // 1. Revert Stock if status was Return
  if (salesReturn.returnStatus === "Return") {
    for (const item of salesReturn.items) {
      const itemDoc = await Item.findById(item.itemId);
      if (itemDoc) {
        if (!itemDoc.name) itemDoc.name = itemDoc.itemName || item.itemName;
        deductStock(itemDoc, salesReturn.warehouseId, item.quantity, { allowNegative: true });
        await itemDoc.save();
      }
    }
  }

  // 1.1 Put any cash refunds back into their cashbox
  for (const pay of salesReturn.payments || []) {
    if (pay.accountId && Number(pay.amount) > 0) {
      await reverseAccountTransaction({ warehouseId: salesReturn.warehouseId, adminId: salesReturn.adminId,
    req,
        accountId: pay.accountId,
        accountName: pay.accountName,
        amount: Number(pay.amount),
        direction: "Out",
      });
    }
  }

  await logDeletion(req, "Sales Return", salesReturn);
  // 2. Remove this return's own PartyPayments (same customer only)
  const refundIds = (salesReturn.payments || []).map((p) => p.partyPaymentId).filter(Boolean);
  await PartyPayment.deleteMany({
    partyType: "Customer",
    partyId: salesReturn.customerId,
    $or: [...(refundIds.length ? [{ _id: { $in: refundIds } }] : []), { referenceInvoiceNo: salesReturn.returnCode, paymentCategory: "ReturnDuePayment" }],
  });

  await SalesReturn.findByIdAndDelete(id);
  // The invoice keeps its "has return" badge only while another return still points to it
  if (salesReturn.saleId && !(await SalesReturn.exists({ saleId: salesReturn.saleId }))) {
    await Sale.updateOne({ _id: salesReturn.saleId }, { $set: { hasReturn: false } });
  }

  // 3. Customer balance + memos from the ledger, AFTER the return is gone. (Before, the credit the
  //    return had put on a memo stayed there after the delete - CU0001: ৳3,550 phantom advance.)
  await reconcileCustomerWithInvoices(salesReturn.customerId);

  return res.status(200).json(new apiResponse(200, "Sales return deleted successfully", { id }));
});

// POST /api/v1/sales-returns/:id/payments (Pay Sales Return Modal sales-return-5.png)
export const addSalesReturnPayment = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const {
    amount,
    paymentDate = new Date(),
    paymentTypeId,
    paymentTypeName = "Cash",
    note = "",
  } = req.body;

  const paymentVal = Number(amount);
  if (!paymentVal || paymentVal <= 0) {
    throw new apiError(400, "A valid positive refund payment amount is required");
  }

  const salesReturn = await findVisible(req, SalesReturn, id);
  if (!salesReturn) {
    throw new apiError(404, "Sales return voucher not found");
  }
  assertOwned(salesReturn, "Sales return");

  if (salesReturn.dueAmount <= 0) {
    throw new apiError(400, "This return voucher has already been fully refunded");
  }

  const customer = await Customer.findById(salesReturn.customerId);
  if (!customer) {
    throw new apiError(404, "Customer not found");
  }

  if (paymentVal > salesReturn.dueAmount + 0.001) {
    throw new apiError(400, `Refund exceeds remaining return due (৳${salesReturn.dueAmount})`);
  }
  // Cash refund <= what the customer actually paid on the linked memo, net of every refund so far
  if (salesReturn.saleId) {
    const linkedSale = await Sale.findById(salesReturn.saleId).lean();
    if (linkedSale) {
      const allReturns = await SalesReturn.find({ saleId: linkedSale._id }).lean();
      const cap = cashRefundCap(salePaidByCustomer(linkedSale), allReturns);
      if (paymentVal > cap + 0.001) {
        throw new apiError(
          400,
          `নগদ ফেরত সর্বোচ্চ ৳${cap} (মেমো ${linkedSale.salesCode}-এ গ্রাহক যা পরিশোধ করেছে)। (Cash refund cannot exceed ৳${cap} actually paid on ${linkedSale.salesCode}.)`
        );
      }
    }
  }

  // Cash refunded to the customer leaves the warehouse cashbox
  const accInfo = await recordAccountTransaction({
    req,
    accountId: req.body.accountId,
    accountName: req.body.accountName,
    amount: paymentVal,
    direction: "Out",
    warehouseId: salesReturn.warehouseId,
  });

  const pCode = await generatePaymentCode();
  const partyPayment = await PartyPayment.create({
    paymentCode: pCode,
    paymentDate: toBDDate(paymentDate),
    partyType: "Customer",
    partyId: customer._id,
    partyName: customer.name || customer.customerName,
    businessType: salesReturn.businessType,
    paymentCategory: "ReturnDuePayment",
    direction: "Out",
    amount: paymentVal,
    paymentTypeId: paymentTypeId && mongoose.Types.ObjectId.isValid(paymentTypeId) ? paymentTypeId : null,
    paymentTypeName: paymentTypeName || "Cash",
    accountId: accInfo.accountId,
    accountName: accInfo.accountName,
    referenceInvoiceNo: salesReturn.returnCode,
    note: note.trim() || `Refund settlement for sales return ${salesReturn.returnCode}`,
    adminId: salesReturn.adminId,
    warehouseId: salesReturn.warehouseId,
    warehouseName: salesReturn.warehouseName || "",
    createdBy: req.user ? req.user._id : null,
  });

  const paymentRecord = {
    paymentCode: pCode,
    paymentDate: toBDDate(paymentDate),
    amount: paymentVal,
    accountId: accInfo.accountId,
    accountName: accInfo.accountName,
    paymentTypeId: paymentTypeId && mongoose.Types.ObjectId.isValid(paymentTypeId) ? paymentTypeId : null,
    paymentTypeName: paymentTypeName || "Cash",
    note: note.trim(),
    createdBy: req.user ? req.user._id : null,
    partyPaymentId: partyPayment._id,
  };

  salesReturn.payments.push(paymentRecord);
  salesReturn.paidAmount = Math.round((salesReturn.paidAmount + paymentVal) * 100) / 100;
  salesReturn.dueAmount = Math.max(0, Math.round((salesReturn.dueAmount - paymentVal) * 100) / 100);
  salesReturn.paymentStatus =
    salesReturn.dueAmount <= 0 ? "Paid" : salesReturn.paidAmount > 0 ? "Partial" : "Unpaid";

  await salesReturn.save();

  await reconcileCustomerWithInvoices(customer._id); // refund is a ledger debit: rebuild balances

  return res.status(200).json(
    new apiResponse(200, "Refund payment recorded successfully", {
      salesReturn,
      payment: paymentRecord,
    })
  );
});

// DELETE /api/v1/sales-returns/:id/payments/:paymentId (View Payments Modal sales-return-6.png)
export const deleteSalesReturnPayment = asyncHandler(async (req, res) => {
  const { id, paymentId } = req.params;

  const salesReturn = await findVisible(req, SalesReturn, id);
  if (!salesReturn) {
    throw new apiError(404, "Sales return voucher not found");
  }
  assertOwned(salesReturn, "Sales return");

  const paymentIndex = salesReturn.payments.findIndex(
    (p) => String(p._id) === String(paymentId)
  );
  if (paymentIndex === -1) {
    throw new apiError(404, "Payment record not found on this return voucher");
  }

  const payment = salesReturn.payments[paymentIndex];
  const paymentAmount = payment.amount || 0;

  // Cash refund is put back into the cashbox it left (credit-only adjustments have no account)
  if (payment.accountId && paymentAmount > 0) {
    await reverseAccountTransaction({
    req,
      accountId: payment.accountId,
      accountName: payment.accountName,
      amount: paymentAmount,
      direction: "Out",
    });
  }

  if (payment.partyPaymentId) {
    await PartyPayment.deleteOne({ _id: payment.partyPaymentId, partyType: "Customer", partyId: salesReturn.customerId });
  }

  await logDeletion(req, "Sales Return Payment", payment, { parent: salesReturn, parentCode: salesReturn.returnCode });
  salesReturn.payments.splice(paymentIndex, 1);
  salesReturn.paidAmount = Math.max(0, Math.round((salesReturn.paidAmount - paymentAmount) * 100) / 100);
  salesReturn.dueAmount = Math.round((salesReturn.dueAmount + paymentAmount) * 100) / 100;
  salesReturn.paymentStatus =
    salesReturn.paidAmount >= salesReturn.grandTotal && salesReturn.grandTotal > 0
      ? "Paid"
      : salesReturn.paidAmount > 0
      ? "Partial"
      : "Unpaid";

  await salesReturn.save();
  await reconcileCustomerWithInvoices(salesReturn.customerId); // ledger rebuild

  return res.status(200).json(new apiResponse(200, "Payment deleted successfully", (await SalesReturn.findById(salesReturn._id)) || salesReturn));
});
