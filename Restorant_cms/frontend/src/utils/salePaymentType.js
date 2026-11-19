/**
 * Sale memo "Payment Type" (KEEP IN SYNC with backend/src/utils/salePaymentType.js).
 *
 *   No instant payment on the memo (Payment / Adjustment OFF) -> "From Balance"
 *   Instant payment(s) recorded on the memo (Adjustment ON)    -> "<Method> / From Balance"
 *
 * The API already sends it as `sale.paymentType`; this mirror only fills in for memo objects that
 * do not carry it (e.g. older cached data).
 */
export const FROM_BALANCE = "From Balance";

const ADJUSTMENT_PAYMENT_TYPES = [
  "Advance Adjustment",
  "Auto Payment Adjustment",
  "Sales Return Adjustment",
  "Big Chick Adjustment",
];

export const isAdjustmentPayment = (p) =>
  Boolean(p?.adjustAdvance) || ADJUSTMENT_PAYMENT_TYPES.includes(p?.paymentTypeName || p?.paymentType);

export const salePaymentType = (sale) => {
  if (!sale) return FROM_BALANCE;
  if (typeof sale.paymentType === "string" && sale.paymentType.trim()) return sale.paymentType;
  const methods = [];
  for (const p of Array.isArray(sale.payments) ? sale.payments : []) {
    if (!p || isAdjustmentPayment(p) || !((Number(p.amount) || 0) > 0)) continue;
    const name = String(p.paymentTypeName || p.paymentType || "Cash").trim() || "Cash";
    if (!methods.some((m) => m.toLowerCase() === name.toLowerCase())) methods.push(name);
  }
  return methods.length ? `${methods.join(" + ")} / ${FROM_BALANCE}` : FROM_BALANCE;
};
