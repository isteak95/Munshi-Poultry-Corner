import mongoose from "mongoose";
import { Purchase } from "../models/purchase.model.js";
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
import { scoped, findVisible, resolveOwner, withOwner, assertPartyWarehouse, assertItemsOfCompany, warehouseOf, assertOwned } from "../utils/access.js";
import { buildSearchCondition } from "../utils/searchHelper.js";
import { addStock, removePurchaseStock, assertPurchaseRemovable, getWarehouseQty } from "../utils/stockHelper.js";
import { toBDDate, toBDDateKeepTime, bdStartOfDay, bdEndOfDay } from "../utils/bdTime.js";
import { logDeletion } from "../utils/trashHelper.js";
import { logEdit, editSnapshot } from "../utils/editHelper.js";
import { reconcileSupplierWithPurchases, releaseSupplierPurchaseDue } from "../utils/reconcileHelper.js";
import {
  buildBusinessDocCondition,
  requestBusiness,
  deriveBusinessFromLines,
  businessFallback,
  syncPartyBusiness,
  syncMemoPaymentsBusiness,
} from "../utils/businessFilterHelper.js";

const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

// Brand / Category / stock-before-purchase snapshot stored on every purchase line
const describePurchaseItem = async (row, warehouseId) => {
  const doc = mongoose.Types.ObjectId.isValid(String(row.itemId || ""))
    ? await Item.findById(row.itemId).populate("brandId", "name").populate("categoryId", "name")
    : null;
  const stockNow = doc ? getWarehouseQty(doc, warehouseId) : 0;
  return {
    brandName: doc?.brandId?.name || row.brandName || "",
    categoryName: doc?.categoryId?.name || row.categoryName || "",
    stockNow,
  };
};

// Helper to generate next Purchase Code PU0001+
export const generatePurchaseCode = async () => {
  const purchases = await Purchase.find({ purchaseCode: /^PU\d+$/i }, { purchaseCode: 1 });
  let maxNum = 0;
  for (const p of purchases) {
    const match = p.purchaseCode?.match(/\d+$/);
    if (match) {
      const num = parseInt(match[0], 10);
      if (num > maxNum) maxNum = num;
    }
  }
  return `PU${String(maxNum + 1).padStart(4, "0")}`;
};

// GET /api/v1/purchases
export const getAllPurchases = asyncHandler(async (req, res) => {
  const {
    businessType,
    warehouseId,
    supplierId,
    purchaseStatus,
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

  if (purchaseStatus && purchaseStatus !== "all") {
    query.purchaseStatus = new RegExp(`^${purchaseStatus}$`, "i");
  }

  if (paymentStatus && paymentStatus !== "all") {
    query.paymentStatus = new RegExp(`^${paymentStatus}$`, "i");
  }

  if (startDate || endDate) {
    query.purchaseDate = {};
    if (startDate) query.purchaseDate.$gte = bdStartOfDay(startDate);
    if (endDate) query.purchaseDate.$lte = bdEndOfDay(endDate);
  }

  if (search) {
    const searchCond = await buildSearchCondition(search, ["purchaseCode", "referenceNo", "supplierName", "warehouseName", "items.itemName", "items.itemCode"], { Model: Supplier, codeField: "supplierCode", idField: "supplierId" });
    if (searchCond) query.$and = [...(query.$and || []), searchCond];
  }

  // ONE visibility rule (Admin / Super Admin: optional ?warehouseId=, Manager: own warehouse only)
  const finalQuery = scoped(req, query, { warehouseId });

  const purchases = await Purchase.find(finalQuery)
    .populate("supplierId", "name mobile email address gstNumber")
    .populate("warehouseId", "name")
    .populate("createdBy", "name email username roleName")
    .populate("adminId", "name username email")
    .sort({ purchaseDate: -1, createdAt: -1 })
    .limit(Number(limit))
    .skip((Number(page) - 1) * Number(limit));

  const total = await Purchase.countDocuments(finalQuery);

  // Compute summary totals matching purchases-2.png
  const allMatching = await Purchase.find(finalQuery);
  const summary = allMatching.reduce(
    (acc, curr) => {
      acc.totalPurchaseInvoices += 1;
      acc.totalPurchaseAmount += curr.grandTotal || 0;
      acc.totalPaidAmount += curr.paidAmount || 0;
      acc.totalPurchaseDue += curr.dueAmount || 0;
      return acc;
    },
    {
      totalPurchaseInvoices: 0,
      totalPurchaseAmount: 0,
      totalPaidAmount: 0,
      totalPurchaseDue: 0,
    }
  );

  // Linked purchase returns per memo (UI: a memo settled through a return shows "Adjusted by return")
  const returnCounts = new Map(
    (
      await PurchaseReturn.aggregate([
        { $match: { purchaseId: { $in: purchases.map((p) => p._id) }, returnStatus: "Return" } },
        { $group: { _id: "$purchaseId", n: { $sum: 1 } } },
      ])
    ).map((r) => [String(r._id), r.n])
  );

  return res.status(200).json(
    new apiResponse(200, "Purchases retrieved successfully", {
      purchases: purchases.map((p) => ({ ...p.toObject({ virtuals: true }), returnCount: returnCounts.get(String(p._id)) || 0 })),
      total,
      summary,
      page: Number(page),
      totalPages: Math.ceil(total / Number(limit)),
    })
  );
});

// Finds a purchase by id within the ONE visibility rule (utils/access.js)
const scopedPurchaseQuery = (req, id) => scoped(req, { _id: id });

/** Ownership of a purchase: warehouse -> company, supplier of that warehouse, products of that company */
const resolvePurchaseOwnership = async (req, { warehouseId, supplierId, items }) => {
  const owner = await resolveOwner(req, warehouseId);
  const supplier = await findVisible(req, Supplier, supplierId);
  if (!supplier) throw new apiError(404, "Supplier not found");
  assertPartyWarehouse(supplier, owner, "Supplier");
  await assertItemsOfCompany(items, owner.adminId);
  return { owner, supplier };
};

// GET /api/v1/purchases/:id
export const getPurchaseById = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const purchase = await Purchase.findOne(scopedPurchaseQuery(req, id))
    .populate("supplierId", "name mobile phone email address city state country gstNumber taxNumber")
    .populate("warehouseId", "name address mobile email")
    .populate("items.itemId", "name itemCode sku currentStock purchasePrice salesPrice unitId")
    .populate("items.taxId", "name percentage")
    .populate("otherChargesTaxId", "name percentage")
    .populate("createdBy", "name email")
    .populate("payments.createdBy", "name email");

  if (!purchase) {
    throw new apiError(404, "Purchase invoice not found");
  }

  const returnCount = await PurchaseReturn.countDocuments({ purchaseId: purchase._id, returnStatus: "Return" });
  return res.status(200).json(
    new apiResponse(200, "Purchase retrieved successfully", { ...purchase.toObject({ virtuals: true }), returnCount })
  );
});

// POST /api/v1/purchases
export const createPurchase = asyncHandler(async (req, res) => {
  const {
    purchaseCode,
    referenceNo = "",
    purchaseDate = new Date(),
    supplierId,
    supplierName,
    warehouseId,
    warehouseName,
    businessType,
    purchaseStatus = "Received",
    items = [],
    otherCharges = 0,
    otherChargesTaxId = null,
    discountOnAll = 0,
    discountOnAllType = "Fixed",
    roundOff = 0,
    paidAmount = 0,
    paymentTypeId = null,
    paymentTypeName = "Cash",
    paymentNote = "",
    note = "",
  } = req.body;

  if (!supplierId || !mongoose.Types.ObjectId.isValid(supplierId)) {
    throw new apiError(400, "A valid Supplier is required");
  }

  if (!warehouseId || !mongoose.Types.ObjectId.isValid(warehouseId)) {
    throw new apiError(400, "A valid Warehouse is required");
  }

  if (!Array.isArray(items) || items.length === 0) {
    throw new apiError(400, "At least one item must be added to the purchase");
  }

  if (!purchaseDate || isNaN(toBDDate(purchaseDate).getTime())) {
    throw new apiError(400, "Purchase Date is required");
  }
  for (const row of items) {
    if (!row.itemId || !mongoose.Types.ObjectId.isValid(row.itemId)) {
      throw new apiError(400, "Every row must have a valid Product");
    }
    if (purchaseStatus === "Received" && (!row.expiryDate || isNaN(new Date(row.expiryDate).getTime()))) {
      throw new apiError(400, `Expiry Date is required for "${row.itemName || "product"}"`);
    }
  }

  // Ownership (warehouse -> company) + supplier of the same warehouse (D3) + company products
  const { owner, supplier } = await resolvePurchaseOwnership(req, { warehouseId, supplierId, items });

  const warehouse = await Warehouse.findById(owner.warehouseId);
  if (!warehouse) {
    throw new apiError(404, "Warehouse not found");
  }

  const companyAdminId = owner.adminId;

  let finalPurchaseCode = purchaseCode && purchaseCode.trim() ? purchaseCode.trim() : await generatePurchaseCode();
  const existingCode = await Purchase.findOne({ purchaseCode: finalPurchaseCode });
  if (existingCode) {
    finalPurchaseCode = await generatePurchaseCode();
  }

  // SAVING RULE: the business comes from the memo's own products (all poultry / all medicine / mixed
  // -> "both"); the active business is only the fallback when no line can be classified
  const resolvedBusinessType = await deriveBusinessFromLines(items, businessFallback(req, businessType, supplier.businessType));

  // Calculate line items
  let subtotal = 0;
  let totalQuantity = 0;
  const processedItems = [];

  for (const row of items) {
    const qty = Number(row.quantity) || 0;
    const price = Number(row.purchasePrice) || 0;
    if (qty <= 0) {
      throw new apiError(400, `Invalid quantity for item ${row.itemName || "Row"}`);
    }

    const discountVal = Number(row.discount) || 0;
    const discountAmount =
      row.discountType === "Percentage" ? (price * qty * discountVal) / 100 : discountVal;

    const priceAfterDiscount = Math.max(0, price * qty - discountAmount);

    let taxPercentage = Number(row.taxPercentage) || 0;
    let taxName = row.taxName || "";
    if (row.taxId && mongoose.Types.ObjectId.isValid(row.taxId) && !taxPercentage) {
      const taxDoc = await Tax.findById(row.taxId);
      if (taxDoc) {
        taxPercentage = taxDoc.percentage || 0;
        taxName = taxDoc.name || "";
      }
    }

    const taxAmount = (priceAfterDiscount * taxPercentage) / 100;
    const lineTotal = priceAfterDiscount + taxAmount;
    const unitCost = qty > 0 ? lineTotal / qty : price;

    subtotal += lineTotal;
    totalQuantity += qty;

    const info = await describePurchaseItem(row, warehouse._id);

    processedItems.push({
      itemId: row.itemId,
      itemName: row.itemName || "Item",
      itemCode: row.itemCode || "",
      unitName: row.unitName || "Piece",
      brandName: info.brandName,
      categoryName: info.categoryName,
      previousStock: info.stockNow, // stock in this warehouse before this purchase is received
      lotNumber: row.lotNumber || "",
      expiryDate: row.expiryDate ? new Date(row.expiryDate) : null,
      quantity: qty,
      purchasePrice: price,
      discountType: row.discountType || "Percentage",
      discount: discountVal,
      taxId: row.taxId && mongoose.Types.ObjectId.isValid(row.taxId) ? row.taxId : null,
      taxName,
      taxPercentage,
      taxAmount: Math.round(taxAmount * 100) / 100,
      unitCost: Math.round(unitCost * 100) / 100,
      totalAmount: Math.round(lineTotal * 100) / 100,
    });
  }

  // Calculate Other Charges & Tax
  const otherChargesVal = Number(otherCharges) || 0;
  let otherChargesTaxPercentage = 0;
  if (otherChargesTaxId && mongoose.Types.ObjectId.isValid(otherChargesTaxId)) {
    const ocTax = await Tax.findById(otherChargesTaxId);
    if (ocTax) otherChargesTaxPercentage = ocTax.percentage || 0;
  }
  const otherChargesTaxAmount = (otherChargesVal * otherChargesTaxPercentage) / 100;
  const totalOtherCharges = otherChargesVal + otherChargesTaxAmount;

  // Calculate Discount on All
  const discOnAllVal = Number(discountOnAll) || 0;
  const discountOnAllAmount =
    discountOnAllType === "Percentage" ? (subtotal * discOnAllVal) / 100 : discOnAllVal;

  const roundOffVal = Number(roundOff) || 0;
  const rawGrandTotal = subtotal + totalOtherCharges - discountOnAllAmount + roundOffVal;
  const grandTotal = Math.max(0, Math.round(rawGrandTotal * 100) / 100);

  const initialPaid = Math.min(grandTotal, Number(paidAmount) || 0);
  const dueAmount = Math.max(0, Math.round((grandTotal - initialPaid) * 100) / 100);

  const paymentStatus =
    initialPaid >= grandTotal && grandTotal > 0 ? "Paid" : initialPaid > 0 ? "Partial" : "Unpaid";

  const paymentsList = [];
  let partyPaymentRecord = null;

  if (initialPaid > 0) {
    const accInfo = await recordAccountTransaction({
    req,
      accountId: req.body.accountId,
      accountName: req.body.accountName,
      amount: initialPaid,
      direction: "Out",
      warehouseId: warehouse._id,
    });

    const pCode = await generatePaymentCode();
    partyPaymentRecord = await PartyPayment.create({
      paymentCode: pCode,
      paymentDate: toBDDate(purchaseDate),
      partyType: "Supplier",
      partyId: supplier._id,
      partyName: supplier.name || supplier.supplierName,
      businessType: resolvedBusinessType,
      paymentCategory: "DuePayment",
      direction: "Out",
      amount: initialPaid,
      paymentTypeId: paymentTypeId && mongoose.Types.ObjectId.isValid(paymentTypeId) ? paymentTypeId : null,
      paymentTypeName: paymentTypeName || "Cash",
      accountId: accInfo.accountId,
      accountName: accInfo.accountName,
      referenceInvoiceNo: finalPurchaseCode,
      note: paymentNote || `Initial purchase payment for invoice ${finalPurchaseCode}`,
      adminId: companyAdminId,
      warehouseId: owner.warehouseId,
      warehouseName: owner.warehouseName,
      createdBy: req.user ? req.user._id : null,
    });

    paymentsList.push({
      paymentCode: pCode,
      paymentDate: toBDDate(purchaseDate),
      amount: initialPaid,
      paymentTypeId: paymentTypeId && mongoose.Types.ObjectId.isValid(paymentTypeId) ? paymentTypeId : null,
      paymentTypeName: paymentTypeName || "Cash",
      accountId: accInfo.accountId,
      accountName: accInfo.accountName,
      note: paymentNote || "",
      createdBy: req.user ? req.user._id : null,
      partyPaymentId: partyPaymentRecord._id,
    });
  }

  const purchasePayload = withOwner(req, owner, {
    purchaseCode: finalPurchaseCode,
    referenceNo: referenceNo.trim(),
    purchaseDate: toBDDate(purchaseDate),
    supplierId: supplier._id,
    supplierName: supplier.name || supplier.supplierName,
    warehouseId: warehouse._id,
    warehouseName: warehouse.name,
    businessType: resolvedBusinessType,
    purchaseStatus,
    items: processedItems,
    totalQuantity,
    subtotal: Math.round(subtotal * 100) / 100,
    otherCharges: otherChargesVal,
    otherChargesTaxId: otherChargesTaxId && mongoose.Types.ObjectId.isValid(otherChargesTaxId) ? otherChargesTaxId : null,
    otherChargesTaxPercentage,
    otherChargesTaxAmount: Math.round(otherChargesTaxAmount * 100) / 100,
    discountOnAll: discOnAllVal,
    discountOnAllType,
    discountOnAllAmount: Math.round(discountOnAllAmount * 100) / 100,
    roundOff: roundOffVal,
    grandTotal,
    paidAmount: initialPaid,
    dueAmount,
    paymentStatus,
    payments: paymentsList,
    note: note.trim(),
    createdBy: req.user ? req.user._id : null,
  });

  // Create Purchase Document
  const newPurchase = await Purchase.create(purchasePayload);

  // If status is Received, increment stock
  if (purchaseStatus === "Received") {
    for (const item of processedItems) {
      const itemDoc = await Item.findById(item.itemId);
      if (itemDoc) {
        addStock(itemDoc, warehouse._id, item.quantity, {
          purchaseId: newPurchase._id,
          purchaseCode: newPurchase.purchaseCode,
          lotNumber: item.lotNumber,
          createdDate: newPurchase.purchaseDate,
          expiryDate: item.expiryDate,
          purchasePrice: item.purchasePrice,
        });
        if (item.purchasePrice > 0) itemDoc.purchasePrice = item.purchasePrice;

        await itemDoc.save();
      }
    }
  }

  // Update Supplier Balances
  supplier.purchaseDue = (supplier.purchaseDue || 0) + dueAmount;
  supplier.totalPaid = (supplier.totalPaid || 0) + initialPaid;
  await supplier.save();

  // A supplier advance (auto-offset on save) settles this memo right away -> Paid / Partial
  await reconcileSupplierWithPurchases(supplier._id);
  const savedPurchase = (await Purchase.findById(newPurchase._id)) || newPurchase;

  await syncPartyBusiness(Supplier, supplier._id, resolvedBusinessType); // trades in both -> "both"
  return res.status(201).json(new apiResponse(201, "Purchase created successfully", savedPurchase));
});

// PUT /api/v1/purchases/:id
export const updatePurchase = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const existingPurchase = await Purchase.findOne(scopedPurchaseQuery(req, id));
  if (!existingPurchase) {
    throw new apiError(404, "Purchase not found");
  }
  assertOwned(existingPurchase, "Purchase");
  const editBefore = editSnapshot(existingPurchase); // Edit History: state before this edit

  // Same ownership rule as a new purchase (D3); never moves to another company
  const { owner: editOwner } = await resolvePurchaseOwnership(req, {
    warehouseId: mongoose.Types.ObjectId.isValid(req.body.warehouseId) ? req.body.warehouseId : existingPurchase.warehouseId,
    supplierId: mongoose.Types.ObjectId.isValid(req.body.supplierId) ? req.body.supplierId : existingPurchase.supplierId,
    items: Array.isArray(req.body.items) ? req.body.items : existingPurchase.items,
  });
  if (String(editOwner.adminId) !== String(existingPurchase.adminId)) {
    throw new apiError(400, "ক্রয় মেমোটি অন্য কোম্পানির গুদামে সরানো যাবে না। (A purchase cannot move to another company.)");
  }

  const {
    referenceNo,
    purchaseDate,
    supplierId,
    businessType,
    purchaseStatus = existingPurchase.purchaseStatus,
    items = existingPurchase.items,
    otherCharges = existingPurchase.otherCharges,
    otherChargesTaxId = existingPurchase.otherChargesTaxId,
    discountOnAll = existingPurchase.discountOnAll,
    discountOnAllType = existingPurchase.discountOnAllType,
    roundOff = existingPurchase.roundOff,
    note = existingPurchase.note,
  } = req.body;

  if (existingPurchase.purchaseStatus === "Received") await assertPurchaseRemovable(Item, existingPurchase);
  // 1. Reverse Previous Stock if old status was Received
  if (existingPurchase.purchaseStatus === "Received") {
    for (const oldItem of existingPurchase.items) {
      const itemDoc = await Item.findById(oldItem.itemId);
      if (itemDoc) {
        removePurchaseStock(itemDoc, existingPurchase.warehouseId, existingPurchase._id, oldItem.quantity);
        await itemDoc.save();
      }
    }
  }

  // 2. Reverse Previous Supplier Dues (open due + the part that was settled from the supplier balance)
  const oldAdjusted = Number(existingPurchase.balanceAdjusted) || 0;
  const oldSupplierId = existingPurchase.supplierId;
  const oldSupplier = await Supplier.findById(oldSupplierId);
  if (oldSupplier) {
    releaseSupplierPurchaseDue(oldSupplier, r2((existingPurchase.dueAmount || 0) + oldAdjusted));
    await oldSupplier.save();
  }

  // 3. Resolve Supplier and Warehouse
  const targetSupplierId = supplierId || existingPurchase.supplierId;
  const supplier = await Supplier.findById(targetSupplierId);
  if (!supplier) throw new apiError(404, "Supplier not found");

  const warehouse = await Warehouse.findById(editOwner.warehouseId);
  if (!warehouse) throw new apiError(404, "Warehouse not found");

  // 4. Calculate new Line Items
  let subtotal = 0;
  let totalQuantity = 0;
  const processedItems = [];

  for (const row of items) {
    const qty = Number(row.quantity) || 0;
    const price = Number(row.purchasePrice) || 0;
    if (qty <= 0) continue;

    const discountVal = Number(row.discount) || 0;
    const discountAmount =
      row.discountType === "Percentage" ? (price * qty * discountVal) / 100 : discountVal;
    const priceAfterDiscount = Math.max(0, price * qty - discountAmount);

    let taxPercentage = Number(row.taxPercentage) || 0;
    let taxName = row.taxName || "";
    if (row.taxId && mongoose.Types.ObjectId.isValid(row.taxId) && !taxPercentage) {
      const taxDoc = await Tax.findById(row.taxId);
      if (taxDoc) {
        taxPercentage = taxDoc.percentage || 0;
        taxName = taxDoc.name || "";
      }
    }

    const taxAmount = (priceAfterDiscount * taxPercentage) / 100;
    const lineTotal = priceAfterDiscount + taxAmount;
    const unitCost = qty > 0 ? lineTotal / qty : price;

    subtotal += lineTotal;
    totalQuantity += qty;

    // Old stock of this memo was already reversed above, so this is the true stock before it
    const info = await describePurchaseItem(row, warehouse._id);

    processedItems.push({
      itemId: row.itemId,
      itemName: row.itemName || "Item",
      itemCode: row.itemCode || "",
      unitName: row.unitName || "Piece",
      brandName: info.brandName,
      categoryName: info.categoryName,
      previousStock: info.stockNow,
      lotNumber: row.lotNumber || "",
      expiryDate: row.expiryDate ? new Date(row.expiryDate) : null,
      quantity: qty,
      purchasePrice: price,
      discountType: row.discountType || "Percentage",
      discount: discountVal,
      taxId: row.taxId && mongoose.Types.ObjectId.isValid(row.taxId) ? row.taxId : null,
      taxName,
      taxPercentage,
      taxAmount: Math.round(taxAmount * 100) / 100,
      unitCost: Math.round(unitCost * 100) / 100,
      totalAmount: Math.round(lineTotal * 100) / 100,
    });
  }

  // Calculate Other Charges & Discounts
  const otherChargesVal = Number(otherCharges) || 0;
  let otherChargesTaxPercentage = 0;
  if (otherChargesTaxId && mongoose.Types.ObjectId.isValid(otherChargesTaxId)) {
    const ocTax = await Tax.findById(otherChargesTaxId);
    if (ocTax) otherChargesTaxPercentage = ocTax.percentage || 0;
  }
  const otherChargesTaxAmount = (otherChargesVal * otherChargesTaxPercentage) / 100;
  const totalOtherCharges = otherChargesVal + otherChargesTaxAmount;

  const discOnAllVal = Number(discountOnAll) || 0;
  const discountOnAllAmount =
    discountOnAllType === "Percentage" ? (subtotal * discOnAllVal) / 100 : discOnAllVal;

  const roundOffVal = Number(roundOff) || 0;
  const rawGrandTotal = subtotal + totalOtherCharges - discountOnAllAmount + roundOffVal;
  const grandTotal = Math.max(0, Math.round(rawGrandTotal * 100) / 100);

  // Only real payment rows stay on the memo; balance allocations were released above and are
  // re-applied by reconcileSupplierWithPurchases() once the new due is booked on the supplier.
  const currentPaid = Math.max(0, r2((existingPurchase.paidAmount || 0) - oldAdjusted));
  existingPurchase.paidAmount = currentPaid;
  existingPurchase.balanceAdjusted = 0;
  const dueAmount = Math.max(0, Math.round((grandTotal - currentPaid) * 100) / 100);
  const paymentStatus =
    currentPaid >= grandTotal && grandTotal > 0 ? "Paid" : currentPaid > 0 ? "Partial" : "Unpaid";

  // Update Purchase Fields
  existingPurchase.referenceNo = referenceNo !== undefined ? referenceNo : existingPurchase.referenceNo;
  if (purchaseDate) existingPurchase.purchaseDate = toBDDateKeepTime(purchaseDate, existingPurchase.purchaseDate);
  existingPurchase.supplierId = supplier._id;
  existingPurchase.supplierName = supplier.name || supplier.supplierName;
  existingPurchase.warehouseId = warehouse._id;
  existingPurchase.warehouseName = warehouse.name;
  // SAVING RULE: business from the memo's products (new lines if sent, otherwise the saved ones)
  existingPurchase.businessType = await deriveBusinessFromLines(
    Array.isArray(req.body.items) && req.body.items.length ? req.body.items : existingPurchase.items,
    businessFallback(req, businessType, existingPurchase.businessType)
  );
  existingPurchase.purchaseStatus = purchaseStatus;
  existingPurchase.items = processedItems;
  existingPurchase.totalQuantity = totalQuantity;
  existingPurchase.subtotal = Math.round(subtotal * 100) / 100;
  existingPurchase.otherCharges = otherChargesVal;
  existingPurchase.otherChargesTaxId =
    otherChargesTaxId && mongoose.Types.ObjectId.isValid(otherChargesTaxId) ? otherChargesTaxId : null;
  existingPurchase.otherChargesTaxPercentage = otherChargesTaxPercentage;
  existingPurchase.otherChargesTaxAmount = Math.round(otherChargesTaxAmount * 100) / 100;
  existingPurchase.discountOnAll = discOnAllVal;
  existingPurchase.discountOnAllType = discountOnAllType;
  existingPurchase.discountOnAllAmount = Math.round(discountOnAllAmount * 100) / 100;
  existingPurchase.roundOff = roundOffVal;
  existingPurchase.grandTotal = grandTotal;
  existingPurchase.dueAmount = dueAmount;
  existingPurchase.paymentStatus = paymentStatus;
  existingPurchase.note = note !== undefined ? note : existingPurchase.note;

  await existingPurchase.save();

  // Apply new Stock if new status is Received
  if (purchaseStatus === "Received") {
    for (const item of processedItems) {
      const itemDoc = await Item.findById(item.itemId);
      if (itemDoc) {
        addStock(itemDoc, warehouse._id, item.quantity, {
          purchaseId: existingPurchase._id,
          purchaseCode: existingPurchase.purchaseCode,
          lotNumber: item.lotNumber,
          createdDate: existingPurchase.purchaseDate,
          expiryDate: item.expiryDate,
          purchasePrice: item.purchasePrice,
        });
        if (item.purchasePrice > 0) itemDoc.purchasePrice = item.purchasePrice;
        await itemDoc.save();
      }
    }
  }

  // Update Supplier due
  supplier.purchaseDue = (supplier.purchaseDue || 0) + dueAmount;
  await supplier.save();

  // Re-allocate supplier balance over the memos (both suppliers when the supplier was changed)
  await reconcileSupplierWithPurchases(supplier._id);
  if (String(oldSupplierId) !== String(supplier._id)) await reconcileSupplierWithPurchases(oldSupplierId);
  const updatedPurchase = (await Purchase.findById(existingPurchase._id)) || existingPurchase;

  await syncMemoPaymentsBusiness(updatedPurchase, updatedPurchase.businessType);
  // The memo's own payment rows follow its supplier and warehouse
  {
    const payIds = (updatedPurchase.payments || []).map((p) => p.partyPaymentId).filter(Boolean);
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
  await syncPartyBusiness(Supplier, supplier._id, updatedPurchase.businessType);
  await logEdit(req, "Purchase", editBefore, updatedPurchase);

  return res.status(200).json(new apiResponse(200, "Purchase updated successfully", updatedPurchase));
});

// DELETE /api/v1/purchases/:id
export const deletePurchase = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const purchase = await Purchase.findOne(scopedPurchaseQuery(req, id));
  if (!purchase) {
    throw new apiError(404, "Purchase not found");
  }
  assertOwned(purchase, "Purchase");

  // Guard: Check if any Purchase Return is linked to this purchase
  const hasReturns = await PurchaseReturn.exists({ purchaseId: id });
  if (hasReturns) {
    throw new apiError(
      400,
      "Cannot delete this purchase invoice because purchase returns are linked to it. Please delete the returns first."
    );
  }

  if (purchase.purchaseStatus === "Received") await assertPurchaseRemovable(Item, purchase);
  // 1. Reverse Stock if Received
  if (purchase.purchaseStatus === "Received") {
    for (const item of purchase.items) {
      const itemDoc = await Item.findById(item.itemId);
      if (itemDoc) {
        removePurchaseStock(itemDoc, purchase.warehouseId, purchase._id, item.quantity);
        await itemDoc.save();
      }
    }
  }

  // 2. Reverse Supplier Balances
  const supplier = await Supplier.findById(purchase.supplierId);
  if (supplier) {
    // The memo's whole unpaid value leaves the supplier account: its open due plus whatever was
    // settled from the supplier balance (that part goes back to the supplier as due relief / advance).
    const adjusted = Number(purchase.balanceAdjusted) || 0;
    releaseSupplierPurchaseDue(supplier, r2((purchase.dueAmount || 0) + adjusted));
    supplier.totalPaid = Math.max(0, (supplier.totalPaid || 0) - Math.max(0, (purchase.paidAmount || 0) - adjusted));
    await supplier.save();
  }

  // 3. Reverse Account transactions for all cash/bank payments made
  for (const pay of purchase.payments || []) {
    if (pay.amount > 0) {
      await reverseAccountTransaction({ warehouseId: purchase.warehouseId, adminId: purchase.adminId,
    req,
        accountId: pay.accountId,
        accountName: pay.accountName,
        amount: pay.amount,
        direction: "Out",
      });
    }
  }

  await logDeletion(req, "Purchase", purchase);
  // 4. Remove linked PartyPayment records
  // Only THIS memo's own payment rows (by id / code, same supplier). A separate supplier payment that
  // merely quotes the invoice number as reference is its own event (own cashbox entry) and is kept.
  await PartyPayment.deleteMany(memoOwnPaymentFilter("Supplier", purchase.supplierId, purchase.payments));

  // 5. Delete Purchase document
  await Purchase.findByIdAndDelete(id);
  if (supplier) await reconcileSupplierWithPurchases(supplier._id);

  return res.status(200).json(new apiResponse(200, "Purchase deleted and stock/ledger reversed successfully", null));
});

// POST /api/v1/purchases/:id/payments (Pay Now Modal - purchases-6.png)
export const addPurchasePayment = asyncHandler(async (req, res) => {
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
    throw new apiError(400, "Payment amount must be greater than zero");
  }

  let purchase = await Purchase.findOne(scopedPurchaseQuery(req, id));
  if (!purchase) {
    throw new apiError(404, "Purchase not found");
  }
  assertOwned(purchase, "Purchase");

  // Bring the memo in line with the supplier balance first, so a memo that was already settled
  // through Pay Due / advance / return credit can never be paid a second time.
  await reconcileSupplierWithPurchases(purchase.supplierId);
  purchase = await Purchase.findById(purchase._id);

  if (purchase.dueAmount <= 0) {
    throw new apiError(400, "এই মেমোটি ইতিমধ্যে সম্পূর্ণ পরিশোধিত। (This purchase is already fully paid)");
  }

  const actualPay = Math.min(payAmt, purchase.dueAmount);
  const pCode = await generatePaymentCode();

  // Record Account balance (Outflow)
  const accInfo = await recordAccountTransaction({
    req,
    accountId: req.body.accountId,
    accountName: req.body.accountName,
    amount: actualPay,
    direction: "Out",
    warehouseId: purchase.warehouseId,
  });

  // Create PartyPayment Record: owned by the purchase's company and warehouse
  const partyPaymentScoped = withOwner(req, { adminId: purchase.adminId, warehouseId: purchase.warehouseId, warehouseName: purchase.warehouseName }, {
    paymentCode: pCode,
    paymentDate: toBDDate(paymentDate),
    partyType: "Supplier",
    partyId: purchase.supplierId,
    partyName: purchase.supplierName,
    businessType: purchase.businessType,
    paymentCategory: "DuePayment",
    direction: "Out",
    amount: actualPay,
    paymentTypeId: paymentTypeId && mongoose.Types.ObjectId.isValid(paymentTypeId) ? paymentTypeId : null,
    paymentTypeName: paymentTypeName || "Cash",
    accountId: accInfo.accountId,
    accountName: accInfo.accountName,
    referenceInvoiceNo: purchase.purchaseCode,
    note: note ? note.trim() : `Payment for purchase ${purchase.purchaseCode}`,
  });
  const partyPayment = await PartyPayment.create(partyPaymentScoped);

  // Push into Purchase embedded payments
  const newPaymentObj = {
    paymentCode: pCode,
    paymentDate: toBDDate(paymentDate),
    amount: actualPay,
    paymentTypeId: paymentTypeId && mongoose.Types.ObjectId.isValid(paymentTypeId) ? paymentTypeId : null,
    paymentTypeName: paymentTypeName || "Cash",
    accountId: accInfo.accountId,
    accountName: accInfo.accountName,
    note: note ? note.trim() : "",
    createdBy: req.user ? req.user._id : null,
    partyPaymentId: partyPayment._id,
  };

  purchase.payments.push(newPaymentObj);
  purchase.paidAmount = Math.round((purchase.paidAmount + actualPay) * 100) / 100;
  purchase.dueAmount = Math.max(0, Math.round((purchase.grandTotal - purchase.paidAmount) * 100) / 100);
  purchase.paymentStatus =
    purchase.dueAmount <= 0 ? "Paid" : purchase.paidAmount > 0 ? "Partial" : "Unpaid";

  await purchase.save();

  // Update Supplier balances
  const supplier = await Supplier.findById(purchase.supplierId);
  if (supplier) {
    supplier.purchaseDue = Math.max(0, (supplier.purchaseDue || 0) - actualPay);
    supplier.totalPaid = (supplier.totalPaid || 0) + actualPay;
    await supplier.save();
  }
  await reconcileSupplierWithPurchases(purchase.supplierId);
  purchase = (await Purchase.findById(purchase._id)) || purchase;

  return res.status(201).json(
    new apiResponse(201, `Payment of ৳ ${actualPay.toLocaleString()} recorded successfully`, {
      purchase,
      payment: newPaymentObj,
    })
  );
});

// DELETE /api/v1/purchases/:id/payments/:paymentId (View Payments Modal - purchases-5.png)
export const deletePurchasePayment = asyncHandler(async (req, res) => {
  const { id, paymentId } = req.params;

  const purchase = await Purchase.findOne(scopedPurchaseQuery(req, id));
  if (!purchase) {
    throw new apiError(404, "Purchase not found");
  }
  assertOwned(purchase, "Purchase");

  const paymentIndex = purchase.payments.findIndex((p) => String(p._id) === String(paymentId));
  if (paymentIndex === -1) {
    throw new apiError(404, "Payment record not found on this purchase");
  }

  const payment = purchase.payments[paymentIndex];
  const revAmount = payment.amount || 0;

  // Reverse Account balance
  await reverseAccountTransaction({
    req,
    accountId: payment.accountId,
    accountName: payment.accountName,
    amount: revAmount,
    direction: "Out",
  });

  // 1. Delete associated PartyPayment if reference exists
  if (payment.partyPaymentId) {
    await PartyPayment.findByIdAndDelete(payment.partyPaymentId);
  } else {
    await PartyPayment.findOneAndDelete({ paymentCode: payment.paymentCode });
  }

  // 2. Remove payment from purchase and restore dues
  await logDeletion(req, "Purchase Payment", payment, { parent: purchase, parentCode: purchase.purchaseCode });
  purchase.payments.splice(paymentIndex, 1);
  purchase.paidAmount = Math.max(0, Math.round((purchase.paidAmount - revAmount) * 100) / 100);
  purchase.dueAmount = Math.max(0, Math.round((purchase.grandTotal - purchase.paidAmount) * 100) / 100);
  purchase.paymentStatus =
    purchase.paidAmount >= purchase.grandTotal && purchase.grandTotal > 0
      ? "Paid"
      : purchase.paidAmount > 0
        ? "Partial"
        : "Unpaid";

  await purchase.save();

  // 3. Restore Supplier Balances
  const supplier = await Supplier.findById(purchase.supplierId);
  if (supplier) {
    supplier.purchaseDue = (supplier.purchaseDue || 0) + revAmount;
    supplier.totalPaid = Math.max(0, (supplier.totalPaid || 0) - revAmount);
    await supplier.save();
  }
  await reconcileSupplierWithPurchases(purchase.supplierId);
  const freshPurchase = (await Purchase.findById(purchase._id)) || purchase;

  return res.status(200).json(
    new apiResponse(200, "Payment deleted and purchase due restored successfully", freshPurchase)
  );
});

// GET /api/v1/purchases/supplier-items?supplierId=&warehouseId=
// Products that were actually purchased (Received) from ONE supplier, with purchased / returned /
// returnable quantities. Used by Purchase Return so only that supplier's products can be returned.
export const getSupplierPurchasedItems = asyncHandler(async (req, res) => {
  const { supplierId, warehouseId } = req.query;
  if (!supplierId || !mongoose.Types.ObjectId.isValid(supplierId)) {
    throw new apiError(400, "A valid Supplier is required");
  }

  // Effective warehouse: Manager always their own; Admin / Super Admin the chosen one (if any)
  const wh = warehouseOf(req) || (warehouseId && mongoose.Types.ObjectId.isValid(warehouseId) ? warehouseId : null);
  const purchaseQuery = scoped(req, { supplierId, purchaseStatus: "Received" }, { warehouseId: wh });

  const purchases = await Purchase.find(purchaseQuery)
    .select("purchaseCode purchaseDate items")
    .sort({ purchaseDate: 1, createdAt: 1 })
    .lean();

  const map = new Map();
  for (const p of purchases) {
    for (const it of p.items || []) {
      const key = String(it.itemId);
      const cur = map.get(key) || {
        itemId: key,
        itemName: it.itemName,
        itemCode: it.itemCode || "",
        unitName: it.unitName || "",
        brandName: it.brandName || "",
        categoryName: it.categoryName || "",
        purchasedQty: 0,
        returnedQty: 0,
      };
      cur.purchasedQty = r2(cur.purchasedQty + (Number(it.quantity) || 0));
      // purchases are sorted oldest-first, so the last one wins
      cur.purchasePrice = Number(it.purchasePrice) || 0;
      cur.lotNumber = it.lotNumber || "";
      cur.expiryDate = it.expiryDate || null;
      cur.lastPurchaseCode = p.purchaseCode;
      cur.lastPurchaseDate = p.purchaseDate;
      map.set(key, cur);
    }
  }

  const returns = await PurchaseReturn.find(
    scoped(req, { supplierId, returnStatus: { $in: ["Return", "Returned"] } }, { warehouseId: wh })
  ).select("items").lean();
  for (const r of returns) {
    for (const it of r.items || []) {
      const cur = map.get(String(it.itemId));
      if (cur) cur.returnedQty = r2(cur.returnedQty + (Number(it.quantity) || 0));
    }
  }

  const docs = await Item.find({ _id: { $in: [...map.keys()] } })
    .populate("brandId", "name")
    .populate("categoryId", "name")
    .populate("unitId", "name");
  const docMap = new Map(docs.map((d) => [String(d._id), d]));

  const items = [...map.values()]
    .filter((row) => docMap.has(row.itemId)) // product deleted since -> nothing left to return
    .map((row) => {
      const d = docMap.get(row.itemId);
      const stock = wh ? getWarehouseQty(d, wh) : Number(d.currentStock) || 0;
      const netPurchased = Math.max(0, r2(row.purchasedQty - row.returnedQty));
      return {
        ...row,
        _id: row.itemId,
        name: d.name || d.itemName || row.itemName,
        itemName: d.name || d.itemName || row.itemName,
        itemCode: d.itemCode || row.itemCode,
        unitName: d.unitId?.name || row.unitName || "Piece",
        brandName: d.brandId?.name || row.brandName || "",
        categoryName: d.categoryId?.name || row.categoryName || "",
        currentStock: stock,
        returnableQty: Math.min(netPurchased, stock),
      };
    })
    .sort((a, b) => String(a.itemName).localeCompare(String(b.itemName)));

  return res.status(200).json(new apiResponse(200, "Supplier purchased products retrieved", { items }));
});
