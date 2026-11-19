import { bdDayString } from "./bdTime.js";

const DAY_MS = 24 * 60 * 60 * 1000;

// Whole days between today (Bangladesh calendar) and the expiry day. Negative = expired.
export const daysUntil = (expiry) => {
  const todayStr = bdDayString(new Date());
  return Math.round(
    (new Date(`${bdDayString(expiry)}T00:00:00Z`) - new Date(`${todayStr}T00:00:00Z`)) / DAY_MS
  );
};

/**
 * Expiry summary of an item (plain object or mongoose doc), optionally for one warehouse.
 * Only batches that still have stock count. Nearest (earliest) expiry comes first.
 * Falls back to the item-level expiryDate for legacy items without batch data.
 */
export const summarizeExpiry = (item, warehouseId = null) => {
  const obj = typeof item.toObject === "function" ? item.toObject() : item;
  const wh = warehouseId ? String(warehouseId) : null;
  const batches = (obj.batches || [])
    .filter((b) => (Number(b.remainingQuantity) || 0) > 0)
    .filter((b) => !wh || String(b.warehouseId?._id || b.warehouseId) === wh)
    .map((b) => ({
      warehouseId: b.warehouseId,
      purchaseCode: b.purchaseCode || "",
      lotNumber: b.lotNumber || "",
      createdDate: b.createdDate,
      expiryDate: b.expiryDate || null,
      remainingQuantity: Number(b.remainingQuantity) || 0,
    }))
    .sort((x, y) => {
      if (!x.expiryDate && !y.expiryDate) return new Date(x.createdDate) - new Date(y.createdDate);
      if (!x.expiryDate) return 1; // non-expiry batches last
      if (!y.expiryDate) return -1;
      return new Date(x.expiryDate) - new Date(y.expiryDate);
    });

  const withExpiry = batches.filter((b) => b.expiryDate);
  let nearestExpiryDate = withExpiry.length ? withExpiry[0].expiryDate : null;
  let nearestExpiryQty = withExpiry.length ? withExpiry[0].remainingQuantity : 0;

  if (!nearestExpiryDate && !batches.length && obj.expiryDate) {
    nearestExpiryDate = obj.expiryDate; // legacy item-level expiry
  }
  return {
    expiryBatches: batches,
    nearestExpiryDate,
    nearestExpiryQty,
    daysToExpiry: nearestExpiryDate ? daysUntil(nearestExpiryDate) : null,
  };
};

// filter: all | soon (<=alert window 30d) | soon7 | soon30 | expired | none
export const matchesExpiryFilter = (days, filter) => {
  switch (filter) {
    case "none":
      return days === null;
    case "expired":
      return days !== null && days < 0;
    case "soon7":
      return days !== null && days >= 0 && days <= 7;
    case "soon30":
      return days !== null && days >= 0 && days <= 30;
    case "soon":
      return days !== null && days <= 60;
    default:
      return true;
  }
};

// Ascending nearest expiry first; items without expiry always last.
export const compareByNearestExpiry = (a, b) => {
  const ax = a.nearestExpiryDate ? new Date(a.nearestExpiryDate).getTime() : Infinity;
  const bx = b.nearestExpiryDate ? new Date(b.nearestExpiryDate).getTime() : Infinity;
  return ax - bx;
};
