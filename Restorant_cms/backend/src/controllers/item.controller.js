import mongoose from "mongoose";
import { Item } from "../models/item.model.js";
import { Category } from "../models/category.model.js";
import { Brand } from "../models/brand.model.js";
import { Unit } from "../models/unit.model.js";
import { Tax } from "../models/tax.model.js";
import { Warehouse } from "../models/warehouse.model.js";
import { Sale } from "../models/sale.model.js";
import { Purchase } from "../models/purchase.model.js";
import { SalesReturn } from "../models/salesReturn.model.js";
import { PurchaseReturn } from "../models/purchaseReturn.model.js";
import { StockAdjustment } from "../models/stockAdjustment.model.js";
import { StockTransfer } from "../models/stockTransfer.model.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { apiError } from "../utils/apiError.js";
import { apiResponse } from "../utils/apiResponse.js";
import { scoped, visibilityFilter, resolveOwner, resolveCompany, withOwner, warehouseOf } from "../utils/access.js";

// Products are company master data bound to a warehouse through their stock: a Manager sees the
// products of their warehouse, an Admin the whole company (ONE rule, utils/access.js)
const ITEM_SCOPE = { fields: ["warehouseId", "warehouseStocks.warehouseId"] };
import { escapeRegex } from "../utils/searchHelper.js";
import { summarizeExpiry, matchesExpiryFilter, compareByNearestExpiry } from "../utils/expiryHelper.js";
import { logDeletion } from "../utils/trashHelper.js";
import { logEdit, editSnapshot } from "../utils/editHelper.js";
import { buildBusinessItemCondition, requestBusiness } from "../utils/businessFilterHelper.js";

// Helper to generate next Item Code IT0001+
const generateItemCode = async () => {
  const lastItem = await Item.findOne({ itemCode: /^IT\d+$/i }).sort({ createdAt: -1 });
  if (!lastItem || !lastItem.itemCode) return "IT0001";
  const match = lastItem.itemCode.match(/\d+$/);
  if (!match) return "IT0001";
  const nextNum = parseInt(match[0], 10) + 1;
  return `IT${String(nextNum).padStart(4, "0")}`;
};

// GET /api/v1/items
export const getAllItems = asyncHandler(async (req, res) => {
  const {
    businessType,
    categoryId,
    brandId,
    warehouseId,
    search,
    lowStock,
    expiringSoon,
    expiryFilter,
    stockStatus,
    sortBy,
    status,
    page = 1,
    limit = 100,
  } = req.query;

  const query = {};

  // Business Type Filter
  const effectiveBusiness = requestBusiness(req, businessType);
  // Business by saved type OR by the category of the products (see utils/businessFilterHelper.js)
  const businessCond = await buildBusinessItemCondition(effectiveBusiness);
  if (businessCond) query.$and = [...(query.$and || []), businessCond];

  if (categoryId) query.categoryId = categoryId;
  if (brandId) query.brandId = brandId;
  // Warehouse filter lives in $and so a text search can never overwrite it
  const andFilters = [];
  if (status) query.status = new RegExp(`^${status}$`, "i");

  // Low Stock Filter
  if (lowStock === "true") {
    query.$expr = { $lte: ["$currentStock", "$alertQuantity"] };
  }

  // Expiry filtering/sorting is evaluated per batch in memory (see below)
  const effectiveExpiryFilter = expiryFilter || (expiringSoon === "true" ? "soon" : "all");

  // Search Filter
  if (search) {
    const searchRegex = new RegExp(escapeRegex(search.trim()), "i");
    query.$or = [
      { name: searchRegex },
      { itemName: searchRegex },
      { itemCode: searchRegex },
      { sku: searchRegex },
      { lotNumber: searchRegex },
    ];
  }

  // ONE visibility rule (Admin / Super Admin: optional ?warehouseId=, Manager: own warehouse only)
  const scopeFilter = visibilityFilter(req, { ...ITEM_SCOPE, warehouseId });
  const allFilters = [query, ...andFilters];
  if (Object.keys(scopeFilter).length > 0) allFilters.push(scopeFilter);
  const finalQuery = allFilters.length > 1 ? { $and: allFilters } : query;

  const needsExpiryPass =
    (effectiveExpiryFilter && effectiveExpiryFilter !== "all") || sortBy === "expiry";
  const validStockStatus = ["in", "low", "out"].includes(stockStatus) ? stockStatus : null;
  const needsMemoryPass = needsExpiryPass || !!validStockStatus;
  const expiryWarehouse = warehouseOf(req) || warehouseId || null;

  let findQuery = Item.find(finalQuery)
    .populate("categoryId", "name code")
    .populate("brandId", "name code")
    .populate("unitId", "name shortName")
    .populate("variantId", "name")
    .populate("taxId", "name taxPercentage isGroup")
    .populate("warehouseId", "name warehouseName")
    .populate("warehouseStocks.warehouseId", "name warehouseName")
    .populate("createdBy", "name username email roleName")
    .populate("adminId", "name username email")
    .sort({ createdAt: -1 });
  if (!needsMemoryPass) {
    findQuery = findQuery.limit(Number(limit)).skip((Number(page) - 1) * Number(limit));
  }
  const rawItems = await findQuery;

  let items = rawItems.map((it) => ({ ...it.toObject(), ...summarizeExpiry(it, expiryWarehouse) }));
  let total;
  if (needsMemoryPass) {
    if (validStockStatus) {
      // Stock is judged in the selected / assigned warehouse, else on the overall stock
      const stockWh = warehouseOf(req) || warehouseId || null;
      const effStock = (it) => {
        if (stockWh && Array.isArray(it.warehouseStocks) && it.warehouseStocks.length) {
          const ws = it.warehouseStocks.find(
            (w) => String(w.warehouseId?._id || w.warehouseId) === String(stockWh)
          );
          return Number(ws?.quantity) || 0;
        }
        return Number(it.currentStock) || 0;
      };
      items = items.filter((it) => {
        const q = effStock(it);
        if (validStockStatus === "out") return q <= 0;
        if (validStockStatus === "low") return q > 0 && q <= (Number(it.alertQuantity) || 0);
        return q > 0;
      });
    }
    if (needsExpiryPass) {
      items = items.filter((it) => matchesExpiryFilter(it.daysToExpiry, effectiveExpiryFilter));
      // Shortest remaining expiry FIRST; non-expiry products last
      items.sort(compareByNearestExpiry);
    }
    total = items.length;
    items = items.slice((Number(page) - 1) * Number(limit), Number(page) * Number(limit));
  } else {
    total = await Item.countDocuments(finalQuery);
  }

  return res.status(200).json(
    new apiResponse(200, "Items retrieved successfully", {
      items,
      total,
      page: Number(page),
      totalPages: Math.ceil(total / Number(limit)),
    })
  );
});

// GET /api/v1/items/:id
export const getItemById = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const query = scoped(req, { _id: id }, ITEM_SCOPE);
  const item = await Item.findOne(query)
    .populate("categoryId", "name code")
    .populate("brandId", "name code")
    .populate("unitId", "name shortName")
    .populate("variantId", "name")
    .populate("taxId", "name taxPercentage isGroup")
    .populate("warehouseId", "name warehouseName")
    .populate("warehouseStocks.warehouseId", "name warehouseName");

  if (!item) {
    throw new apiError(404, "Item not found");
  }

  return res.status(200).json(new apiResponse(200, "Item fetched successfully", item));
});

// POST /api/v1/items
export const createItem = asyncHandler(async (req, res) => {
  const {
    name,
    itemName,
    itemCode,
    businessType,
    categoryId,
    brandId,
    unitId,
    variantId,
    warehouseId: bodyWarehouseId,
    sku,
    hsn,
    alertQuantity = 5,
    lotNumber,
    expiryDate,
    expiryAlertDays = 30,
    description,
    image,
    priceWithoutTax = 0,
    purchasePrice = 0,
    taxId,
    taxType = "Exclusive",
    profitMargin = 0,
    salesPrice = 0,
    mrp = 0,
    discountType = "Percentage",
    discount = 0,
    openingStock = 0,
    status = "Active",
  } = req.body;

  // A product belongs to ONE warehouse's company (Manager: own warehouse; Super Admin: must choose)
  const owner = await resolveOwner(req, bodyWarehouseId);
  const warehouseId = owner.warehouseId;

  const resolvedName = name || itemName;
  if (!resolvedName || !resolvedName.trim()) {
    throw new apiError(400, "Item name is required");
  }

  // Generate or sanitize item code
  let finalItemCode = itemCode && itemCode.trim() ? itemCode.trim() : await generateItemCode();

  // Check duplicate item code
  const existingItem = await Item.findOne({ itemCode: finalItemCode });
  if (existingItem) {
    finalItemCode = await generateItemCode();
  }

  // Determine initial businessType
  let resolvedBusinessType = businessType;
  if (!resolvedBusinessType) {
    resolvedBusinessType =
      req.businessType && req.businessType !== "all" ? req.businessType : "poultry";
  }

  // Prepare initial warehouse stocks
  const initialStocks = [];
  const initialOpeningStock = Number(openingStock);
  // Blank product (opening stock 0) is allowed — stock is added later via Purchase.
  if (isNaN(initialOpeningStock) || initialOpeningStock < 0) {
    throw new apiError(400, "Opening Stock সঠিক সংখ্যা হতে হবে (০ বা তার বেশি)");
  }
  const initialBatches = [];
  if (warehouseId && initialOpeningStock > 0) {
    initialStocks.push({
      warehouseId,
      quantity: initialOpeningStock,
    });
    initialBatches.push({
      warehouseId,
      lotNumber: lotNumber ? lotNumber.trim() : "",
      createdDate: new Date(),
      expiryDate: expiryDate ? new Date(expiryDate) : null,
      addedQuantity: initialOpeningStock,
      remainingQuantity: initialOpeningStock,
      purchasePrice: Number(purchasePrice) || 0,
      purchaseCode: "OPENING",
    });
  }

  const itemPayload = withOwner(req, owner, {
    itemCode: finalItemCode,
    name: resolvedName.trim(),
    itemName: resolvedName.trim(),
    businessType: resolvedBusinessType,
    categoryId: categoryId || null,
    brandId: brandId || null,
    unitId: unitId || null,
    variantId: variantId || null,
    warehouseId: warehouseId || null,
    sku: sku ? sku.trim() : "",
    hsn: hsn ? hsn.trim() : "",
    alertQuantity: Number(alertQuantity) || 5,
    lotNumber: lotNumber ? lotNumber.trim() : "",
    expiryDate: expiryDate ? new Date(expiryDate) : null,
    expiryAlertDays: Number(expiryAlertDays) || 30,
    description: description ? description.trim() : "",
    image: image || "",
    itemImage: image || "",
    priceWithoutTax: Number(priceWithoutTax) || 0,
    purchasePrice: Number(purchasePrice) || Number(priceWithoutTax) || 0,
    taxId: taxId || null,
    taxType: taxType || "Exclusive",
    profitMargin: Number(profitMargin) || 0,
    salesPrice: Number(salesPrice) || 0,
    mrp: Number(mrp) || Number(salesPrice) || 0,
    discountType: discountType || "Percentage",
    discount: Number(discount) || 0,
    openingStock: initialOpeningStock,
    currentStock: initialOpeningStock,
    warehouseStocks: initialStocks,
    batches: initialBatches,
    status: status || "Active",
  });

  const newItem = await Item.create(itemPayload);

  const populated = await Item.findById(newItem._id)
    .populate("categoryId", "name code")
    .populate("brandId", "name code")
    .populate("unitId", "name shortName")
    .populate("taxId", "name taxPercentage")
    .populate("warehouseId", "name warehouseName");

  return res.status(201).json(new apiResponse(201, "Item created successfully", populated));
});

// PUT /api/v1/items/:id
export const updateItem = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const updateData = { ...req.body };
  delete updateData.batches; // batches are managed only by purchases/sales/returns
  // Stock quantities and ownership are system-managed: never trust them from the client
  delete updateData.currentStock;
  delete updateData.warehouseStocks;
  delete updateData.adminId;
  delete updateData.createdBy;

  if (updateData.name && !updateData.itemName) updateData.itemName = updateData.name;
  if (updateData.itemName && !updateData.name) updateData.name = updateData.itemName;
  if (updateData.image) updateData.itemImage = updateData.image;

  if (updateData.expiryDate !== undefined) {
    updateData.expiryDate = updateData.expiryDate ? new Date(updateData.expiryDate) : null;
  }
  if (updateData.expiryAlertDays !== undefined) {
    updateData.expiryAlertDays = Number(updateData.expiryAlertDays) || 30;
  }

  if (updateData.itemCode) {
    const existing = await Item.findOne({ itemCode: updateData.itemCode, _id: { $ne: id } });
    if (existing) {
      throw new apiError(400, "Item code already in use by another item");
    }
  }

  const query = scoped(req, { _id: id }, ITEM_SCOPE);

  // If openingStock changed and warehouse is set, adjust stock baseline
  const existingItem = await Item.findOne(query);
  if (!existingItem) {
    throw new apiError(404, "Item not found");
  }
  // The product's warehouse may only change inside its own company (Manager: never another one)
  if (updateData.warehouseId !== undefined && String(updateData.warehouseId || "") !== String(existingItem.warehouseId || "")) {
    const owner = await resolveOwner(req, updateData.warehouseId);
    if (String(owner.adminId) !== String(existingItem.adminId)) {
      throw new apiError(400, "পণ্যটি অন্য কোম্পানির গুদামে সরানো যাবে না। (A product cannot move to another company.)");
    }
    updateData.warehouseId = owner.warehouseId;
  } else {
    delete updateData.warehouseId;
  }
  const editBefore = editSnapshot(existingItem); // Edit History: state before this edit

  // When product purchase price changes, update only remaining OPENING batches.
  // Actual purchase batches must always retain their original purchase prices.
  if (updateData.purchasePrice !== undefined) {
    const newPurchasePrice = Number(updateData.purchasePrice);

    if (!Number.isFinite(newPurchasePrice) || newPurchasePrice < 0) {
      throw new apiError(400, "Purchase Price must be a valid non-negative number");
    }

    const oldPurchasePrice = Number(existingItem.purchasePrice) || 0;

    if (newPurchasePrice !== oldPurchasePrice) {
      for (const batch of existingItem.batches || []) {
        if (
          String(batch.purchaseCode || "").toUpperCase() === "OPENING" &&
          Number(batch.remainingQuantity) > 0
        ) {
          batch.purchasePrice = newPurchasePrice;
        }
      }
    }

    updateData.purchasePrice = newPurchasePrice;
  }

  if (updateData.openingStock !== undefined && Number(updateData.openingStock) !== existingItem.openingStock) {
    const stockDiff = Number(updateData.openingStock) - existingItem.openingStock;
    updateData.currentStock = Math.max(0, existingItem.currentStock + stockDiff);

    // Sync warehouseStocks
    const targetWhId = updateData.warehouseId || existingItem.warehouseId;
    if (targetWhId) {
      const whIndex = existingItem.warehouseStocks.findIndex(
        (ws) => ws.warehouseId && ws.warehouseId.toString() === targetWhId.toString()
      );
      if (whIndex >= 0) {
        existingItem.warehouseStocks[whIndex].quantity = Math.max(
          0,
          existingItem.warehouseStocks[whIndex].quantity + stockDiff
        );
      } else {
        existingItem.warehouseStocks.push({
          warehouseId: targetWhId,
          quantity: Math.max(0, updateData.currentStock),
        });
      }
      updateData.warehouseStocks = existingItem.warehouseStocks;
    }
  }

  Object.assign(existingItem, updateData);
  await existingItem.save();

  const updatedItem = await Item.findOne(query)
    .populate("categoryId", "name code")
    .populate("brandId", "name code")
    .populate("unitId", "name shortName")
    .populate("variantId", "name")
    .populate("taxId", "name taxPercentage")
    .populate("warehouseId", "name warehouseName");

  if (updatedItem) await logEdit(req, "Product", editBefore, updatedItem);

  return res.status(200).json(new apiResponse(200, "Item updated successfully", updatedItem));
});

// PATCH /api/v1/items/:id/status
export const toggleItemStatus = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const query = scoped(req, { _id: id }, ITEM_SCOPE);
  const item = await Item.findOne(query);
  if (!item) {
    throw new apiError(404, "Item not found");
  }

  const nextStatus = item.status && item.status.toLowerCase() === "active" ? "Inactive" : "Active";
  item.status = nextStatus;
  await item.save();

  return res.status(200).json(new apiResponse(200, `Item status updated to ${nextStatus}`, item));
});

// GET /api/v1/items/:id/stock-history
export const getItemStockHistory = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const query = scoped(req, { _id: id }, ITEM_SCOPE);
  const item = await Item.findOne(query)
    .populate("categoryId", "name code")
    .populate("brandId", "name code")
    .populate("unitId", "name shortName")
    .populate("warehouseId", "name warehouseName");

  if (!item) {
    throw new apiError(404, "Item not found");
  }

  const movements = [];
  // Managers (and warehouse-filtered views) only see movements of their own warehouse
  const moveWh = warehouseOf(req) || req.query.warehouseId || null;
  const whOnly = moveWh ? { warehouseId: moveWh } : {};

  // 1. Initial Opening Stock
  if (Number(item.openingStock) > 0) {
    movements.push({
      date: item.createdAt,
      type: "Opening Stock",
      code: "OPENING",
      partyName: "Initial Inventory",
      qtyIn: Number(item.openingStock),
      qtyOut: 0,
      note: "Initial stock baseline registered",
    });
  }

  // 2. Purchases (+ Inflow)
  const purchases = await Purchase.find({
    ...whOnly,
    "items.itemId": item._id,
    status: { $ne: "Cancelled" },
  }).select("purchaseCode purchaseDate supplierName items notes createdAt");

  for (const pr of purchases) {
    for (const it of pr.items || []) {
      if (it.itemId && it.itemId.toString() === item._id.toString()) {
        movements.push({
          date: pr.purchaseDate || pr.createdAt,
          type: "Purchase",
          code: pr.purchaseCode,
          partyName: pr.supplierName || "Supplier",
          qtyIn: Number(it.quantity) || 0,
          qtyOut: 0,
          unitPrice: Number(it.purchasePrice || it.unitPrice || 0),
          note: pr.notes || "",
        });
      }
    }
  }

  // 3. Sales (- Outflow)
  const sales = await Sale.find({
    ...whOnly,
    "items.itemId": item._id,
    status: { $ne: "Cancelled" },
  }).select("salesCode salesDate customerName items orderNote createdAt");

  for (const sl of sales) {
    for (const it of sl.items || []) {
      if (it.itemId && it.itemId.toString() === item._id.toString()) {
        movements.push({
          date: sl.salesDate || sl.createdAt,
          type: "Sale",
          code: sl.salesCode,
          partyName: sl.customerName || "Customer",
          qtyIn: 0,
          qtyOut: Number(it.quantity) || 0,
          unitPrice: Number(it.salesPrice || it.unitPrice || 0),
          note: sl.orderNote || "",
        });
      }
    }
  }

  // 4. Sales Returns (+ Inflow)
  const salesReturns = await SalesReturn.find({
    ...whOnly,
    "items.itemId": item._id,
  }).select("returnCode returnDate customerName items note createdAt");

  for (const sr of salesReturns) {
    for (const it of sr.items || []) {
      if (it.itemId && it.itemId.toString() === item._id.toString()) {
        movements.push({
          date: sr.returnDate || sr.createdAt,
          type: "Sales Return",
          code: sr.returnCode,
          partyName: sr.customerName || "Customer",
          qtyIn: Number(it.returnQuantity || it.quantity) || 0,
          qtyOut: 0,
          note: sr.note || "Returned to stock",
        });
      }
    }
  }

  // 5. Purchase Returns (- Outflow)
  const purchaseReturns = await PurchaseReturn.find({
    ...whOnly,
    "items.itemId": item._id,
  }).select("returnCode returnDate supplierName items note createdAt");

  for (const pr of purchaseReturns) {
    for (const it of pr.items || []) {
      if (it.itemId && it.itemId.toString() === item._id.toString()) {
        movements.push({
          date: pr.returnDate || pr.createdAt,
          type: "Purchase Return",
          code: pr.returnCode,
          partyName: pr.supplierName || "Supplier",
          qtyIn: 0,
          qtyOut: Number(it.returnQuantity || it.quantity) || 0,
          note: pr.note || "Returned to supplier",
        });
      }
    }
  }

  // 6. Stock Adjustments (+ or -)
  const adjustments = await StockAdjustment.find({
    ...whOnly,
    "items.itemId": item._id,
  }).select("adjustmentCode adjustmentDate adjustmentReason items createdAt");

  for (const adj of adjustments) {
    for (const it of adj.items || []) {
      if (it.itemId && it.itemId.toString() === item._id.toString()) {
        const isAddition = it.adjustmentType === "add" || it.adjustmentType === "Addition";
        movements.push({
          date: adj.adjustmentDate || adj.createdAt,
          type: "Stock Adjustment",
          code: adj.adjustmentCode,
          partyName: "Manual Adjustment",
          qtyIn: isAddition ? Number(it.quantity) || 0 : 0,
          qtyOut: isAddition ? 0 : Number(it.quantity) || 0,
          note: it.reason || adj.adjustmentReason || "",
        });
      }
    }
  }

  // 7. Warehouse Stock Transfers: only matter when viewing a single warehouse
  // (globally a transfer is net zero, so it would only add noise)
  if (moveWh) {
    const transfers = await StockTransfer.find({
      "items.itemId": item._id,
      status: { $ne: "Cancelled" },
      $or: [{ fromWarehouseId: moveWh }, { toWarehouseId: moveWh }],
    }).select("transferCode transferDate fromWarehouseId toWarehouseId items createdAt status");
    for (const tr of transfers) {
      const incoming = String(tr.toWarehouseId) === String(moveWh);
      for (const it of tr.items || []) {
        if (it.itemId && it.itemId.toString() === item._id.toString()) {
          const q = Number(it.quantity) || 0;
          movements.push({
            date: tr.transferDate || tr.createdAt,
            type: incoming ? "Transfer In" : "Transfer Out",
            code: tr.transferCode,
            partyName: "Warehouse Transfer",
            qtyIn: incoming ? q : 0,
            qtyOut: incoming ? 0 : q,
            note: "",
          });
        }
      }
    }
  }

  // Sort chronologically ascending
  movements.sort((a, b) => new Date(a.date) - new Date(b.date));

  // Compute running balance
  let running = 0;
  for (const m of movements) {
    running = running + (m.qtyIn || 0) - (m.qtyOut || 0);
    m.runningBalance = running;
  }

  // Batch-wise stock (one row per purchase receipt): create date, expiry, added & remaining qty
  const whFilterId = warehouseOf(req) || req.query.warehouseId || null;
  const whDocs = await Warehouse.find({}, "name warehouseName");
  const whNames = new Map(whDocs.map((w) => [String(w._id), w.name || w.warehouseName]));
  const batches = (item.batches || [])
    .filter((b) => !whFilterId || String(b.warehouseId) === String(whFilterId))
    // Nearest expiry first (non-expiry batches last), then oldest receipt first
    .sort((x, y) => {
      const xe = x.expiryDate ? new Date(x.expiryDate).getTime() : Infinity;
      const ye = y.expiryDate ? new Date(y.expiryDate).getTime() : Infinity;
      return xe - ye || new Date(x.createdDate) - new Date(y.createdDate);
    })
    .map((b) => ({
      _id: b._id,
      warehouseId: b.warehouseId,
      warehouseName: whNames.get(String(b.warehouseId)) || "",
      purchaseCode: b.purchaseCode || "",
      lotNumber: b.lotNumber || "",
      createdDate: b.createdDate,
      expiryDate: b.expiryDate,
      addedQuantity: b.addedQuantity,
      remainingQuantity: b.remainingQuantity,
      status: b.remainingQuantity <= 0 ? "Finished" : "Active",
    }));

  return res.status(200).json(
    new apiResponse(200, "Item stock history fetched successfully", {
      item,
      batches,
      movements,
      totalInflow: movements.reduce((sum, m) => sum + (m.qtyIn || 0), 0),
      totalOutflow: movements.reduce((sum, m) => sum + (m.qtyOut || 0), 0),
      currentStock: item.currentStock,
    })
  );
});

// DELETE /api/v1/items/:id
export const deleteItem = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const query = scoped(req, { _id: id }, ITEM_SCOPE);
  const item = await Item.findOne(query).populate("unitId", "name shortName");
  if (!item) {
    throw new apiError(404, "Item not found");
  }

  // 1. Guard against non-zero current stock
  if (Number(item.currentStock) > 0) {
    const unitStr = item.unitId?.shortName || item.unitId?.name || "units";
    throw new apiError(
      400,
      `Cannot delete item "${item.name}". Current stock is ${item.currentStock} ${unitStr}. Stock must be 0 before deletion. (পণ্যটির বর্তমান মজুদ ${item.currentStock} বিদ্যমান। স্টক শূন্য না করে মুছা সম্ভব নয়।)`
    );
  }

  // 2. Guard against active invoice references
  const [saleCount, purchaseCount] = await Promise.all([
    Sale.countDocuments({ "items.itemId": id }),
    Purchase.countDocuments({ "items.itemId": id }),
  ]);

  if (saleCount > 0 || purchaseCount > 0) {
    throw new apiError(
      400,
      `Cannot delete item "${item.name}". It is referenced in ${saleCount} sales invoice(s) and ${purchaseCount} purchase order(s). Please set its status to Inactive instead. (পণ্যটি বিক্রয় অথবা ক্রয় ইনভয়েসে ব্যবহৃত হয়েছে। ডিলিট না করে ইন-অ্যাক্টিভ করুন।)`
    );
  }

  await logDeletion(req, "Item", item);
  await Item.deleteOne({ _id: item._id });

  return res.status(200).json(new apiResponse(200, "Item deleted successfully", null));
});

// POST /api/v1/items/import
export const importItems = asyncHandler(async (req, res) => {
  const { items } = req.body;
  if (!Array.isArray(items) || items.length === 0) {
    throw new apiError(400, "Items array is required for bulk import");
  }

  if (items.length > 500) {
    throw new apiError(400, "Maximum batch size for import is 500 items");
  }

  // ONE company per import (Super Admin: the chosen company / warehouse); names are matched only
  // against that company's own categories, brands, units, taxes and (visible) warehouses
  const companyId = await resolveCompany(req, req.body);
  const [categories, brands, units, warehouses, taxes] = await Promise.all([
    Category.find({ adminId: companyId }),
    Brand.find({ adminId: companyId }),
    Unit.find({ adminId: companyId }),
    Warehouse.find({ $and: [{ adminId: companyId }, visibilityFilter(req, { fields: ["_id"] })] }),
    Tax.find({ adminId: companyId }),
  ]);
  const defaultWarehouseId = mongoose.Types.ObjectId.isValid(req.body.warehouseId) ? String(req.body.warehouseId) : null;

  // Rows are read through a tolerant accessor: header case, spaces, underscores and a UTF-8 BOM
  // (Excel adds one to the first header) no longer make a column "missing".
  const normKey = (k) => String(k || "").replace(/^\uFEFF/, "").toLowerCase().replace(/[^a-z0-9\u0980-\u09ff]/g, "");
  const pick = (row, ...keys) => {
    for (const k of keys) {
      const v = row[k];
      if (v !== undefined && v !== null && String(v).trim() !== "") return v;
    }
    const wanted = new Set(keys.map(normKey));
    for (const [k, v] of Object.entries(row)) {
      if (wanted.has(normKey(k)) && v !== undefined && v !== null && String(v).trim() !== "") return v;
    }
    return "";
  };
  const str = (v) => String(v ?? "").trim();
  const num = (v, fallback = 0) => {
    const n = Number(String(v ?? "").replace(/[,৳\s]/g, ""));
    return Number.isFinite(n) ? n : fallback;
  };
  const lower = (v) => str(v).toLowerCase();

  const categoryMap = new Map(categories.filter((c) => c.name).map((c) => [lower(c.name), c._id]));
  const brandMap = new Map(brands.filter((b) => b.name).map((b) => [lower(b.name), b._id]));
  const unitMap = new Map();
  for (const u of units) {
    if (u.name) unitMap.set(lower(u.name), u._id);
    if (u.shortName) unitMap.set(lower(u.shortName), u._id);
  }
  const warehouseMap = new Map(
    warehouses.filter((w) => w.name || w.warehouseName).map((w) => [lower(w.name || w.warehouseName), w._id])
  );
  const taxMap = new Map(taxes.filter((t) => t.name).map((t) => [lower(t.name), t._id]));

  // Item codes: ONE scan for the highest IT#### number, then count up in memory. The old per-row
  // "latest created item" lookup returned the same code for rows saved in the same millisecond,
  // which randomly failed with a duplicate-key error.
  const codeDocs = await Item.find({ itemCode: /^IT\d+$/i }).select("itemCode").lean();
  const usedCodes = new Set(codeDocs.map((d) => String(d.itemCode).toUpperCase()));
  let codeSeq = codeDocs.reduce((m, d) => Math.max(m, parseInt(String(d.itemCode).slice(2), 10) || 0), 0);
  const nextImportCode = () => {
    let code;
    do {
      codeSeq += 1;
      code = `IT${String(codeSeq).padStart(4, "0")}`;
    } while (usedCodes.has(code));
    usedCodes.add(code);
    return code;
  };

  const importedList = [];
  const errors = [];

  for (let i = 0; i < items.length; i++) {
    const row = items[i] && typeof items[i] === "object" ? items[i] : {};
    const name = str(pick(row, "ItemName", "Item Name", "name", "itemName", "Product Name", "পণ্যের নাম"));
    if (!name) {
      // A completely empty line (trailing blank rows from Excel) is skipped silently
      if (Object.values(row).every((v) => str(v) === "")) continue;
      errors.push(`Row ${i + 1}: Item Name is required`);
      continue;
    }

    let itemCode = str(pick(row, "ItemCode", "Item Code", "itemCode"));
    if (!itemCode) {
      itemCode = nextImportCode();
    } else if (usedCodes.has(itemCode.toUpperCase()) || (await Item.exists({ itemCode }))) {
      itemCode = nextImportCode();
    } else {
      usedCodes.add(itemCode.toUpperCase());
    }

    const categoryName = lower(pick(row, "Category", "category", "categoryName"));
    const brandName = lower(pick(row, "Brand", "brand", "brandName"));
    const unitName = lower(pick(row, "Unit", "unit", "unitName"));
    const warehouseName = lower(pick(row, "Warehouse", "warehouse", "warehouseName"));
    const taxName = lower(pick(row, "Tax", "tax", "taxName"));

    const categoryId = categoryMap.get(categoryName) || null;
    const brandId = brandMap.get(brandName) || null;
    const unitId = unitMap.get(unitName) || null;
    // Warehouse resolution (never silently drop stock into the wrong warehouse)
    let warehouseId = warehouseMap.get(warehouseName) || null;
    const importedStockQty = num(pick(row, "OpeningStock", "Opening Stock", "openingStock", "stock"));
    if (warehouseName && !warehouseId) {
      errors.push(`Row ${i + 1}: Warehouse "${str(pick(row, "Warehouse", "warehouse", "warehouseName"))}" not found`);
      continue;
    }
    if (!warehouseId) {
      // the warehouse chosen for the whole import, or the company's only (Manager: own) warehouse
      if (defaultWarehouseId && warehouses.some((w) => String(w._id) === defaultWarehouseId)) warehouseId = defaultWarehouseId;
      else if (warehouses.length === 1) warehouseId = warehouses[0]._id;
      else {
        errors.push(`Row ${i + 1}: Warehouse is required (choose one for the import or fill the Warehouse column)`);
        continue;
      }
    }
    const taxId = taxMap.get(taxName) || null;

    const purchasePrice = Math.max(0, num(pick(row, "PurchasePrice", "Purchase Price", "purchasePrice", "priceWithoutTax")));
    const priceWithoutTax = purchasePrice;
    const salesPrice = Math.max(0, num(pick(row, "SalesPrice", "Sales Price", "salesPrice"), purchasePrice) || purchasePrice);
    const profitMargin = purchasePrice > 0 ? Number((((salesPrice - purchasePrice) / purchasePrice) * 100).toFixed(2)) : 0;
    const openingStock = Math.max(0, importedStockQty);
    const alertQuantity = num(pick(row, "AlertQty", "Alert Quantity", "alertQuantity"), 5) || 5;
    const rawScope = lower(pick(row, "BusinessScope", "Business Scope", "businessType", "Business Type") || (req.businessType && req.businessType !== "all" ? req.businessType : "poultry"));
    const businessType = req.businessLocked ? req.businessType : ["poultry", "medicine", "both"].includes(rawScope) ? rawScope : "poultry";

    const warehouseStocks = [];
    if (warehouseId && openingStock > 0) {
      warehouseStocks.push({ warehouseId, quantity: openingStock });
    }

    const rowExpiryRaw = str(pick(row, "ExpiryDate", "Expiry Date", "expiryDate"));
    const rowExpiry = rowExpiryRaw ? new Date(rowExpiryRaw) : null;
    if (rowExpiry && isNaN(rowExpiry.getTime())) {
      errors.push(`Row ${i + 1}: ExpiryDate "${rowExpiryRaw}" is not a valid date (use YYYY-MM-DD)`);
      continue;
    }
    const rowLot = str(pick(row, "LotNumber", "Lot Number", "lotNumber", "Batch"));

    try {
      const created = await Item.create(withOwner(req, { adminId: companyId, warehouseId }, {
        itemCode,
        name,
        itemName: name,
        businessType: ["poultry", "medicine", "both"].includes(businessType) ? businessType : "poultry",
        categoryId,
        brandId,
        unitId,
        warehouseId,
        taxId,
        sku: str(pick(row, "SKU", "sku")),
        hsn: str(pick(row, "HSN", "hsn")),
        description: str(pick(row, "Description", "description")),
        lotNumber: rowLot,
        expiryDate: rowExpiry,
        priceWithoutTax,
        purchasePrice,
        profitMargin,
        salesPrice,
        mrp: num(pick(row, "MRP", "mrp"), salesPrice) || salesPrice,
        openingStock,
        currentStock: openingStock,
        alertQuantity,
        warehouseStocks,
        batches: warehouseStocks.map((w) => ({ warehouseId: w.warehouseId, lotNumber: rowLot, createdDate: new Date(), expiryDate: rowExpiry, addedQuantity: w.quantity, remainingQuantity: w.quantity, purchasePrice, purchaseCode: "OPENING" })),
        status: "Active",
      }));
      importedList.push(created);
    } catch (err) {
      usedCodes.delete(String(itemCode).toUpperCase());
      errors.push(`Row ${i + 1} (${name}): ${err.code === 11000 ? "Duplicate item code" : err.message}`);
    }
  }

  return res.status(200).json(
    new apiResponse(200, `Successfully imported ${importedList.length} items (${errors.length} failed)`, {
      importedCount: importedList.length,
      failedCount: errors.length,
      errorCount: errors.length,
      errors: errors.slice(0, 50),
    })
  );
});
