import mongoose from "mongoose";
import { apiError } from "./apiError.js";
import { scoped } from "./access.js";

/**
 * Rules shared by Sales Return and Purchase Return (approved in Phase 4 review):
 *  1. LINK     a return is linked to its memo by id; when only the memo number is given, the memo of
 *              the same party + warehouse is looked up and linked (unknown number -> rejected).
 *  2. QUANTITY per item: returned <= memo quantity - quantity already returned by OTHER returns of
 *              the same memo (status "Return" only; cancelled returns moved no stock).
 *  3. CASH     a cash refund can never exceed what was actually paid on the memo, net of the cash
 *              already refunded by other returns of that memo. Anything above that is NOT paid out:
 *              it only reduces the due / becomes account credit (the ledger rebuild handles that).
 */

const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const idStr = (v) => String(v?._id || v || "");
const isId = (v) => mongoose.Types.ObjectId.isValid(String(v || ""));

/**
 * Returns the linked memo document (or null for a manual return without memo number).
 * Throws 400 when a memo number is given but no such memo exists for this party + warehouse.
 */
export const resolveLinkedMemo = async (req, { Model, id, code, codeField, partyField, partyId, warehouseId, label }) => {
  if (id && isId(id)) {
    const doc = await Model.findOne(scoped(req, { _id: id }));
    if (!doc) throw new apiError(404, `Linked ${label} not found`);
    return doc;
  }
  const c = String(code || "").trim();
  if (!c) return null;
  const doc = await Model.findOne(scoped(req, { [codeField]: c, [partyField]: partyId, warehouseId }));
  if (!doc) {
    throw new apiError(
      400,
      `মূল মেমো ${c} এই পার্টি ও গুদামে পাওয়া যায়নি। (${label} ${c} was not found for this party in this warehouse.)`
    );
  }
  return doc;
};

const lineKey = (row) => (isId(row?.itemId) ? idStr(row.itemId) : `name:${String(row?.itemName || "").trim().toLowerCase()}`);

/** Throws 400 when any item exceeds (memo quantity - quantity returned by the other returns). */
export const assertReturnQuantities = ({ memo, memoCode, otherReturns = [], items = [] }) => {
  const sold = new Map();
  const names = new Map();
  for (const l of memo?.items || []) {
    const k = lineKey(l);
    sold.set(k, r2((sold.get(k) || 0) + (Number(l.quantity) || 0)));
    names.set(k, l.itemName || l.name || "Item");
  }
  const returned = new Map();
  for (const ret of otherReturns) {
    if (String(ret.returnStatus || "Return") !== "Return") continue;
    for (const l of ret.items || []) {
      const k = lineKey(l);
      returned.set(k, r2((returned.get(k) || 0) + (Number(l.quantity) || 0)));
    }
  }
  const wanted = new Map();
  for (const row of items) {
    const k = lineKey({ itemId: row.itemId || row._id, itemName: row.itemName || row.name });
    wanted.set(k, r2((wanted.get(k) || 0) + (Number(row.quantity) || 0)));
    if (!names.has(k)) names.set(k, row.itemName || row.name || "Item");
  }
  for (const [k, qty] of wanted) {
    if (!sold.has(k)) {
      throw new apiError(400, `"${names.get(k)}" মেমো ${memoCode}-এ নেই। (This item is not on ${memoCode}.)`);
    }
    const left = r2(sold.get(k) - (returned.get(k) || 0));
    if (qty > left + 1e-9) {
      throw new apiError(
        400,
        `"${names.get(k)}": সর্বোচ্চ ${left} ফেরত নেওয়া যাবে (মেমো ${memoCode}-এ ${sold.get(k)}, আগে ফেরত ${returned.get(k) || 0})। (Return quantity ${qty} exceeds ${left} left on ${memoCode}.)`
      );
    }
  }
};

/** Cash refund rows of a return: real money rows carry a cashbox (credit / ADJ rows never do). */
export const returnCashRefund = (ret) =>
  r2((ret?.payments || []).filter((p) => p && p.accountId && Number(p.amount) > 0).reduce((s, p) => s + Number(p.amount), 0));

/** Most cash that may still be refunded on a memo: paid on the memo - cash refunded by its other returns. */
export const cashRefundCap = (paidOnMemo, otherReturns = []) =>
  Math.max(0, r2(r2(paidOnMemo) - otherReturns.reduce((s, r) => s + returnCashRefund(r), 0)));

/** Money the customer actually paid on a sale: everything settled on it except sales-return credit. */
export const salePaidByCustomer = (sale) =>
  r2(
    (Number(sale?.paidAmount) || 0) -
      (sale?.payments || [])
        .filter((p) => (p?.paymentTypeName || p?.paymentType) === "Sales Return Adjustment")
        .reduce((s, p) => s + (Number(p.amount) || 0), 0)
  );

/** Money we actually paid the supplier on a purchase: its own cash / bank payment rows. */
export const purchasePaidToSupplier = (purchase) =>
  r2((purchase?.payments || []).reduce((s, p) => s + Math.max(0, Number(p?.amount) || 0), 0));

/** Friendly note added to the API message when a requested cash refund was capped. */
export const refundCapNote = (requested, allowed, memoCode) =>
  requested > allowed + 0.005
    ? ` নগদ ফেরত ৳${r2(allowed)} পর্যন্ত সীমিত (মেমো ${memoCode}-এ যা পরিশোধ হয়েছে); বাকি ৳${r2(requested - allowed)} বাকি/ক্রেডিটে সমন্বয় হয়েছে। (Cash refund limited to ৳${r2(allowed)}; ৳${r2(requested - allowed)} adjusted as due reduction / credit.)`
    : "";
