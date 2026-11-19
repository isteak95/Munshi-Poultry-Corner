import { StockAdjustment } from "../models/stockAdjustment.model.js";
import { Item } from "../models/item.model.js";
import { Warehouse } from "../models/warehouse.model.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { apiError } from "../utils/apiError.js";
import { apiResponse } from "../utils/apiResponse.js";
import { addStock, deductStock, restoreStock } from "../utils/stockHelper.js";
import { scoped, findVisible, resolveOwner, withOwner, assertItemsOfCompany, assertOwned } from "../utils/access.js";
import { toBDDate, toBDDateKeepTime } from "../utils/bdTime.js";
import { logDeletion } from "../utils/trashHelper.js";
import { requestBusiness } from "../utils/businessFilterHelper.js";

// Weighted purchase cost per unit of the stock that a deduction actually consumed (FEFO batches).
// Un-batched legacy stock and batches saved without a price fall back to the product's purchase price.
const allocationCost = (allocations, fallback) => {
  let qty = 0;
  let value = 0;
  for (const a of allocations || []) {
    const q = Number(a.qty) || 0;
    qty += q;
    value += q * (Number(a.purchasePrice) > 0 ? Number(a.purchasePrice) : fallback);
  }
  return qty > 0 ? Math.round((value / qty) * 100) / 100 : fallback;
};

// Helper to generate next Stock Adjustment Reference No SA0001+
const generateReferenceNo = async () => {
  const last = await StockAdjustment.findOne({ referenceNo: /^SA\d+$/i }).sort({ createdAt: -1 });
  if (!last || !last.referenceNo) return "SA0001";
  const match = last.referenceNo.match(/\d+$/);
  if (!match) return "SA0001";
  const nextNum = parseInt(match[0], 10) + 1;
  return `SA${String(nextNum).padStart(4, "0")}`;
};

// GET /api/v1/stock-adjustments
export const getAllStockAdjustments = asyncHandler(async (req, res) => {
  const { businessType, warehouseId, reasonType, search } = req.query;
  const query = {};

  const effectiveBusiness = requestBusiness(req, businessType);
  if (effectiveBusiness && effectiveBusiness !== "all") {
    query.businessType = { $in: [effectiveBusiness, "both"] };
  }

  if (reasonType) query.reasonType = reasonType;

  if (search) {
    const searchRegex = new RegExp(search.trim(), "i");
    query.$or = [{ referenceNo: searchRegex }, { note: searchRegex }, { "items.itemName": searchRegex }];
  }

  // ONE visibility rule (Admin / Super Admin: optional ?warehouseId=, Manager: own warehouse only)
  const finalQuery = scoped(req, query, { warehouseId });

  const adjustments = await StockAdjustment.find(finalQuery)
    .populate("warehouseId", "name warehouseName")
    .populate({
      path: "items.itemId",
      select: "name itemCode currentStock categoryId brandId",
      populate: [
        { path: "categoryId", select: "name" },
        { path: "brandId", select: "name" },
      ],
    })
    .populate("createdBy", "name username email roleName")
    .populate("adminId", "name username email")
    .sort({ adjustmentDate: -1, createdAt: -1 });

  return res.status(200).json(
    new apiResponse(200, "Stock adjustments retrieved successfully", {
      adjustments,
      total: adjustments.length,
    })
  );
});

// GET /api/v1/stock-adjustments/:id
export const getStockAdjustmentById = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const query = scoped(req, { _id: id });
  const adjustment = await StockAdjustment.findOne(query)
    .populate("warehouseId", "name warehouseName")
    .populate({
      path: "items.itemId",
      select: "name itemCode currentStock alertQuantity warehouseStocks categoryId brandId",
      populate: [
        { path: "categoryId", select: "name" },
        { path: "brandId", select: "name" },
      ],
    })
    .populate("createdBy", "name email");

  if (!adjustment) {
    throw new apiError(404, "Stock adjustment not found");
  }

  return res.status(200).json(new apiResponse(200, "Stock adjustment retrieved successfully", adjustment));
});

// POST /api/v1/stock-adjustments
export const createStockAdjustment = asyncHandler(async (req, res) => {
  const {
    referenceNo,
    adjustmentDate = new Date(),
    warehouseId,
    businessType,
    reasonType = "Normal Adjustment",
    items,
    note = "",
  } = req.body;

  if (!warehouseId) {
    throw new apiError(400, "Warehouse selection is required for stock adjustment");
  }

  if (!Array.isArray(items) || items.length === 0) {
    throw new apiError(400, "At least one item must be added for stock adjustment");
  }

  // Ownership: the warehouse decides the company (Manager: own warehouse only); company products only
  const owner = await resolveOwner(req, warehouseId);
  await assertItemsOfCompany(items, owner.adminId);

  const warehouse = await Warehouse.findById(owner.warehouseId);
  if (!warehouse) {
    throw new apiError(404, "Selected warehouse not found");
  }

  let totalQty = 0;
  const sanitizedItems = [];

  for (const itm of items) {
    const qty = Number(itm.quantity);
    if (!qty || qty <= 0) {
      throw new apiError(400, "Quantity must be greater than zero for each adjusted item");
    }

    const type = itm.type === "Addition" ? "Addition" : "Subtraction";
    const dbItem = await Item.findById(itm.itemId || itm._id)
      .populate("categoryId", "name")
      .populate("brandId", "name");
    if (!dbItem) {
      throw new apiError(404, `Item not found: ${itm.itemName || itm.itemId}`);
    }

    let unitCost = Number(dbItem.purchasePrice) || 0;
    if (type === "Addition") {
      addStock(dbItem, warehouseId, qty, { purchaseCode: "ADJ", purchasePrice: unitCost });
    } else {
      // Subtraction (Mortality, Expiry, Damage) — warehouse-level stock check
      unitCost = allocationCost(deductStock(dbItem, warehouseId, qty, { label: dbItem.name }), unitCost);
    }

    await dbItem.save();

    totalQty += qty;
    sanitizedItems.push({
      itemId: dbItem._id,
      itemName: dbItem.name,
      itemCode: dbItem.itemCode,
      quantity: qty,
      unit: itm.unit || "Piece",
      type,
      unitCost,
      categoryName: dbItem.categoryId?.name || "",
      brandName: dbItem.brandId?.name || "",
    });
  }

  let finalRefNo = referenceNo && referenceNo.trim() ? referenceNo.trim() : await generateReferenceNo();
  const existing = await StockAdjustment.findOne({ referenceNo: finalRefNo });
  if (existing) {
    finalRefNo = await generateReferenceNo();
  }

  const newAdjustment = await StockAdjustment.create(withOwner(req, owner, {
    referenceNo: finalRefNo,
    adjustmentDate: toBDDate(adjustmentDate),
    warehouseId,
    businessType: businessType || (req.businessType !== "all" ? req.businessType : "both"),
    reasonType,
    items: sanitizedItems,
    totalQuantity: totalQty,
    note: note ? note.trim() : "",
  }));

  const populated = await StockAdjustment.findById(newAdjustment._id)
    .populate("warehouseId", "name warehouseName")
    .populate("items.itemId", "name itemCode");

  return res.status(201).json(new apiResponse(201, "Stock adjustment recorded successfully", populated));
});

// PUT /api/v1/stock-adjustments/:id (Rolls back old impact & applies new items)
export const updateStockAdjustment = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const {
    adjustmentDate,
    warehouseId,
    reasonType,
    items,
    note,
    businessType,
  } = req.body;

  const adjustment = await findVisible(req, StockAdjustment, id);
  if (!adjustment) {
    throw new apiError(404, "Stock adjustment not found");
  }
  assertOwned(adjustment, "Stock adjustment");
  // Same ownership rule as a new adjustment; never another company
  const editOwner = await resolveOwner(req, warehouseId || adjustment.warehouseId);
  if (String(editOwner.adminId) !== String(adjustment.adminId)) {
    throw new apiError(400, "অ্যাডজাস্টমেন্ট অন্য কোম্পানির গুদামে সরানো যাবে না। (An adjustment cannot move to another company.)");
  }
  await assertItemsOfCompany(Array.isArray(items) && items.length ? items : adjustment.items, editOwner.adminId);

  // 1. Rollback previous items stock impact
  for (const itm of adjustment.items) {
    const dbItem = await Item.findById(itm.itemId);
    if (dbItem) {
      if (itm.type === "Addition") {
        // Was added before, so deduct now
        deductStock(dbItem, adjustment.warehouseId, itm.quantity, { allowNegative: true });
      } else {
        // Was subtracted before, so restore now
        restoreStock(dbItem, adjustment.warehouseId, itm.quantity);
      }
      await dbItem.save();
    }
  }

  // 2. Apply new items stock impact
  const targetWarehouseId = editOwner.warehouseId;
  let totalQty = 0;
  const sanitizedItems = [];

  const itemsToProcess = Array.isArray(items) && items.length > 0 ? items : adjustment.items;

  for (const itm of itemsToProcess) {
    const qty = Number(itm.quantity);
    if (!qty || qty <= 0) {
      throw new apiError(400, "Quantity must be greater than zero for each adjusted item");
    }

    const type = itm.type === "Addition" ? "Addition" : "Subtraction";
    const dbItem = await Item.findById(itm.itemId || itm._id)
      .populate("categoryId", "name")
      .populate("brandId", "name");
    if (!dbItem) {
      throw new apiError(404, `Item not found: ${itm.itemName || itm.itemId}`);
    }

    let unitCost = Number(dbItem.purchasePrice) || 0;
    if (type === "Addition") {
      addStock(dbItem, targetWarehouseId, qty, { purchaseCode: "ADJ", purchasePrice: unitCost });
    } else {
      // Subtraction (Mortality, Expiry, Damage) — warehouse-level stock check
      unitCost = allocationCost(deductStock(dbItem, targetWarehouseId, qty, { label: dbItem.name }), unitCost);
    }

    await dbItem.save();

    totalQty += qty;
    sanitizedItems.push({
      itemId: dbItem._id,
      itemName: dbItem.name,
      itemCode: dbItem.itemCode,
      quantity: qty,
      unit: itm.unit || "Piece",
      type,
      unitCost,
      categoryName: dbItem.categoryId?.name || "",
      brandName: dbItem.brandId?.name || "",
    });
  }

  if (adjustmentDate) adjustment.adjustmentDate = toBDDateKeepTime(adjustmentDate, adjustment.adjustmentDate);
  adjustment.warehouseId = editOwner.warehouseId;
  if (reasonType) adjustment.reasonType = reasonType;
  if (note !== undefined) adjustment.note = note ? note.trim() : "";
  if (businessType) adjustment.businessType = businessType;

  adjustment.items = sanitizedItems;
  adjustment.totalQuantity = totalQty;

  await adjustment.save();

  const populated = await StockAdjustment.findById(adjustment._id)
    .populate("warehouseId", "name warehouseName")
    .populate("items.itemId", "name itemCode");

  return res.status(200).json(new apiResponse(200, "Stock adjustment updated successfully", populated));
});

// DELETE /api/v1/stock-adjustments/:id (Reverses adjustment stock effect)
export const deleteStockAdjustment = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const adjustment = await findVisible(req, StockAdjustment, id);
  if (!adjustment) {
    throw new apiError(404, "Stock adjustment not found");
  }
  assertOwned(adjustment, "Stock adjustment");

  // Reverse items
  for (const itm of adjustment.items) {
    const dbItem = await Item.findById(itm.itemId);
    if (dbItem) {
      if (itm.type === "Addition") {
        deductStock(dbItem, adjustment.warehouseId, itm.quantity, { allowNegative: true });
      } else {
        restoreStock(dbItem, adjustment.warehouseId, itm.quantity);
      }

      await dbItem.save();
    }
  }

  await logDeletion(req, "Stock Adjustment", adjustment);
  await StockAdjustment.findByIdAndDelete(id);

  return res.status(200).json(new apiResponse(200, "Stock adjustment deleted and stock reversed successfully", null));
});
