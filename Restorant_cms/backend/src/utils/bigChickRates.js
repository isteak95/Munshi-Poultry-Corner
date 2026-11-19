/**
 * Big Chick "আলাদা রেট" (separate rate) — ONE place for the per-row customer / buyer amounts.
 *
 *  separateRate OFF (default, every old entry): one rate. Customer credit = buyer debit = row.total.
 *  separateRate ON : row.rate      = customer rate -> row.total      (credited to the customer)
 *                    row.buyerRate = buyer rate    -> row.buyerTotal (charged to the buyer)
 *  The Charge / Deduct stays where it always was: it is taken off the row amount on BOTH sides.
 *  Rate-difference profit = (buyerRate − rate) × quantity (KG, or pieces when KG is empty); may be < 0.
 */
const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

export const rowQty = (r) => ((Number(r?.weightKg) || 0) > 0 ? Number(r.weightKg) || 0 : Number(r?.pieces) || 0);

export const hasSeparateRate = (r) => Boolean(r?.separateRate) && (Number(r?.buyerRate) || 0) > 0;

/** Rate the buyer is charged (the customer rate when there is no separate rate). */
export const rowBuyerRate = (r) => (hasSeparateRate(r) ? Number(r.buyerRate) || 0 : Number(r?.rate) || 0);

/** Amount charged to the buyer for this row (row.total when there is no separate rate). */
export const rowBuyerTotal = (r) => (hasSeparateRate(r) ? r2(r.buyerTotal) : r2(r?.total));

/** Rate-difference profit of one row (0 without a separate rate). */
export const rowRateProfit = (r) => (hasSeparateRate(r) ? r2(rowQty(r) * ((Number(r.buyerRate) || 0) - (Number(r.rate) || 0))) : 0);

/** Rate-difference profit of a whole voucher. */
export const voucherRateProfit = (doc) => r2((doc?.rows || []).reduce((s, r) => s + rowRateProfit(r), 0));
