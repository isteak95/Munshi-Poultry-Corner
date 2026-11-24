
/**
 * Big Chick Separate Rate & Separate Deduction Helper
 *
 * Separate Rate OFF:
 * Customer and Buyer use the old charge.
 *
 * Separate Rate ON:
 * Customer uses customerDeduction.
 * Buyer uses buyerDeduction.
 */

const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

export const rowQty = (r) =>
  (Number(r?.weightKg) || 0) > 0
    ? Number(r.weightKg) || 0
    : Number(r?.pieces) || 0;

export const hasSeparateRate = (r) =>
  Boolean(r?.separateRate) && (Number(r?.buyerRate) || 0) > 0;

/** Customer deduction */
export const rowCustomerDeduction = (r) =>
  hasSeparateRate(r)
    ? Number(r?.customerDeduction ?? r?.charge) || 0
    : Number(r?.charge) || 0;

/** Buyer deduction */
export const rowBuyerDeduction = (r) =>
  hasSeparateRate(r)
    ? Number(r?.buyerDeduction ?? r?.charge) || 0
    : Number(r?.charge) || 0;

/** Customer total */
export const rowCustomerTotal = (r) =>
  r2(
    rowQty(r) * (Number(r?.rate) || 0) -
    rowCustomerDeduction(r)
  );

/** Buyer rate */
export const rowBuyerRate = (r) =>
  hasSeparateRate(r)
    ? Number(r?.buyerRate) || 0
    : Number(r?.rate) || 0;

/** Buyer total */
export const rowBuyerTotal = (r) =>
  hasSeparateRate(r)
    ? r2(
        rowQty(r) * rowBuyerRate(r) -
        rowBuyerDeduction(r)
      )
    : r2(r?.total);

/** Rate and deduction difference profit */
export const rowRateProfit = (r) =>
  hasSeparateRate(r)
    ? r2(rowBuyerTotal(r) - rowCustomerTotal(r))
    : 0;

/** Whole voucher profit */
export const voucherRateProfit = (doc) =>
  r2(
    (doc?.rows || []).reduce(
      (sum, r) => sum + rowRateProfit(r),
      0
    )
  );
