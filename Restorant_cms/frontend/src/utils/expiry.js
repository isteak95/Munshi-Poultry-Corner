import { bdDate } from "./bdTime.js";

const DAY_MS = 24 * 60 * 60 * 1000;

// Days from today (Bangladesh calendar) to the expiry day. Negative = expired.
export const daysToExpiry = (expiry) => {
  if (!expiry) return null;
  return Math.round(
    (new Date(`${bdDate(expiry)}T00:00:00Z`) - new Date(`${bdDate(new Date())}T00:00:00Z`)) / DAY_MS
  );
};

/**
 * In-stock batches of an item in one warehouse, earliest expiry first
 * (batches without expiry go last).
 */
export const stockBatches = (item, warehouseId) => {
  const wh = warehouseId ? String(warehouseId) : "";
  return (item.batches || [])
    .filter((b) => (Number(b.remainingQuantity) || 0) > 0)
    .filter((b) => !wh || String(b.warehouseId?._id || b.warehouseId) === wh)
    .slice()
    .sort((x, y) => {
      if (!x.expiryDate && !y.expiryDate) return 0;
      if (!x.expiryDate) return 1;
      if (!y.expiryDate) return -1;
      return new Date(x.expiryDate) - new Date(y.expiryDate);
    });
};

export const nearestBatch = (item, warehouseId) =>
  stockBatches(item, warehouseId).find((b) => b.expiryDate) || null;

// Comparator: nearest expiry first, products without expiry last
export const compareByExpiry = (warehouseId) => (a, b) => {
  const ax = nearestBatch(a, warehouseId)?.expiryDate || a.nearestExpiryDate;
  const bx = nearestBatch(b, warehouseId)?.expiryDate || b.nearestExpiryDate;
  const av = ax ? new Date(ax).getTime() : Infinity;
  const bv = bx ? new Date(bx).getTime() : Infinity;
  return av - bv;
};
