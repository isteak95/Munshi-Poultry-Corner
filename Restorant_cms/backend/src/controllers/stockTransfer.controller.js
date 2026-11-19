import { StockTransfer } from "../models/stockTransfer.model.js";
import { Item } from "../models/item.model.js";
import { Warehouse } from "../models/warehouse.model.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { apiError } from "../utils/apiError.js";
import { apiResponse } from "../utils/apiResponse.js";
import { transferStock } from "../utils/stockHelper.js";
import { scoped, resolveOwner, withCompany, assertItemsOfCompany, assertOwned } from "../utils/access.js";

// A stock transfer is visible on either side of the move (ONE rule, utils/access.js)
const TRANSFER_SCOPE = { fields: ["fromWarehouseId", "toWarehouseId"] };

/** Source = the user's warehouse rule (Manager: own); destination = a warehouse of the SAME company */
const resolveTransferOwnership = async (req, fromId, toId) => {
  const owner = await resolveOwner(req, fromId);
  const dest = await Warehouse.findById(toId).select("name adminId").lean();
  if (!dest) throw new apiError(404, "Destination warehouse not found");
  if (String(dest.adminId || "") !== String(owner.adminId)) {
    throw new apiError(400, "অন্য কোম্পানির গুদামে স্টক পাঠানো যাবে না। (Stock cannot move to another company.)");
  }
  return owner;
};
import { toBDDate, toBDDateKeepTime } from "../utils/bdTime.js";
import { logDeletion } from "../utils/trashHelper.js";
import { requestBusiness } from "../utils/businessFilterHelper.js";

// Single-record tenant/creator isolation (same rule as the list endpoint)
const assertTransferAccess = async (req, id) => {
  if (!(await StockTransfer.exists(scoped(req, { _id: id }, TRANSFER_SCOPE)))) {
    throw new apiError(404, "Stock transfer not found or access denied");
  }
};

// Helper to generate next Stock Transfer Code ST0001+
const generateTransferCode = async () => {
  const last = await StockTransfer.findOne({ transferCode: /^ST\d+$/i }).sort({ createdAt: -1 });
  if (!last || !last.transferCode) return "ST0001";
  const match = last.transferCode.match(/\d+$/);
  if (!match) return "ST0001";
  const nextNum = parseInt(match[0], 10) + 1;
  return `ST${String(nextNum).padStart(4, "0")}`;
};

// GET /api/v1/stock-transfers
export const getAllStockTransfers = asyncHandler(async (req, res) => {
  const { businessType, fromWarehouseId, toWarehouseId, search } = req.query;
  const query = {};

  const effectiveBusiness = requestBusiness(req, businessType);
  if (effectiveBusiness && effectiveBusiness !== "all") {
    query.businessType = { $in: [effectiveBusiness, "both"] };
  }

  if (fromWarehouseId) query.fromWarehouseId = fromWarehouseId;
  if (toWarehouseId) query.toWarehouseId = toWarehouseId;

  if (search) {
    const searchRegex = new RegExp(search.trim(), "i");
    query.$or = [{ transferCode: searchRegex }, { note: searchRegex }, { "items.itemName": searchRegex }];
  }

  const finalQuery = scoped(req, query, TRANSFER_SCOPE);

  const transfers = await StockTransfer.find(finalQuery)
    .populate("fromWarehouseId", "name warehouseName")
    .populate("toWarehouseId", "name warehouseName")
    .populate("items.itemId", "name itemCode currentStock")
    .populate("createdBy", "name username email roleName")
    .populate("adminId", "name username email")
    .sort({ transferDate: -1, createdAt: -1 });

  return res.status(200).json(
    new apiResponse(200, "Stock transfers retrieved successfully", {
      transfers,
      total: transfers.length,
    })
  );
});

// GET /api/v1/stock-transfers/:id
export const getStockTransferById = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const query = scoped(req, { _id: id }, TRANSFER_SCOPE);
  const transfer = await StockTransfer.findOne(query)
    .populate("fromWarehouseId", "name warehouseName")
    .populate("toWarehouseId", "name warehouseName")
    .populate("items.itemId", "name itemCode currentStock alertQuantity")
    .populate("createdBy", "name email");

  if (!transfer) {
    throw new apiError(404, "Stock transfer not found");
  }

  return res.status(200).json(new apiResponse(200, "Stock transfer retrieved successfully", transfer));
});

// POST /api/v1/stock-transfers
export const createStockTransfer = asyncHandler(async (req, res) => {
  const {
    transferCode,
    transferDate = new Date(),
    fromWarehouseId,
    toWarehouseId,
    businessType,
    items,
    note = "",
  } = req.body;

  if (!fromWarehouseId || !toWarehouseId) {
    throw new apiError(400, "Both source and destination warehouses are required");
  }

  if (fromWarehouseId.toString() === toWarehouseId.toString()) {
    throw new apiError(400, "Source and destination warehouses cannot be the same");
  }

  if (!Array.isArray(items) || items.length === 0) {
    throw new apiError(400, "At least one item must be added for stock transfer");
  }

  // Managers can only send stock OUT of their own warehouse; both sides in the same company
  const owner = await resolveTransferOwnership(req, fromWarehouseId, toWarehouseId);
  await assertItemsOfCompany(items, owner.adminId);

  // Validate warehouses exist
  const [sourceWh, destWh] = await Promise.all([
    Warehouse.findById(fromWarehouseId),
    Warehouse.findById(toWarehouseId),
  ]);

  if (!sourceWh || !destWh) {
    throw new apiError(404, "One or both selected warehouses were not found");
  }

  let totalQty = 0;
  const sanitizedItems = [];

  // Validate items and warehouse stocks
  for (const itm of items) {
    const qty = Number(itm.quantity);
    if (!qty || qty <= 0) {
      throw new apiError(400, `Invalid transfer quantity for item`);
    }

    const dbItem = await Item.findById(itm.itemId || itm._id);
    if (!dbItem) {
      throw new apiError(404, `Item not found: ${itm.itemName || itm.itemId}`);
    }

    // Check stock in fromWarehouseId
    const sourceStockIndex = dbItem.warehouseStocks.findIndex(
      (ws) => ws.warehouseId && ws.warehouseId.toString() === fromWarehouseId.toString()
    );

    const availableStock = sourceStockIndex >= 0 ? dbItem.warehouseStocks[sourceStockIndex].quantity : dbItem.currentStock;

    if (availableStock < qty) {
      throw new apiError(
        400,
        `Insufficient stock for '${dbItem.name}' in warehouse '${sourceWh.name || sourceWh.warehouseName}'. Available: ${availableStock}, Requested: ${qty}`
      );
    }

    // Move stock (FIFO batches travel with the goods)
    transferStock(dbItem, fromWarehouseId, toWarehouseId, qty);

    await dbItem.save();

    totalQty += qty;
    sanitizedItems.push({
      itemId: dbItem._id,
      itemName: dbItem.name,
      itemCode: dbItem.itemCode,
      quantity: qty,
      unit: itm.unit || "Piece",
    });
  }

  let finalCode = transferCode && transferCode.trim() ? transferCode.trim() : await generateTransferCode();
  const existing = await StockTransfer.findOne({ transferCode: finalCode });
  if (existing) {
    finalCode = await generateTransferCode();
  }

  const newTransfer = await StockTransfer.create(withCompany(req, owner.adminId, {
    transferCode: finalCode,
    transferDate: toBDDate(transferDate),
    fromWarehouseId,
    toWarehouseId,
    businessType: businessType || (req.businessType !== "all" ? req.businessType : "both"),
    items: sanitizedItems,
    totalQuantity: totalQty,
    note: note ? note.trim() : "",
    status: "Completed",
  }));

  const populated = await StockTransfer.findById(newTransfer._id)
    .populate("fromWarehouseId", "name warehouseName")
    .populate("toWarehouseId", "name warehouseName")
    .populate("items.itemId", "name itemCode");

  return res.status(201).json(new apiResponse(201, "Stock transfer completed successfully", populated));
});

// PUT /api/v1/stock-transfers/:id (Revert old movements & apply new transfer)
export const updateStockTransfer = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const {
    transferDate,
    fromWarehouseId,
    toWarehouseId,
    businessType,
    items,
    note,
  } = req.body;

  await assertTransferAccess(req, id);
  const transfer = await StockTransfer.findById(id);
  if (!transfer) {
    throw new apiError(404, "Stock transfer not found");
  }
  assertOwned(transfer, "Stock transfer");

  // 1. Validate EVERYTHING that can fail cheaply before touching any stock
  const targetFrom = fromWarehouseId || transfer.fromWarehouseId;
  const targetTo = toWarehouseId || transfer.toWarehouseId;

  if (targetFrom.toString() === targetTo.toString()) {
    throw new apiError(400, "Source and destination warehouses cannot be the same");
  }
  const editOwner = await resolveTransferOwnership(req, targetFrom, targetTo);
  if (String(editOwner.adminId) !== String(transfer.adminId)) {
    throw new apiError(400, "ট্রান্সফারটি অন্য কোম্পানিতে সরানো যাবে না। (A transfer cannot move to another company.)");
  }

  const [sourceWh, destWh] = await Promise.all([
    Warehouse.findById(targetFrom),
    Warehouse.findById(targetTo),
  ]);

  if (!sourceWh || !destWh) {
    throw new apiError(404, "One or both selected warehouses were not found");
  }

  const itemsToProcess = Array.isArray(items) && items.length > 0 ? items : transfer.items;
  for (const itm of itemsToProcess) {
    if (!(Number(itm.quantity) > 0)) {
      throw new apiError(400, "Transfer quantity must be greater than zero");
    }
  }

  // 2. Snapshot every item we are about to touch so a failure half-way restores the exact stock
  const touchedIds = [
    ...new Set([
      ...transfer.items.map((i) => String(i.itemId)),
      ...itemsToProcess.map((i) => String(i.itemId || i._id)),
    ]),
  ];
  const snapshots = await Item.find({ _id: { $in: touchedIds } }).lean();

  let totalQty = 0;
  const sanitizedItems = [];

  try {
    // 2a. Roll back previous movements (destination -> source)
    for (const itm of transfer.items) {
      const dbItem = await Item.findById(itm.itemId);
      if (dbItem) {
        transferStock(dbItem, transfer.toWarehouseId, transfer.fromWarehouseId, itm.quantity, { allowNegative: true });
        await dbItem.save();
      }
    }

    // 2b. Apply the new movements (uses the RESOLVED warehouses, not raw body values)
    for (const itm of itemsToProcess) {
      const qty = Number(itm.quantity);
      const dbItem = await Item.findById(itm.itemId || itm._id);
      if (!dbItem) {
        throw new apiError(404, `Item not found: ${itm.itemName || itm.itemId}`);
      }

      const sourceStockIndex = dbItem.warehouseStocks.findIndex(
        (ws) => ws.warehouseId && ws.warehouseId.toString() === targetFrom.toString()
      );
      const availableStock = sourceStockIndex >= 0 ? dbItem.warehouseStocks[sourceStockIndex].quantity : 0;
      if (availableStock < qty) {
        throw new apiError(
          400,
          `Insufficient stock for '${dbItem.name}' in warehouse '${sourceWh.name || sourceWh.warehouseName}'. Available: ${availableStock}, Requested: ${qty}`
        );
      }

      // Move stock (FEFO batches travel with the goods)
      transferStock(dbItem, targetFrom, targetTo, qty);
      await dbItem.save();

      totalQty += qty;
      sanitizedItems.push({
        itemId: dbItem._id,
        itemName: dbItem.name,
        itemCode: dbItem.itemCode,
        quantity: qty,
        unit: itm.unit || "Piece",
      });
    }
  } catch (err) {
    for (const sn of snapshots) {
      await Item.updateOne(
        { _id: sn._id },
        { $set: { currentStock: sn.currentStock, warehouseStocks: sn.warehouseStocks, batches: sn.batches, expiryDate: sn.expiryDate, lotNumber: sn.lotNumber } }
      );
    }
    throw err;
  }

  if (transferDate) transfer.transferDate = toBDDateKeepTime(transferDate, transfer.transferDate);
  transfer.fromWarehouseId = targetFrom;
  transfer.toWarehouseId = targetTo;
  if (businessType) transfer.businessType = businessType;
  if (note !== undefined) transfer.note = note ? note.trim() : "";

  transfer.items = sanitizedItems;
  transfer.totalQuantity = totalQty;

  await transfer.save();

  const populated = await StockTransfer.findById(transfer._id)
    .populate("fromWarehouseId", "name warehouseName")
    .populate("toWarehouseId", "name warehouseName")
    .populate("items.itemId", "name itemCode");

  return res.status(200).json(new apiResponse(200, "Stock transfer updated successfully", populated));
});

// DELETE /api/v1/stock-transfers/:id (Revert stock and delete transfer record)
export const deleteStockTransfer = asyncHandler(async (req, res) => {
  const { id } = req.params;
  await assertTransferAccess(req, id);
  const transfer = await StockTransfer.findById(id);
  if (!transfer) {
    throw new apiError(404, "Stock transfer not found");
  }
  assertOwned(transfer, "Stock transfer");

  // Reverse stock movements
  for (const itm of transfer.items) {
    const dbItem = await Item.findById(itm.itemId);
    if (dbItem) {
      // Move stock back: destination -> source
      transferStock(dbItem, transfer.toWarehouseId, transfer.fromWarehouseId, itm.quantity, { allowNegative: true });

      await dbItem.save();
    }
  }

  await logDeletion(req, "Stock Transfer", transfer);
  await StockTransfer.findByIdAndDelete(id);

  return res.status(200).json(new apiResponse(200, "Stock transfer cancelled and stock reversed successfully", null));
});
