import mongoose from "mongoose";
import { Quotation } from "../models/quotation.model.js";
import { Customer } from "../models/customer.model.js";
import { Warehouse } from "../models/warehouse.model.js";
import { Tax } from "../models/tax.model.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { apiError } from "../utils/apiError.js";
import { apiResponse } from "../utils/apiResponse.js";
import { scoped, findVisible, resolveOwner, withOwner, assertPartyWarehouse, assertItemsOfCompany, assertOwned } from "../utils/access.js";

/** Ownership of a quotation: warehouse -> company, customer of that warehouse, company products */
const resolveQuotationOwnership = async (req, { warehouseId, customerId, items }) => {
  const owner = await resolveOwner(req, warehouseId);
  const customer = await findVisible(req, Customer, customerId);
  if (!customer) throw new apiError(404, "Customer not found");
  assertPartyWarehouse(customer, owner, "Customer");
  await assertItemsOfCompany(items, owner.adminId);
  return { owner, customer };
};
import { toBDDate, toBDDateKeepTime, bdStartOfDay, bdEndOfDay } from "../utils/bdTime.js";
import { logDeletion } from "../utils/trashHelper.js";
import {
  buildBusinessDocCondition,
  requestBusiness,
  deriveBusinessFromLines,
  businessFallback,
  syncPartyBusiness,
  syncMemoPaymentsBusiness,
} from "../utils/businessFilterHelper.js";

// Helper to generate next Quotation Code QT0001+
export const generateQuotationCode = async () => {
  const lastQuotation = await Quotation.findOne({ quotationCode: /^QT\d+$/i }).sort({ createdAt: -1 });
  if (!lastQuotation || !lastQuotation.quotationCode) return "QT0001";
  const match = lastQuotation.quotationCode.match(/\d+$/);
  if (!match) return "QT0001";
  const nextNum = parseInt(match[0], 10) + 1;
  return `QT${String(nextNum).padStart(4, "0")}`;
};

// GET /api/v1/quotations
export const getAllQuotations = asyncHandler(async (req, res) => {
  const {
    businessType,
    warehouseId,
    customerId,
    quotationStatus,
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

  if (quotationStatus && quotationStatus !== "all") {
    query.quotationStatus = new RegExp(`^${quotationStatus}$`, "i");
  }

  if (startDate || endDate) {
    query.quotationDate = {};
    if (startDate) query.quotationDate.$gte = bdStartOfDay(startDate);
    if (endDate) query.quotationDate.$lte = bdEndOfDay(endDate);
  }

  if (search) {
    const searchRegex = new RegExp(search.trim(), "i");
    query.$or = [
      { quotationCode: searchRegex },
      { referenceNo: searchRegex },
      { customerName: searchRegex },
      { warehouseName: searchRegex },
      { "items.itemName": searchRegex },
    ];
  }

  // ONE visibility rule (Admin / Super Admin: optional ?warehouseId=, Manager: own warehouse only)
  const finalQuery = scoped(req, query, { warehouseId });

  const quotations = await Quotation.find(finalQuery)
    .populate("customerId", "name customerName mobile email address")
    .populate("warehouseId", "name")
    .populate("convertedSaleId", "salesCode")
    .populate("createdBy", "name email username roleName")
    .populate("adminId", "name username email")
    .sort({ quotationDate: -1, createdAt: -1 })
    .limit(Number(limit))
    .skip((Number(page) - 1) * Number(limit));

  const total = await Quotation.countDocuments(finalQuery);

  const allMatching = await Quotation.find(finalQuery);
  const summary = allMatching.reduce(
    (acc, curr) => {
      acc.totalQuotations += 1;
      acc.totalAmount += curr.grandTotal || 0;
      return acc;
    },
    { totalQuotations: 0, totalAmount: 0 }
  );

  return res.status(200).json(
    new apiResponse(200, "Quotations retrieved successfully", {
      quotations,
      total,
      summary,
      page: Number(page),
      totalPages: Math.ceil(total / Number(limit)),
    })
  );
});

// GET /api/v1/quotations/:id
export const getQuotationById = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const query = scoped(req, { _id: id });

  const quotation = await Quotation.findOne(query)
    .populate("customerId", "name customerName mobile phone email address gstNumber")
    .populate("warehouseId", "name address")
    .populate("convertedSaleId", "salesCode salesDate")
    .populate("otherChargesTaxId", "name percentage")
    .populate("createdBy", "name email");

  if (!quotation) {
    throw new apiError(404, "Quotation not found");
  }

  return res.status(200).json(new apiResponse(200, "Quotation retrieved successfully", quotation));
});

// POST /api/v1/quotations
export const createQuotation = asyncHandler(async (req, res) => {
  const {
    quotationCode,
    referenceNo = "",
    quotationDate = new Date(),
    expireDate = null,
    customerId,
    customerName,
    warehouseId,
    warehouseName,
    businessType,
    items = [],
    otherCharges = 0,
    otherChargesTaxId = null,
    discountOnAll = 0,
    discountOnAllType = "Fixed",
    roundOff = 0,
    note = "",
    termsAndConditions = "",
  } = req.body;

  if (!customerId || !mongoose.Types.ObjectId.isValid(customerId)) {
    throw new apiError(400, "A valid Customer is required");
  }

  if (!warehouseId || !mongoose.Types.ObjectId.isValid(warehouseId)) {
    throw new apiError(400, "A valid Warehouse is required");
  }

  if (!Array.isArray(items) || items.length === 0) {
    throw new apiError(400, "At least one item must be included in the quotation");
  }

  // Ownership (warehouse -> company) + customer of the same warehouse (D3)
  const { owner, customer } = await resolveQuotationOwnership(req, { warehouseId, customerId, items });

  const warehouse = await Warehouse.findById(owner.warehouseId);
  if (!warehouse) {
    throw new apiError(404, "Warehouse not found");
  }

  let finalQuotationCode = quotationCode && quotationCode.trim() ? quotationCode.trim() : await generateQuotationCode();
  const existingCode = await Quotation.findOne({ quotationCode: finalQuotationCode });
  if (existingCode) {
    finalQuotationCode = await generateQuotationCode();
  }

  // SAVING RULE: the business comes from the memo's own products (all poultry / all medicine / mixed
  // -> "both"); the active business is only the fallback when no line can be classified
  const resolvedBusinessType = await deriveBusinessFromLines(items, businessFallback(req, businessType, customer.businessType));

  // Calculate items
  let subtotal = 0;
  let totalQuantity = 0;
  const processedItems = [];

  for (const row of items) {
    const qty = Number(row.quantity) || 0;
    const price = Number(row.unitPrice || row.price) || 0;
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

    subtotal += lineTotal;
    totalQuantity += qty;

    processedItems.push({
      itemId: row.itemId || row._id,
      itemName: row.itemName || row.name || "Item",
      itemCode: row.itemCode || "",
      unitName: row.unitName || row.unit || "Piece",
      quantity: qty,
      unitPrice: price,
      discountType: row.discountType || "Percentage",
      discount: discountVal,
      taxId: row.taxId && mongoose.Types.ObjectId.isValid(row.taxId) ? row.taxId : null,
      taxName,
      taxPercentage,
      taxAmount: Math.round(taxAmount * 100) / 100,
      totalAmount: Math.round(lineTotal * 100) / 100,
    });
  }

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

  const newQuotation = await Quotation.create(withOwner(req, owner, {
    quotationCode: finalQuotationCode,
    referenceNo: referenceNo.trim(),
    quotationDate: toBDDate(quotationDate),
    expireDate: expireDate ? new Date(expireDate) : null,
    customerId: customer._id,
    customerName: customer.name || customer.customerName,
    warehouseId: warehouse._id,
    warehouseName: warehouse.name,
    businessType: resolvedBusinessType,
    quotationStatus: "Quotation",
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
    note: note.trim(),
    termsAndConditions: termsAndConditions.trim(),
  }));

  return res.status(201).json(new apiResponse(201, "Quotation created successfully", newQuotation));
});

// PUT /api/v1/quotations/:id
export const updateQuotation = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const existingQuotation = await findVisible(req, Quotation, id);

  if (!existingQuotation) {
    throw new apiError(404, "Quotation not found");
  }
  assertOwned(existingQuotation, "Quotation");

  const {
    referenceNo,
    quotationDate,
    expireDate,
    customerId,
    warehouseId,
    businessType,
    quotationStatus,
    items,
    otherCharges,
    otherChargesTaxId,
    discountOnAll,
    discountOnAllType,
    roundOff,
    note,
    termsAndConditions,
  } = req.body;

  // Same ownership rule as a new quotation (D3); never moves to another company
  const { owner: editOwner, customer: targetCustomer } = await resolveQuotationOwnership(req, {
    warehouseId: mongoose.Types.ObjectId.isValid(warehouseId) ? warehouseId : existingQuotation.warehouseId,
    customerId: mongoose.Types.ObjectId.isValid(customerId) ? customerId : existingQuotation.customerId,
    items: Array.isArray(items) ? items : existingQuotation.items,
  });
  if (String(editOwner.adminId) !== String(existingQuotation.adminId)) {
    throw new apiError(400, "কোটেশনটি অন্য কোম্পানির গুদামে সরানো যাবে না। (A quotation cannot move to another company.)");
  }

  const targetWarehouse = await Warehouse.findById(editOwner.warehouseId);
  if (!targetWarehouse) throw new apiError(404, "Warehouse not found");

  const targetItems = items || existingQuotation.items;

  let subtotal = 0;
  let totalQuantity = 0;
  const processedItems = [];

  for (const row of targetItems) {
    const qty = Number(row.quantity) || 0;
    const price = Number(row.unitPrice || row.price) || 0;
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

    subtotal += lineTotal;
    totalQuantity += qty;

    processedItems.push({
      itemId: row.itemId || row._id,
      itemName: row.itemName || row.name || "Item",
      itemCode: row.itemCode || "",
      unitName: row.unitName || row.unit || "Piece",
      quantity: qty,
      unitPrice: price,
      discountType: row.discountType || "Percentage",
      discount: discountVal,
      taxId: row.taxId && mongoose.Types.ObjectId.isValid(row.taxId) ? row.taxId : null,
      taxName,
      taxPercentage,
      taxAmount: Math.round(taxAmount * 100) / 100,
      totalAmount: Math.round(lineTotal * 100) / 100,
    });
  }

  const otherChargesVal = otherCharges !== undefined ? Number(otherCharges) : existingQuotation.otherCharges;
  const targetOcTaxId = otherChargesTaxId !== undefined ? otherChargesTaxId : existingQuotation.otherChargesTaxId;
  let otherChargesTaxPercentage = 0;
  if (targetOcTaxId && mongoose.Types.ObjectId.isValid(targetOcTaxId)) {
    const ocTax = await Tax.findById(targetOcTaxId);
    if (ocTax) otherChargesTaxPercentage = ocTax.percentage || 0;
  }
  const otherChargesTaxAmount = (otherChargesVal * otherChargesTaxPercentage) / 100;
  const totalOtherCharges = otherChargesVal + otherChargesTaxAmount;

  const discOnAllVal = discountOnAll !== undefined ? Number(discountOnAll) : existingQuotation.discountOnAll;
  const discOnAllType = discountOnAllType || existingQuotation.discountOnAllType;
  const discountOnAllAmount =
    discOnAllType === "Percentage" ? (subtotal * discOnAllVal) / 100 : discOnAllVal;

  const roundOffVal = roundOff !== undefined ? Number(roundOff) : existingQuotation.roundOff;
  const rawGrandTotal = subtotal + totalOtherCharges - discountOnAllAmount + roundOffVal;
  const grandTotal = Math.max(0, Math.round(rawGrandTotal * 100) / 100);

  existingQuotation.referenceNo = referenceNo !== undefined ? referenceNo.trim() : existingQuotation.referenceNo;
  existingQuotation.quotationDate = quotationDate ? toBDDateKeepTime(quotationDate, existingQuotation.quotationDate) : existingQuotation.quotationDate;
  existingQuotation.expireDate = expireDate !== undefined ? (expireDate ? new Date(expireDate) : null) : existingQuotation.expireDate;
  existingQuotation.customerId = targetCustomer._id;
  existingQuotation.customerName = targetCustomer.name || targetCustomer.customerName;
  existingQuotation.warehouseId = targetWarehouse._id;
  existingQuotation.warehouseName = targetWarehouse.name;
  // SAVING RULE: business from the memo's products (new lines if sent, otherwise the saved ones)
  existingQuotation.businessType = await deriveBusinessFromLines(
    Array.isArray(req.body.items) && req.body.items.length ? req.body.items : existingQuotation.items,
    businessFallback(req, businessType, existingQuotation.businessType)
  );
  if (quotationStatus) existingQuotation.quotationStatus = quotationStatus;
  existingQuotation.items = processedItems;
  existingQuotation.totalQuantity = totalQuantity;
  existingQuotation.subtotal = Math.round(subtotal * 100) / 100;
  existingQuotation.otherCharges = otherChargesVal;
  existingQuotation.otherChargesTaxId = targetOcTaxId && mongoose.Types.ObjectId.isValid(targetOcTaxId) ? targetOcTaxId : null;
  existingQuotation.otherChargesTaxPercentage = otherChargesTaxPercentage;
  existingQuotation.otherChargesTaxAmount = Math.round(otherChargesTaxAmount * 100) / 100;
  existingQuotation.discountOnAll = discOnAllVal;
  existingQuotation.discountOnAllType = discOnAllType;
  existingQuotation.discountOnAllAmount = Math.round(discountOnAllAmount * 100) / 100;
  existingQuotation.roundOff = roundOffVal;
  existingQuotation.grandTotal = grandTotal;
  if (note !== undefined) existingQuotation.note = note.trim();
  if (termsAndConditions !== undefined) existingQuotation.termsAndConditions = termsAndConditions.trim();

  await existingQuotation.save();

  return res.status(200).json(new apiResponse(200, "Quotation updated successfully", existingQuotation));
});

// DELETE /api/v1/quotations/:id
export const deleteQuotation = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const quotation = await findVisible(req, Quotation, id);

  if (!quotation) {
    throw new apiError(404, "Quotation not found");
  }
  assertOwned(quotation, "Quotation");

  await logDeletion(req, "Quotation", quotation);
  await Quotation.findByIdAndDelete(id);

  return res.status(200).json(new apiResponse(200, "Quotation deleted successfully", { id }));
});
