import mongoose from "mongoose";
import { apiError } from "./apiError.js";
import { Sale } from "../models/sale.model.js";
import { SalesReturn } from "../models/salesReturn.model.js";
import { Quotation } from "../models/quotation.model.js";
import { BigChick } from "../models/bigChick.model.js";
import { CustomerAdvance } from "../models/customerAdvance.model.js";
import { PartyPayment } from "../models/partyPayment.model.js";
import { Purchase } from "../models/purchase.model.js";
import { PurchaseReturn } from "../models/purchaseReturn.model.js";

/**
 * Every document that belongs to a party (Customer / Supplier / Big Chick Buyer):
 * memos, vouchers, advances and money rows. Used to
 *  - block deleting a party that still has any document (its ledger would be orphaned)
 *  - allow changing a party's warehouse only when ALL its documents are already in that warehouse
 *    (rule D3: a party's documents always live in the party's own warehouse)
 */
const sources = (kind, id) => {
  const pid = new mongoose.Types.ObjectId(String(id));
  if (kind === "Customer") {
    return [
      ["Sale", Sale, { customerId: pid }],
      ["Sales Return", SalesReturn, { customerId: pid }],
      ["Quotation", Quotation, { customerId: pid }],
      ["Big Chick", BigChick, { customerId: pid }],
      ["Advance", CustomerAdvance, { customerId: pid }],
      ["Payment", PartyPayment, { partyType: "Customer", partyId: pid }],
    ];
  }
  return [
    ["Purchase", Purchase, { supplierId: pid }],
    ["Purchase Return", PurchaseReturn, { supplierId: pid }],
    ["Big Chick", BigChick, { "rows.supplierId": pid }],
    ["Payment", PartyPayment, { partyType: "Supplier", partyId: pid }],
  ];
};

/** { total, byType: { Sale: 3, Payment: 2 ... } } */
export const countPartyDocuments = async (kind, id) => {
  const byType = {};
  let total = 0;
  for (const [label, Model, cond] of sources(kind, id)) {
    const n = await Model.countDocuments(cond);
    if (n) byType[label] = n;
    total += n;
  }
  return { total, byType };
};

/** Delete guard: a party with any memo / voucher / payment can never be deleted. */
export const assertPartyDeletable = async (kind, party) => {
  const { total, byType } = await countPartyDocuments(kind, party._id);
  if (!total) return;
  const list = Object.entries(byType)
    .map(([k, n]) => `${k}: ${n}`)
    .join(", ");
  throw new apiError(
    400,
    `এই ${kind === "Customer" ? "গ্রাহকের" : "সাপ্লায়ারের"} মেমো / লেনদেন আছে (${list}), তাই ডিলিট করা যাবে না। প্রয়োজনে Inactive করুন। (This ${kind.toLowerCase()} has documents (${list}) and cannot be deleted - set it Inactive instead.)`
  );
};

/**
 * Warehouse change guard: allowed only when every document of the party is already in `warehouseId`.
 * Money rows saved before warehouses existed (no warehouseId) do not block; they are left untouched
 * (only the data-fix script ever changes old rows).
 */
export const assertPartyDocsInWarehouse = async (kind, partyId, warehouseId) => {
  const target = new mongoose.Types.ObjectId(String(warehouseId));
  const outside = {};
  let total = 0;
  for (const [label, Model, cond] of sources(kind, partyId)) {
    const n = await Model.countDocuments({ ...cond, warehouseId: { $nin: [target, null] } });
    if (n) outside[label] = n;
    total += n;
  }
  if (!total) return;
  const list = Object.entries(outside)
    .map(([k, n]) => `${k}: ${n}`)
    .join(", ");
  throw new apiError(
    400,
    `গুদাম পরিবর্তন করা যাবে না: অন্য গুদামে এর মেমো / লেনদেন আছে (${list})। (The warehouse cannot be changed: this party has documents in another warehouse (${list}).)`
  );
};


/**
 * PartyPayment rows that belong to ONE memo: the rows its own payments point to (partyPaymentId) or
 * carry its payment codes - always restricted to the memo's own party. Rows that only quote the memo
 * number as reference (a separate Pay Due / receipt) are NOT included.
 */
export const memoOwnPaymentFilter = (partyType, partyId, payments = []) => {
  const ids = (payments || []).map((p) => p?.partyPaymentId).filter((v) => v && mongoose.Types.ObjectId.isValid(String(v)));
  const codes = (payments || []).map((p) => p?.paymentCode).filter(Boolean);
  const or = [];
  if (ids.length) or.push({ _id: { $in: ids } });
  if (codes.length) or.push({ paymentCode: { $in: codes } });
  if (!or.length) return { _id: null }; // nothing of its own -> delete nothing
  return { partyType, partyId, $or: or };
};
