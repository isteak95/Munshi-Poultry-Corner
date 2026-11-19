// How returns show up in lists, views and exports (one rule for Sale / Purchase and their returns):
//  - a memo settled (fully) by return credit shows "Adjusted by return" instead of plain "Paid"
//  - a return shows its CASH refund separately from the CREDIT it gave the party's account
// Cash rows always carry a cashbox (accountId); credit / ADJ rows never do (backend utils/returnRules.js).

const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

export const ADJUSTED_BY_RETURN = "Adjusted by return";

/** Cash actually refunded on a return (Sales Return: paid out, Purchase Return: received). */
export const returnCashRefund = (ret) =>
  r2((ret?.payments || []).filter((p) => p && p.accountId && Number(p.amount) > 0).reduce((s, p) => s + Number(p.amount), 0));

/** Return value that went to the party's account as credit / due reduction instead of cash. */
export const returnCredit = (ret) => Math.max(0, r2((Number(ret?.grandTotal) || 0) - returnCashRefund(ret)));

/** Part of a sale settled by sales-return credit. */
export const saleReturnAdjusted = (sale) =>
  r2(
    (sale?.payments || [])
      .filter((p) => (p?.paymentTypeName || p?.paymentType) === "Sales Return Adjustment")
      .reduce((s, p) => s + (Number(p.amount) || 0), 0)
  );

/** Sale status label: "Adjusted by return" when a return's credit (not cash) settled it. */
export const saleStatusLabel = (sale) =>
  sale?.paymentStatus === "Paid" && saleReturnAdjusted(sale) > 0 ? ADJUSTED_BY_RETURN : sale?.paymentStatus || "";

/** Purchase status label from its live amounts ("Paid" | "Partial Paid" | "Unpaid" | "Adjusted by return"). */
export const purchaseStatusLabel = (p) => {
  const due = Number(p?.dueAmount) || 0;
  const paid = Number(p?.paidAmount) || 0;
  const total = Number(p?.grandTotal) || 0;
  if (due <= 0.005 && total > 0) {
    const cash = (p?.payments || []).reduce((s, x) => s + Math.max(0, Number(x?.amount) || 0), 0);
    return (Number(p?.returnCount) || 0) > 0 && cash < total - 0.005 ? ADJUSTED_BY_RETURN : "Paid";
  }
  return paid > 0 ? "Partial Paid" : "Unpaid";
};

/** "Cash ৳x · Credit ৳y" */
export const returnSplitText = (ret) =>
  `Cash ৳${returnCashRefund(ret).toLocaleString(undefined, { minimumFractionDigits: 2 })} · Credit ৳${returnCredit(ret).toLocaleString(undefined, { minimumFractionDigits: 2 })}`;
