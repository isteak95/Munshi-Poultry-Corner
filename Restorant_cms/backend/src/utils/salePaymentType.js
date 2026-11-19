/**
 * Sale memo "Payment Type" - one rule used everywhere (Sale Memo List + exports, memo payments
 * modal, Customer Account Ledger + exports, All Customer History).
 *
 *   No instant payment on the memo (Payment / Adjustment OFF) -> "From Balance"
 *   Instant payment(s) recorded on the memo (Adjustment ON)    -> "<Method> / From Balance"
 *                                                                 e.g. "Cash / From Balance"
 *
 * "Instant payment" = a real money row in sale.payments. Bookkeeping rows that only re-allocate
 * money already counted elsewhere (advance / auto / sales return / big chick) do not count.
 * Computed from data every memo already has, so old and new memos follow the same rule.
 *
 * No model imports here (the Sale model uses this file). KEEP IN SYNC with
 * frontend/src/utils/salePaymentType.js.
 */

export const FROM_BALANCE = "From Balance";

/** sale.payments rows that are NOT cash received (allocation / bookkeeping only) */
export const ADJUSTMENT_PAYMENT_TYPES = [
  "Advance Adjustment",
  "Auto Payment Adjustment",
  "Sales Return Adjustment",
  "Big Chick Adjustment",
];

export const isAdjustmentPayment = (p) =>
  Boolean(p?.adjustAdvance) || ADJUSTMENT_PAYMENT_TYPES.includes(p?.paymentTypeName || p?.paymentType);

/** Real money rows of a memo (the Payment / Adjustment section) */
export const instantSalePayments = (sale) =>
  (Array.isArray(sale?.payments) ? sale.payments : []).filter(
    (p) => p && !isAdjustmentPayment(p) && (Number(p.amount) || 0) > 0
  );

/** "From Balance" | "Cash / From Balance" | "Cash + bKash / From Balance" */
export const salePaymentType = (sale) => {
  const methods = [];
  for (const p of instantSalePayments(sale)) {
    const name = String(p.paymentTypeName || p.paymentType || "Cash").trim() || "Cash";
    if (!methods.some((m) => m.toLowerCase() === name.toLowerCase())) methods.push(name);
  }
  return methods.length ? `${methods.join(" + ")} / ${FROM_BALANCE}` : FROM_BALANCE;
};
