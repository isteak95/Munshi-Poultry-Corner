import mongoose from "mongoose";
import { PurchaseReturn } from "../models/purchaseReturn.model.js";
import { Supplier } from "../models/supplier.model.js";
import { Warehouse } from "../models/warehouse.model.js";
import { Item } from "../models/item.model.js";
import { Tax } from "../models/tax.model.js";
import { PartyPayment } from "../models/partyPayment.model.js";
import { generatePaymentCode } from "./supplier.controller.js";
import { recordAccountTransaction, reverseAccountTransaction } from "../utils/accountBalanceHelper.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { apiError } from "../utils/apiError.js";
import { memoOwnPaymentFilter } from "../utils/partyDocs.js";
import { apiResponse } from "../utils/apiResponse.js";
import { scoped, findVisible, resolveOwner, withOwner, assertPartyWarehouse, assertItemsOfCompany, assertOwned } from "../utils/access.js";
import { Purchase } from "../models/purchase.model.js";

/**
 * Ownership of a purchase return (new or edited): warehouse -> company, supplier of that warehouse,
 * company products, and a linked purchase must be the same supplier's purchase of the same warehouse.
 */
const resolvePurchaseReturnOwnership = async (req, { warehouseId, supplierId, purchaseId, items }) => {
  const owner = await resolveOwner(req, warehouseId);
  const supplier = await findVisible(req, Supplier, supplierId);
  if (!supplier) throw new apiError(404, "Supplier not found");
  assertPartyWarehouse(supplier, owner, "Supplier");
  await assertItemsOfCompany(items, owner.adminId);
  if (purchaseId && mongoose.Types.ObjectId.isValid(purchaseId)) {
    const pu = await Purchase.findOne(scoped(req, { _id: purchaseId })).select("supplierId warehouseId purchaseCode").lean();
    if (!pu) throw new apiError(404, "Linked purchase not found");
    if (String(pu.supplierId) !== String(supplier._id) || String(pu.warehouseId) !== String(owner.warehouseId)) {
      throw new apiError(
        400,
        `ক্রয় মেমো ${pu.purchaseCode} এই সাপ্লায়ার / গুদামের নয়। (Purchase ${pu.purchaseCode} belongs to another supplier or warehouse.)`
      );
    }
  }
  return { owner, supplier };
};
import { assertStock, deductStock, restoreStock } from "../utils/stockHelper.js";
import { toBDDate, toBDDateKeepTime, bdStartOfDay, bdEndOfDay } from "../utils/bdTime.js";
import { applySupplierCredit, applySupplierDebit, reconcileSupplierWithPurchases } from "../utils/reconcileHelper.js";
import { buildSearchCondition } from "../utils/searchHelper.js";
import { logDeletion } from "../utils/trashHelper.js";
import {
  resolveLinkedMemo,
  assertReturnQuantities,
  cashRefundCap,
  purchasePaidToSupplier,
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

// Helper to generate next Purchase Return Code PR0001+
export const generatePurchaseReturnCode = async () => {
  const lastReturn = await PurchaseReturn.findOne({ returnCode: /^PR\d+$/i }).sort({ createdAt: -1 });
  if (!lastReturn || !lastReturn.returnCode) return "PR0001";
  const match = lastReturn.returnCode.match(/\d+$/);
  if (!match) return "PR0001";
  const nextNum = parseInt(match[0], 10) + 1;
  return `PR${String(nextNum).padStart(4, "0")}`;
};

// GET /api/v1/purchase-returns
export const getAllPurchaseReturns = asyncHandler(async (req, res) => {
  const {
    businessType,
    warehouseId,
    supplierId,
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


  if (supplierId && mongoose.Types.ObjectId.isValid(supplierId)) {
    query.supplierId = supplierId;
  }

  if (returnStatus && returnStatus !== "all") {
    query.returnStatus = new RegExp(`^${returnStatus}$`, "i");
  }

  if (paymentStatus && paymentStatus !== "all") {
    query.paymentStatus = new RegExp(`^${paymentStatus}$`, "i");
  }

  if (startDate || endDate) {
    query.returnDate = {};
    if (startDate) query.returnDate.$gte = bdStartOfDay(startDate);
    if (endDate) query.returnDate.$lte = bdEndOfDay(endDate);
  }

  if (search) {
    const searchCond = await buildSearchCondition(search, ["returnCode", "originalPurchaseCode", "referenceNo", "supplierName", "warehouseName", "items.itemName", "items.itemCode"], { Model: Supplier, codeField: "supplierCode", idField: "supplierId" });
    if (searchCond) query.$and = [...(query.$and || []), searchCond];
  }

  // ONE visibility rule (Admin / Super Admin: optional ?warehouseId=, Manager: own warehouse only)
  const finalQuery = scoped(req, query, { warehouseId });

  const returns = await PurchaseReturn.find(finalQuery)
    .populate("supplierId", "name mobile email address gstNumber")
    .populate("warehouseId", "name")
    .populate("purchaseId", "purchaseCode purchaseDate grandTotal")
    .populate("createdBy", "name email username roleName")
    .populate("adminId", "name username email")
    .sort({ returnDate: -1, createdAt: -1 })
    .limit(Number(limit))
    .skip((Number(page) - 1) * Number(limit));

  const total = await PurchaseReturn.countDocuments(finalQuery);

  // Compute summary totals matching purchases-return-2.png
  const allMatching = await PurchaseReturn.find(finalQuery);
  const summary = allMatching.reduce(
    (acc, curr) => {
      acc.totalReturnInvoices += 1;
      acc.totalReturnAmount += curr.grandTotal || 0;
      acc.totalPaidAmount += curr.paidAmount || 0;
      acc.totalReturnDue += curr.dueAmount || 0;
      return acc;
    },
    {
      totalReturnInvoices: 0,
      totalReturnAmount: 0,
      totalPaidAmount: 0,
      totalReturnDue: 0,
    }
  );

  return res.status(200).json(
    new apiResponse(200, "Purchase returns retrieved successfully", {
      returns,
      total,
      summary,
      page: Number(page),
      totalPages: Math.ceil(total / Number(limit)),
    })
  );
});

// GET /api/v1/purchase-returns/:id
export const getPurchaseReturnById = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const query = scoped(req, { _id: id });

  const returnDoc = await PurchaseReturn.findOne(query)
    .populate("supplierId", "name mobile phone email address city state country gstNumber taxNumber")
    .populate("warehouseId", "name address mobile email")
    .populate("purchaseId", "purchaseCode purchaseDate grandTotal")
    .populate("items.itemId", "name itemCode sku currentStock purchasePrice salesPrice unitId")
    .populate("createdBy", "name email")
    .populate("payments.createdBy", "name email");

  if (!returnDoc) {
    throw new apiError(404, "Purchase return record not found");
  }

  return res.status(200).json(new apiResponse(200, "Purchase return retrieved successfully", returnDoc));
});

// POST /api/v1/purchase-returns
export const createPurchaseReturn = asyncHandler(async (req, res) => {
  const {
    returnCode,
    purchaseId = null,
    originalPurchaseCode = "",
    referenceNo = "",
    returnDate = new Date(),
    supplierId,
    supplierName,
    warehouseId,
    warehouseName,
    businessType,
    returnStatus = "Return",
    items = [],
    otherCharges = 0,
    discountOnAll = 0,
    discountOnAllType = "Fixed",
    roundOff = 0,
    paidAmount = 0, // Refund received from supplier upfront
    paymentTypeId = null,
    paymentTypeName = "Cash",
    paymentNote = "",
    note = "",
    returnReason = "",
  } = req.body;

  if (!supplierId || !mongoose.Types.ObjectId.isValid(supplierId)) {
    throw new apiError(400, "A valid Supplier is required");
  }

  if (!warehouseId || !mongoose.Types.ObjectId.isValid(warehouseId)) {
    throw new apiError(400, "A valid Warehouse is required");
  }

  if (!Array.isArray(items) || items.length === 0) {
    throw new apiError(400, "At least one item must be added for return");
  }

  // Ownership (warehouse -> company) + supplier / linked purchase of the same warehouse (D3)
  const { owner, supplier } = await resolvePurchaseReturnOwnership(req, { warehouseId, supplierId, purchaseId, items });

  // Link to the original purchase: the chosen one, else the memo number of this supplier + warehouse
  // (unknown number -> rejected). Linked returns obey the quantity and cash-refund limits.
  const linkedPurchase = await resolveLinkedMemo(req, {
    Model: Purchase,
    id: purchaseId,
    code: originalPurchaseCode,
    codeField: "purchaseCode",
    partyField: "supplierId",
    partyId: supplier._id,
    warehouseId: owner.warehouseId,
    label: "Purchase",
  });
  const otherReturns = linkedPurchase ? await PurchaseReturn.find({ purchaseId: linkedPurchase._id }).lean() : [];
  if (linkedPurchase && returnStatus === "Return") {
    assertReturnQuantities({ memo: linkedPurchase, memoCode: linkedPurchase.purchaseCode, otherReturns, items });
  }

  const warehouse = await Warehouse.findById(owner.warehouseId);
  if (!warehouse) throw new apiError(404, "Warehouse not found");

  let finalReturnCode = returnCode && returnCode.trim() ? returnCode.trim() : await generatePurchaseReturnCode();
  const existing = await PurchaseReturn.findOne({ returnCode: finalReturnCode });
  if (existing) {
    finalReturnCode = await generatePurchaseReturnCode();
  }

  // SAVING RULE: the business comes from the memo's own products (all poultry / all medicine / mixed
  // -> "both"); the active business is only the fallback when no line can be classified
  const resolvedBusinessType = await deriveBusinessFromLines(items, businessFallback(req, businessType, supplier.businessType));

  // Calculate items
  let subtotal = 0;
  let totalQuantity = 0;
  const processedItems = [];

  for (const row of items) {
    const qty = Number(row.quantity) || 0;
    const price = Number(row.purchasePrice) || 0;
    if (qty <= 0) {
      throw new apiError(400, `Invalid return quantity for item ${row.itemName || "Row"}`);
    }

    const discountVal = Number(row.discount) || 0;
    const priceAfterDiscount = Math.max(0, price * qty - discountVal);
    const taxPercentage = Number(row.taxPercentage) || 0;
    const taxAmount = (priceAfterDiscount * taxPercentage) / 100;
    const lineTotal = priceAfterDiscount + taxAmount;
    const unitCost = qty > 0 ? lineTotal / qty : price;

    subtotal += lineTotal;
    totalQuantity += qty;

    processedItems.push({
      itemId: row.itemId,
      itemName: row.itemName || "Item",
      itemCode: row.itemCode || "",
      unitName: row.unitName || "Piece",
      brandName: String(row.brandName || "").trim(),
      categoryName: String(row.categoryName || "").trim(),
      lotNumber: row.lotNumber || "",
      expiryDate: row.expiryDate ? new Date(row.expiryDate) : null,
      reason: (row.reason || "").trim(),
      quantity: qty,
      purchasePrice: price,
      discount: discountVal,
      taxPercentage,
      taxAmount: Math.round(taxAmount * 100) / 100,
      unitCost: Math.round(unitCost * 100) / 100,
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

  if (returnStatus === "Return") {
    const need = new Map();
    for (const it of processedItems) need.set(String(it.itemId), (need.get(String(it.itemId)) || 0) + it.quantity);
    for (const [iid, q] of need) {
      const doc = await Item.findById(iid);
      if (!doc) throw new apiError(404, "Product not found");
      assertStock(doc, warehouse._id, q, doc.name || doc.itemName);
    }
  }

  // Cash refund received <= what we actually paid on the linked purchase (net of earlier refunds);
  // the rest is not taken as cash - it stays as supplier credit (reduces what we owe).
  const requestedRefund = Math.min(grandTotal, Number(paidAmount) || 0);
  const refundAllowed = linkedPurchase ? cashRefundCap(purchasePaidToSupplier(linkedPurchase), otherReturns) : requestedRefund;
  const initialRefundReceived = Math.round(Math.min(requestedRefund, refundAllowed) * 100) / 100;
  const dueAmount = Math.max(0, Math.round((grandTotal - initialRefundReceived) * 100) / 100);

  const paymentStatus =
    initialRefundReceived >= grandTotal && grandTotal > 0
      ? "Paid"
      : initialRefundReceived > 0
      ? "Partial"
      : "Unpaid";

  const paymentsList = [];
  let partyPaymentRecord = null;

  if (initialRefundReceived > 0) {
    const accInfo = await recordAccountTransaction({
    req,
      accountId: req.body.accountId,
      accountName: req.body.accountName,
      amount: initialRefundReceived,
      direction: "In",
      warehouseId: warehouse._id,
    });

    const pCode = await generatePaymentCode();
    partyPaymentRecord = await PartyPayment.create(withOwner(req, owner, {
      paymentCode: pCode,
      paymentDate: toBDDate(returnDate),
      partyType: "Supplier",
      partyId: supplier._id,
      partyName: supplier.name || supplier.supplierName,
      businessType: resolvedBusinessType,
      paymentCategory: "ReturnDuePayment",
      direction: "In", // Refund received into store
      amount: initialRefundReceived,
      accountId: accInfo.accountId,
      accountName: accInfo.accountName,
      paymentTypeId: paymentTypeId && mongoose.Types.ObjectId.isValid(paymentTypeId) ? paymentTypeId : null,
      paymentTypeName: paymentTypeName || "Cash",
      referenceInvoiceNo: finalReturnCode,
      note: paymentNote || `Initial refund received for return ${finalReturnCode}`,
    }));

    paymentsList.push({
      paymentCode: pCode,
      paymentDate: toBDDate(returnDate),
      amount: initialRefundReceived,
      accountId: accInfo.accountId,
      accountName: accInfo.accountName,
      paymentTypeId: paymentTypeId && mongoose.Types.ObjectId.isValid(paymentTypeId) ? paymentTypeId : null,
      paymentTypeName: paymentTypeName || "Cash",
      note: paymentNote || "",
      createdBy: req.user ? req.user._id : null,
      partyPaymentId: partyPaymentRecord._id,
    });
  }

  // Create Return Document
  const newReturn = await PurchaseReturn.create(withOwner(req, owner, {
    returnCode: finalReturnCode,
    purchaseId: linkedPurchase ? linkedPurchase._id : null,
    originalPurchaseCode: linkedPurchase ? linkedPurchase.purchaseCode : originalPurchaseCode.trim(),
    referenceNo: referenceNo.trim(),
    returnDate: toBDDate(returnDate),
    supplierId: supplier._id,
    supplierName: supplier.name || supplier.supplierName,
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
    paidAmount: initialRefundReceived,
    dueAmount,
    paymentStatus,
    payments: paymentsList,
    note: note.trim(),
    returnReason: String(returnReason || "").trim(),
  }));

  // If status is Return, deduct stock
  if (returnStatus === "Return") {
    for (const item of processedItems) {
      const itemDoc = await Item.findById(item.itemId);
      if (itemDoc) {
        deductStock(itemDoc, warehouse._id, item.quantity, { label: item.itemName });
        await itemDoc.save();
      }
    }
  }

  // Update Supplier Return Due balance
  // Return value directly reduces supplier due (surplus becomes advance/deposit)
  applySupplierCredit(supplier, dueAmount);
  await supplier.save();
  // The return credit settles the supplier's open purchase memos (oldest first)
  await reconcileSupplierWithPurchases(supplier._id);

  await syncPartyBusiness(Supplier, supplier._id, resolvedBusinessType);
  const capNote = linkedPurchase ? refundCapNote(requestedRefund, initialRefundReceived, linkedPurchase.purchaseCode) : "";
  return res.status(201).json(new apiResponse(201, `Purchase return created successfully.${capNote}`, newReturn));
});

// PUT /api/v1/purchase-returns/:id
export const updatePurchaseReturn = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const existingReturn = await findVisible(req, PurchaseReturn, id);
  if (!existingReturn) {
    throw new apiError(404, "Purchase return not found");
  }
  assertOwned(existingReturn, "Purchase return");
  const { owner: editOwner } = await resolvePurchaseReturnOwnership(req, {
    warehouseId: mongoose.Types.ObjectId.isValid(req.body.warehouseId) ? req.body.warehouseId : existingReturn.warehouseId,
    supplierId: mongoose.Types.ObjectId.isValid(req.body.supplierId) ? req.body.supplierId : existingReturn.supplierId,
    purchaseId: existingReturn.purchaseId,
    items: Array.isArray(req.body.items) ? req.body.items : existingReturn.items,
  });
  if (String(editOwner.adminId) !== String(existingReturn.adminId)) {
    throw new apiError(400, "ফেরতটি অন্য কোম্পানির গুদামে সরানো যাবে না। (A return cannot move to another company.)");
  }

  // Linked purchase: the edited quantities must still fit (memo quantity - other returns of that memo)
  if (existingReturn.purchaseId) {
    const linkedPurchase = await Purchase.findById(existingReturn.purchaseId).lean();
    const editStatus = String(req.body.returnStatus || existingReturn.returnStatus || "Return");
    if (linkedPurchase && editStatus === "Return") {
      const otherReturns = await PurchaseReturn.find({ purchaseId: linkedPurchase._id, _id: { $ne: existingReturn._id } }).lean();
      assertReturnQuantities({
        memo: linkedPurchase,
        memoCode: linkedPurchase.purchaseCode,
        otherReturns,
        items: Array.isArray(req.body.items) && req.body.items.length ? req.body.items : existingReturn.items,
      });
    }
  }

  const {
    referenceNo,
    returnDate,
    supplierId,
    businessType,
    returnStatus = existingReturn.returnStatus,
    items = existingReturn.items,
    otherCharges = existingReturn.otherCharges,
    discountOnAll = existingReturn.discountOnAll,
    discountOnAllType = existingReturn.discountOnAllType,
    roundOff = existingReturn.roundOff,
    note = existingReturn.note,
  } = req.body;

  // 1. Restore previous stock if old status was Return
  if (existingReturn.returnStatus === "Return") {
    for (const oldItem of existingReturn.items) {
      const itemDoc = await Item.findById(oldItem.itemId);
      if (itemDoc) {
        restoreStock(itemDoc, existingReturn.warehouseId, oldItem.quantity);
        await itemDoc.save();
      }
    }
  }

  // 2. Reverse previous supplier return due
  const oldSupplier = await Supplier.findById(existingReturn.supplierId);
  if (oldSupplier) {
    applySupplierDebit(oldSupplier, existingReturn.dueAmount);
    await oldSupplier.save();
  }

  // 3. Resolve Supplier and Warehouse
  const targetSupplierId = supplierId || existingReturn.supplierId;
  const supplier = await Supplier.findById(targetSupplierId);
  if (!supplier) throw new apiError(404, "Supplier not found");

  const warehouse = await Warehouse.findById(editOwner.warehouseId);
  if (!warehouse) throw new apiError(404, "Warehouse not found");

  // 4. Calculate line items
  let subtotal = 0;
  let totalQuantity = 0;
  const processedItems = [];

  for (const row of items) {
    const qty = Number(row.quantity) || 0;
    const price = Number(row.purchasePrice) || 0;
    if (qty <= 0) continue;

    const discountVal = Number(row.discount) || 0;
    const priceAfterDiscount = Math.max(0, price * qty - discountVal);
    const taxPercentage = Number(row.taxPercentage) || 0;
    const taxAmount = (priceAfterDiscount * taxPercentage) / 100;
    const lineTotal = priceAfterDiscount + taxAmount;
    const unitCost = qty > 0 ? lineTotal / qty : price;

    subtotal += lineTotal;
    totalQuantity += qty;

    processedItems.push({
      itemId: row.itemId,
      itemName: row.itemName || "Item",
      itemCode: row.itemCode || "",
      unitName: row.unitName || "Piece",
      brandName: String(row.brandName || "").trim(),
      categoryName: String(row.categoryName || "").trim(),
      lotNumber: row.lotNumber || "",
      expiryDate: row.expiryDate ? new Date(row.expiryDate) : null,
      reason: (row.reason || "").trim(),
      quantity: qty,
      purchasePrice: price,
      discount: discountVal,
      taxPercentage,
      taxAmount: Math.round(taxAmount * 100) / 100,
      unitCost: Math.round(unitCost * 100) / 100,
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

  const currentRefund = existingReturn.paidAmount || 0;
  const dueAmount = Math.max(0, Math.round((grandTotal - currentRefund) * 100) / 100);
  const paymentStatus =
    currentRefund >= grandTotal && grandTotal > 0 ? "Paid" : currentRefund > 0 ? "Partial" : "Unpaid";

  existingReturn.referenceNo = referenceNo !== undefined ? referenceNo : existingReturn.referenceNo;
  if (returnDate) existingReturn.returnDate = toBDDateKeepTime(returnDate, existingReturn.returnDate);
  existingReturn.supplierId = supplier._id;
  existingReturn.supplierName = supplier.name || supplier.supplierName;
  existingReturn.warehouseId = warehouse._id;
  existingReturn.warehouseName = warehouse.name;
  // SAVING RULE: business from the memo's products (new lines if sent, otherwise the saved ones)
  existingReturn.businessType = await deriveBusinessFromLines(
    Array.isArray(req.body.items) && req.body.items.length ? req.body.items : existingReturn.items,
    businessFallback(req, businessType, existingReturn.businessType)
  );
  existingReturn.returnStatus = returnStatus;
  existingReturn.items = processedItems;
  existingReturn.totalQuantity = totalQuantity;
  existingReturn.subtotal = Math.round(subtotal * 100) / 100;
  existingReturn.otherCharges = otherChargesVal;
  existingReturn.discountOnAll = discOnAllVal;
  existingReturn.discountOnAllType = discountOnAllType;
  existingReturn.discountOnAllAmount = Math.round(discountOnAllAmount * 100) / 100;
  existingReturn.roundOff = roundOffVal;
  existingReturn.grandTotal = grandTotal;
  existingReturn.dueAmount = dueAmount;
  existingReturn.paymentStatus = paymentStatus;
  existingReturn.note = note !== undefined ? note : existingReturn.note;
  if (req.body.returnReason !== undefined) existingReturn.returnReason = String(req.body.returnReason || "").trim();

  await existingReturn.save();

  // Deduct stock if new status is Return
  if (returnStatus === "Return") {
    for (const item of processedItems) {
      const itemDoc = await Item.findById(item.itemId);
      if (itemDoc) {
        deductStock(itemDoc, warehouse._id, item.quantity, { label: item.itemName });
        await itemDoc.save();
      }
    }
  }

  // Update supplier return due
  applySupplierCredit(supplier, dueAmount);
  await supplier.save();
  await reconcileSupplierWithPurchases(supplier._id);
  if (oldSupplier && String(oldSupplier._id) !== String(supplier._id)) {
    await reconcileSupplierWithPurchases(oldSupplier._id);
  }

  await syncMemoPaymentsBusiness(existingReturn, existingReturn.businessType);
  // The return's own refund rows follow its supplier and warehouse
  {
    const payIds = (existingReturn.payments || []).map((p) => p.partyPaymentId).filter(Boolean);
    if (payIds.length) {
      await PartyPayment.updateMany(
        { _id: { $in: payIds } },
        { $set: { partyId: supplier._id, partyName: supplier.name || supplier.supplierName } }
      );
      // warehouse / company: only rows that already carry one (old rows: data-fix script only)
      await PartyPayment.updateMany(
        { _id: { $in: payIds }, warehouseId: { $ne: null } },
        { $set: { adminId: editOwner.adminId, warehouseId: editOwner.warehouseId, warehouseName: editOwner.warehouseName } }
      );
    }
  }
  await syncPartyBusiness(Supplier, supplier._id, existingReturn.businessType);
  return res.status(200).json(new apiResponse(200, "Purchase return updated successfully", existingReturn));
});

// DELETE /api/v1/purchase-returns/:id
export const deletePurchaseReturn = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const returnDoc = await findVisible(req, PurchaseReturn, id);
  if (!returnDoc) {
    throw new apiError(404, "Purchase return not found");
  }
  assertOwned(returnDoc, "Purchase return");

  // 1. Restore stock if Return
  if (returnDoc.returnStatus === "Return") {
    for (const item of returnDoc.items) {
      const itemDoc = await Item.findById(item.itemId);
      if (itemDoc) {
        restoreStock(itemDoc, returnDoc.warehouseId, item.quantity);
        await itemDoc.save();
      }
    }
  }

  // 2. Reverse Supplier Return Due
  const supplier = await Supplier.findById(returnDoc.supplierId);
  if (supplier) {
    applySupplierDebit(supplier, returnDoc.dueAmount);
    await supplier.save();
    await reconcileSupplierWithPurchases(supplier._id);
  }

  // 3. Reverse Account transactions for all refund payments received
  for (const pay of returnDoc.payments || []) {
    if (pay.amount > 0) {
      await reverseAccountTransaction({ warehouseId: returnDoc.warehouseId, adminId: returnDoc.adminId,
    req,
        accountId: pay.accountId,
        accountName: pay.accountName,
        amount: pay.amount,
        direction: "In",
      });
    }
  }

  await logDeletion(req, "Purchase Return", returnDoc);
  // 4. Remove PartyPayment records
  // Only THIS return's own refund rows (by id / code, same supplier) - never another company's or
  // another supplier's row that happens to carry the same reference number
  await PartyPayment.deleteMany(memoOwnPaymentFilter("Supplier", returnDoc.supplierId, returnDoc.payments));

  // 5. Delete document
  await PurchaseReturn.findByIdAndDelete(id);

  return res.status(200).json(new apiResponse(200, "Purchase return deleted successfully", null));
});

// POST /api/v1/purchase-returns/:id/payments (Pay Now / Receive Refund Modal - purchases-return-6.png)
export const addPurchaseReturnPayment = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const {
    amount,
    paymentDate = new Date(),
    paymentTypeId = null,
    paymentTypeName = "Cash",
    note = "",
  } = req.body;

  const payAmt = Number(amount);
  if (!payAmt || payAmt <= 0) {
    throw new apiError(400, "Refund amount must be greater than zero");
  }

  const returnDoc = await findVisible(req, PurchaseReturn, id);
  if (!returnDoc) {
    throw new apiError(404, "Purchase return not found");
  }
  assertOwned(returnDoc, "Purchase return");

  if (returnDoc.dueAmount <= 0) {
    throw new apiError(400, "This return invoice is already fully refunded/settled");
  }

  let actualRefund = Math.min(payAmt, returnDoc.dueAmount);
  // Cash refund <= what we actually paid on the linked purchase, net of every refund so far
  if (returnDoc.purchaseId) {
    const linkedPurchase = await Purchase.findById(returnDoc.purchaseId).lean();
    if (linkedPurchase) {
      const allReturns = await PurchaseReturn.find({ purchaseId: linkedPurchase._id }).lean();
      const cap = cashRefundCap(purchasePaidToSupplier(linkedPurchase), allReturns);
      if (actualRefund > cap + 0.001) {
        throw new apiError(
          400,
          `নগদ ফেরত সর্বোচ্চ ৳${cap} (মেমো ${linkedPurchase.purchaseCode}-এ আমরা যা পরিশোধ করেছি)। (Cash refund cannot exceed ৳${cap} actually paid on ${linkedPurchase.purchaseCode}.)`
        );
      }
    }
  }

  // Record Account balance (Inflow)
  const accInfo = await recordAccountTransaction({
    req,
    accountId: req.body.accountId,
    accountName: req.body.accountName,
    amount: actualRefund,
    direction: "In",
    warehouseId: returnDoc.warehouseId,
  });

  const pCode = await generatePaymentCode();

  // Create PartyPayment Record: Supplier refunds money back into business (direction: "In")
  const partyPayment = await PartyPayment.create(withOwner(req, { adminId: returnDoc.adminId, warehouseId: returnDoc.warehouseId, warehouseName: returnDoc.warehouseName }, {
    paymentCode: pCode,
    paymentDate: toBDDate(paymentDate),
    partyType: "Supplier",
    partyId: returnDoc.supplierId,
    partyName: returnDoc.supplierName,
    businessType: returnDoc.businessType,
    paymentCategory: "ReturnDuePayment",
    direction: "In",
    amount: actualRefund,
    accountId: accInfo.accountId,
    accountName: accInfo.accountName,
    paymentTypeId: paymentTypeId && mongoose.Types.ObjectId.isValid(paymentTypeId) ? paymentTypeId : null,
    paymentTypeName: paymentTypeName || "Cash",
    referenceInvoiceNo: returnDoc.returnCode,
    note: note ? note.trim() : `Refund settlement for purchase return ${returnDoc.returnCode}`,
  }));

  const newPaymentObj = {
    paymentCode: pCode,
    paymentDate: toBDDate(paymentDate),
    amount: actualRefund,
    accountId: accInfo.accountId,
    accountName: accInfo.accountName,
    paymentTypeId: paymentTypeId && mongoose.Types.ObjectId.isValid(paymentTypeId) ? paymentTypeId : null,
    paymentTypeName: paymentTypeName || "Cash",
    note: note ? note.trim() : "",
    createdBy: req.user ? req.user._id : null,
    partyPaymentId: partyPayment._id,
  };

  returnDoc.payments.push(newPaymentObj);
  returnDoc.paidAmount = Math.round((returnDoc.paidAmount + actualRefund) * 100) / 100;
  returnDoc.dueAmount = Math.max(0, Math.round((returnDoc.grandTotal - returnDoc.paidAmount) * 100) / 100);
  returnDoc.paymentStatus =
    returnDoc.dueAmount <= 0 ? "Paid" : returnDoc.paidAmount > 0 ? "Partial" : "Unpaid";

  await returnDoc.save();

  // Deduct from supplier purchaseReturnDue
  const supplier = await Supplier.findById(returnDoc.supplierId);
  if (supplier) {
    // Cash refund received replaces the credit previously applied to the supplier account
    applySupplierDebit(supplier, actualRefund);
    await supplier.save();
    await reconcileSupplierWithPurchases(supplier._id);
  }

  return res.status(201).json(
    new apiResponse(201, `Refund of ৳ ${actualRefund.toLocaleString()} received and recorded successfully`, {
      returnDoc,
      payment: newPaymentObj,
    })
  );
});

// DELETE /api/v1/purchase-returns/:id/payments/:paymentId (View Payments Modal - purchases-return-5.png)
export const deletePurchaseReturnPayment = asyncHandler(async (req, res) => {
  const { id, paymentId } = req.params;

  const returnDoc = await findVisible(req, PurchaseReturn, id);
  if (!returnDoc) {
    throw new apiError(404, "Purchase return not found");
  }
  assertOwned(returnDoc, "Purchase return");

  const paymentIndex = returnDoc.payments.findIndex((p) => String(p._id) === String(paymentId));
  if (paymentIndex === -1) {
    throw new apiError(404, "Payment record not found on this return");
  }

  const payment = returnDoc.payments[paymentIndex];
  const revAmount = payment.amount || 0;

  // Reverse Account balance (Inflow reversed)
  await reverseAccountTransaction({
    req,
    accountId: payment.accountId,
    accountName: payment.accountName,
    amount: revAmount,
    direction: "In",
  });

  if (payment.partyPaymentId) {
    await PartyPayment.findByIdAndDelete(payment.partyPaymentId);
  } else {
    await PartyPayment.findOneAndDelete({ paymentCode: payment.paymentCode });
  }

  await logDeletion(req, "Purchase Return Payment", payment, { parent: returnDoc, parentCode: returnDoc.returnCode });
  returnDoc.payments.splice(paymentIndex, 1);
  returnDoc.paidAmount = Math.max(0, Math.round((returnDoc.paidAmount - revAmount) * 100) / 100);
  returnDoc.dueAmount = Math.max(0, Math.round((returnDoc.grandTotal - returnDoc.paidAmount) * 100) / 100);
  returnDoc.paymentStatus =
    returnDoc.paidAmount >= returnDoc.grandTotal && returnDoc.grandTotal > 0
      ? "Paid"
      : returnDoc.paidAmount > 0
      ? "Partial"
      : "Unpaid";

  await returnDoc.save();

  const supplier = await Supplier.findById(returnDoc.supplierId);
  if (supplier) {
    applySupplierCredit(supplier, revAmount);
    await supplier.save();
    await reconcileSupplierWithPurchases(supplier._id);
  }

  return res.status(200).json(
    new apiResponse(200, "Refund payment deleted and return due balance restored successfully", returnDoc)
  );
});
