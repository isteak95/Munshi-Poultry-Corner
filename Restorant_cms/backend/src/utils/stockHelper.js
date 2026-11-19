import { apiError } from "./apiError.js";

/**
 * Central stock engine (single source of truth for stock math).
 * Every purchase / sale / return / adjustment must go through these helpers so
 * currentStock, warehouseStocks[] and FIFO batches[] never drift apart.
 */

const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const same = (a, b) => String(a) === String(b);

export const getWarehouseQty = (itemDoc, warehouseId) => {
  const w = (itemDoc.warehouseStocks || []).find((x) => same(x.warehouseId, warehouseId));
  return w ? Number(w.quantity) || 0 : 0;
};

const setWarehouseQty = (itemDoc, warehouseId, qty) => {
  const idx = (itemDoc.warehouseStocks || []).findIndex((x) => same(x.warehouseId, warehouseId));
  if (idx === -1) itemDoc.warehouseStocks.push({ warehouseId, quantity: Math.max(0, r2(qty)) });
  else itemDoc.warehouseStocks[idx].quantity = Math.max(0, r2(qty));
};

// FEFO: earliest EXPIRY is consumed first (batches without an expiry go last); ties fall back to oldest receipt.
const fefoOrder = (a, b) => {
  const ea = a.expiryDate ? new Date(a.expiryDate).getTime() : Infinity;
  const eb = b.expiryDate ? new Date(b.expiryDate).getTime() : Infinity;
  if (ea !== eb) return ea < eb ? -1 : 1;
  return new Date(a.createdDate) - new Date(b.createdDate);
};

const whBatches = (itemDoc, warehouseId) =>
  (itemDoc.batches || [])
    .filter((b) => same(b.warehouseId, warehouseId))
    .sort(fefoOrder);

// Item.expiryDate / lotNumber always mirror the oldest batch that still has stock,
// so when an old batch is exhausted the next batch's dates automatically take effect.
export const refreshActiveBatch = (itemDoc) => {
  const active = (itemDoc.batches || [])
    .filter((b) => (Number(b.remainingQuantity) || 0) > 0)
    .sort(fefoOrder)[0];
  if (active) {
    itemDoc.expiryDate = active.expiryDate || null;
    itemDoc.lotNumber = active.lotNumber || itemDoc.lotNumber || "";
  }
};

export const assertStock = (itemDoc, warehouseId, qty, label) => {
  const available = getWarehouseQty(itemDoc, warehouseId);
  if (available + 1e-9 < Number(qty)) {
    throw new apiError(
      400,
      `স্টক পর্যাপ্ত নয়: "${label || itemDoc.name}" — প্রয়োজন ${qty}, মজুত আছে ${available}। (Insufficient stock)`
    );
  }
};

/** Add received stock as a NEW batch. */
export const addStock = (itemDoc, warehouseId, qty, meta = {}) => {
  const q = Number(qty) || 0;
  if (q <= 0) return;
  itemDoc.currentStock = r2((itemDoc.currentStock || 0) + q);
  setWarehouseQty(itemDoc, warehouseId, getWarehouseQty(itemDoc, warehouseId) + q);
  itemDoc.batches.push({
    warehouseId,
    purchaseId: meta.purchaseId || null,
    purchaseCode: meta.purchaseCode || "",
    lotNumber: meta.lotNumber || "",
    createdDate: meta.createdDate ? new Date(meta.createdDate) : new Date(),
    expiryDate: meta.expiryDate ? new Date(meta.expiryDate) : null,
    addedQuantity: q,
    remainingQuantity: q,
    purchasePrice: Number(meta.purchasePrice) || 0,
  });
  refreshActiveBatch(itemDoc);
};

/** Remove stock FIFO (legacy un-batched stock first, then oldest batch). Throws if short. */
export const deductStock = (itemDoc, warehouseId, qty, { allowNegative = false, label } = {}) => {
  const q = Number(qty) || 0;
  if (q <= 0) return;
  if (!allowNegative) assertStock(itemDoc, warehouseId, q, label);
  const batches = whBatches(itemDoc, warehouseId);
  const batchTotal = batches.reduce((s, b) => s + (Number(b.remainingQuantity) || 0), 0);
  const legacy = Math.max(0, getWarehouseQty(itemDoc, warehouseId) - batchTotal);
  let left = Math.max(0, q - legacy);
  const allocations = [];
  if (Math.min(q, legacy) > 0) allocations.push({ qty: Math.min(q, legacy), legacy: true });
  for (const b of batches) {
    if (left <= 0) break;
    const take = Math.min(left, Number(b.remainingQuantity) || 0);
    b.remainingQuantity = r2(b.remainingQuantity - take);
    left = r2(left - take);
    if (take > 0)
      allocations.push({
        qty: take,
        lotNumber: b.lotNumber,
        createdDate: b.createdDate,
        expiryDate: b.expiryDate,
        purchasePrice: b.purchasePrice,
        purchaseCode: b.purchaseCode,
      });
  }
  itemDoc.currentStock = Math.max(0, r2((itemDoc.currentStock || 0) - q));
  setWarehouseQty(itemDoc, warehouseId, getWarehouseQty(itemDoc, warehouseId) - q);
  refreshActiveBatch(itemDoc);
  return allocations;
};

/**
 * Weighted TRUE purchase cost per unit of the stock a deduction consumed (its FEFO allocations).
 * Un-batched legacy stock and batches saved without a price use `fallback` (the product's
 * purchase price).
 */
export const allocationUnitCost = (allocations, fallback = 0) => {
  const fb = Number(fallback) || 0;
  let qty = 0;
  let value = 0;
  for (const a of allocations || []) {
    const q = Number(a.qty) || 0;
    qty += q;
    value += q * (Number(a.purchasePrice) > 0 ? Number(a.purchasePrice) : fb);
  }
  return qty > 0 ? r2(value / qty) : fb;
};

/** Move stock between warehouses keeping batch dates (currentStock total unchanged). */
export const transferStock = (itemDoc, fromWh, toWh, qty, { allowNegative = false } = {}) => {
  const allocs = deductStock(itemDoc, fromWh, qty, { allowNegative, label: itemDoc.name }) || [];
  const total = Number(qty) || 0;
  itemDoc.currentStock = r2((itemDoc.currentStock || 0) + total); // deduct reduced the global total; transfer keeps it
  setWarehouseQty(itemDoc, toWh, getWarehouseQty(itemDoc, toWh) + total);
  let tracked = 0;
  for (const a of allocs) {
    if (a.legacy) continue;
    tracked += a.qty;
    itemDoc.batches.push({
      warehouseId: toWh,
      lotNumber: a.lotNumber,
      createdDate: a.createdDate,
      expiryDate: a.expiryDate,
      addedQuantity: a.qty,
      remainingQuantity: a.qty,
      purchasePrice: a.purchasePrice,
      purchaseCode: a.purchaseCode,
    });
  }
  refreshActiveBatch(itemDoc);
};

/** Put stock back (sale delete / sales return / purchase-return delete). Refills newest-consumed batch first. */
export const restoreStock = (itemDoc, warehouseId, qty) => {
  let left = Number(qty) || 0;
  if (left <= 0) return;
  itemDoc.currentStock = r2((itemDoc.currentStock || 0) + left);
  setWarehouseQty(itemDoc, warehouseId, getWarehouseQty(itemDoc, warehouseId) + left);
  // Stock leaves in FEFO order, so the batches of a warehouse always look like
  //   [empty, empty, PARTLY USED, full, full]   (earliest expiry -> latest)
  // The batch that was depleted LAST is therefore the last one (in FEFO order) that has room.
  // Returned stock goes back there first and then walks backwards towards older batches. Filling
  // from the front (the old behaviour) put a small return into the very first, long-finished and
  // possibly expired batch and "revived" it.
  const batches = whBatches(itemDoc, warehouseId).reverse();
  for (const b of batches) {
    if (left <= 0) break;
    const room = Math.max(0, (Number(b.addedQuantity) || 0) - (Number(b.remainingQuantity) || 0));
    const put = Math.min(room, left);
    b.remainingQuantity = r2((b.remainingQuantity || 0) + put);
    left = r2(left - put);
  }
  refreshActiveBatch(itemDoc);
};

/** Undo a purchase receipt: drop its batch and its quantity. */
export const removePurchaseStock = (itemDoc, warehouseId, purchaseId, qty) => {
  const idx = (itemDoc.batches || []).findIndex((b) => same(b.purchaseId, purchaseId));
  if (idx !== -1) {
    const b = itemDoc.batches[idx];
    const remaining = Number(b.remainingQuantity) || 0;
    if (remaining + 1e-9 < Number(b.addedQuantity)) {
      throw new apiError(400, `এই ক্রয়ের স্টক ইতিমধ্যে বিক্রি/ব্যবহার হয়েছে ("${itemDoc.name}")। পরিবর্তন সম্ভব নয়।`);
    }
    itemDoc.batches.splice(idx, 1);
  }
  itemDoc.currentStock = Math.max(0, r2((itemDoc.currentStock || 0) - qty));
  setWarehouseQty(itemDoc, warehouseId, getWarehouseQty(itemDoc, warehouseId) - qty);
  refreshActiveBatch(itemDoc);
};

/** Throws if any batch of this purchase has already been (partly) consumed. */
export const assertPurchaseRemovable = async (ItemModel, purchase) => {
  for (const row of purchase.items || []) {
    const doc = await ItemModel.findById(row.itemId);
    const b = doc?.batches?.find((x) => String(x.purchaseId) === String(purchase._id));
    if (b && (Number(b.remainingQuantity) || 0) + 1e-9 < Number(b.addedQuantity)) {
      throw new apiError(
        400,
        `"${row.itemName || doc.name}" এর এই ক্রয়ের স্টক ইতিমধ্যে বিক্রি/ব্যবহার হয়েছে, তাই পরিবর্তন/ডিলিট করা যাবে না।`
      );
    }
  }
};
