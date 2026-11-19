import mongoose from "mongoose";
import { Customer } from "../models/customer.model.js";
import { Supplier } from "../models/supplier.model.js";
import { Sale } from "../models/sale.model.js";
import { Purchase } from "../models/purchase.model.js";
import { SalesReturn } from "../models/salesReturn.model.js";
import { PurchaseReturn } from "../models/purchaseReturn.model.js";
import { CustomerAdvance } from "../models/customerAdvance.model.js";
import { Account } from "../models/account.model.js";
import { apiError } from "./apiError.js";
import { recordAccountTransaction, reverseAccountTransaction } from "./accountBalanceHelper.js";
import {
  applySupplierCredit,
  applySupplierDebit,
  reconcileSupplierWithPurchases,
  reconcileContactBalances,
} from "./reconcileHelper.js";

/**
 * Party transaction engine: edits and deletes customer / supplier money entries (PartyPayment)
 * so that EVERYTHING stays in step - the cashbox, the party's stored balance (opening / due /
 * advance / return due) and the Paid / Partial / Unpaid status of its memos.
 *
 * Every entry type has ONE fixed effect on the party; an edit applies only the difference
 * (new - old) through that effect, a delete applies the full reversal:
 *
 *   effect "credit"  party owes less / we owe the supplier less  (receipt, balance add, discount, transfer in)
 *   effect "debit"   party owes more / we owe the supplier more  (withdraw, transfer out)
 *   effect "return"  return-refund bookkeeping on salesReturnDue / purchaseReturnDue
 *
 * The ledger itself never needs fixing: it is rebuilt from the documents on every read.
 */

const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

const CUSTOMER_EFFECT = {
  DuePayment: "credit",
  BalanceAdd: "credit",
  Discount: "credit",
  CustomerTransferIn: "credit",
  BalanceWithdraw: "debit",
  CustomerTransferOut: "debit",
  ReturnDuePayment: "return",
};

const SUPPLIER_EFFECT = {
  DuePayment: "credit",
  BalanceAdd: "credit",
  SupplierTransferIn: "credit",
  BalanceWithdraw: "debit",
  SupplierTransferOut: "debit",
  ReturnDuePayment: "return",
};

const TRANSFER_CATEGORIES = ["CustomerTransferIn", "CustomerTransferOut", "SupplierTransferIn", "SupplierTransferOut"];
// Entries with no cash movement (no cashbox involved)
const NON_CASH_CATEGORIES = ["Discount", ...TRANSFER_CATEGORIES];

export const effectOf = (payment) =>
  (payment?.partyType === "Supplier" ? SUPPLIER_EFFECT : CUSTOMER_EFFECT)[payment?.paymentCategory] || null;
export const isTransferPayment = (p) => TRANSFER_CATEGORIES.includes(p?.paymentCategory);
export const isCashPayment = (p) => !NON_CASH_CATEGORIES.includes(p?.paymentCategory);

// ─────────────────────────────── memo / advance links ───────────────────────────────

const BUYBACK_RX = /Murgi Bikroy|মুরগী বিক্রয়/i;

/**
 * Which entries belong to a memo or to the Advance module (and therefore are edited there).
 * Returns Map(paymentId -> { kind: "Sale"|"Purchase"|"SalesReturn"|"PurchaseReturn"|"Advance", id, code })
 */
export const findPaymentLinks = async (payments) => {
  const list = (payments || []).filter((p) => p && p._id);
  const links = new Map();
  if (!list.length) return links;
  const ids = list.map((p) => new mongoose.Types.ObjectId(String(p._id)));
  const byLink = { "payments.partyPaymentId": { $in: ids } };

  const [sales, purchases, sReturns, pReturns, advances] = await Promise.all([
    Sale.find(byLink).select("salesCode payments.partyPaymentId").lean(),
    Purchase.find(byLink).select("purchaseCode payments.partyPaymentId").lean(),
    SalesReturn.find(byLink).select("returnCode payments.partyPaymentId").lean(),
    PurchaseReturn.find(byLink).select("returnCode payments.partyPaymentId").lean(),
    CustomerAdvance.find({ partyPaymentId: { $in: ids } }).select("advanceCode partyPaymentId").lean(),
  ]);
  const mark = (docs, kind, codeField) => {
    for (const d of docs) {
      for (const p of d.payments || []) {
        if (p.partyPaymentId) links.set(String(p.partyPaymentId), { kind, id: String(d._id), code: d[codeField] || "" });
      }
    }
  };
  mark(sales, "Sale", "salesCode");
  mark(purchases, "Purchase", "purchaseCode");
  mark(sReturns, "SalesReturn", "returnCode");
  mark(pReturns, "PurchaseReturn", "returnCode");
  for (const a of advances) links.set(String(a.partyPaymentId), { kind: "Advance", id: String(a._id), code: a.advanceCode || "" });

  // Bird-buyback helper rows written by a sale memo (credit belongs to the memo itself), and legacy
  // memo payments whose PartyPayment twin is only recognisable by invoice + payment code.
  const pending = list.filter((p) => !links.has(String(p._id)) && p.referenceInvoiceNo);
  if (pending.length) {
    const codes = [...new Set(pending.map((p) => String(p.referenceInvoiceNo).trim()))];
    const [s2, p2] = await Promise.all([
      Sale.find({ salesCode: { $in: codes } }).select("salesCode payments.paymentCode").lean(),
      Purchase.find({ purchaseCode: { $in: codes } }).select("purchaseCode payments.paymentCode").lean(),
    ]);
    const saleBy = new Map(s2.map((s) => [s.salesCode, s]));
    const purBy = new Map(p2.map((p) => [p.purchaseCode, p]));
    for (const p of pending) {
      const ref = String(p.referenceInvoiceNo).trim();
      const sale = saleBy.get(ref);
      const pur = purBy.get(ref);
      if (sale && (BUYBACK_RX.test(p.paymentTypeName || "") || (sale.payments || []).some((x) => x.paymentCode && x.paymentCode === p.paymentCode))) {
        links.set(String(p._id), { kind: "Sale", id: String(sale._id), code: sale.salesCode });
      } else if (pur && (pur.payments || []).some((x) => x.paymentCode && x.paymentCode === p.paymentCode)) {
        links.set(String(p._id), { kind: "Purchase", id: String(pur._id), code: pur.purchaseCode });
      }
    }
  }
  return links;
};

/** Flags for the UI: editable here, or handled by its memo / the Advance module. */
export const describePayment = (p, links) => {
  const link = links.get(String(p._id)) || null;
  const effect = effectOf(p);
  return {
    link,
    editable: !link && Boolean(effect),
    cash: isCashPayment(p),
    transfer: isTransferPayment(p),
  };
};

// ─────────────────────────────── party balance effects ───────────────────────────────

export const creditSupplier = async (supplierId, amount) => {
  if (r2(amount) <= 0) return null;
  const supplier = await Supplier.findById(supplierId);
  if (!supplier) return null;
  applySupplierCredit(supplier, r2(amount));
  reconcileContactBalances(supplier, "supplier");
  await supplier.save();
  return (await reconcileSupplierWithPurchases(supplier._id)) || supplier;
};

export const debitSupplier = async (supplierId, amount) => {
  if (r2(amount) <= 0) return null;
  const supplier = await Supplier.findById(supplierId);
  if (!supplier) return null;
  applySupplierDebit(supplier, r2(amount));
  reconcileContactBalances(supplier, "supplier");
  await supplier.save();
  return (await reconcileSupplierWithPurchases(supplier._id)) || supplier;
};

/**
 * Applies `delta` of an entry's effect to its party (delta > 0 = more of the effect,
 * delta < 0 = less of it; a delete is delta = -amount).
 *
 * Customers: balances are NOT patched here - the caller saves / deletes the entry and then runs
 * rebuildCustomerBalance() (the ledger is the only source); only the received-money total moves.
 */
export const applyPartyDelta = async (payment, delta) => {
  const d = r2(delta);
  if (d === 0) return;
  const effect = effectOf(payment);
  const isSupplier = payment.partyType === "Supplier";
  const partyId = payment.partyId;

  if (!isSupplier) {
    if (payment.paymentCategory === "DuePayment") {
      await Customer.updateOne(
        { _id: partyId },
        [{ $set: { totalReceived: { $max: [0, { $add: [{ $ifNull: ["$totalReceived", 0] }, d] }] } } }],
        { updatePipeline: true }
      );
    }
    return;
  }

  if (effect === "return") {
    const Model = isSupplier ? Supplier : Customer;
    const field = isSupplier ? "purchaseReturnDue" : "salesReturnDue";
    const party = await Model.findById(partyId);
    if (!party) return;
    party[field] = r2(Math.max(0, (Number(party[field]) || 0) - d));
    await party.save();
    return;
  }

  const more = (effect === "credit") === d > 0; // true -> party ends up credited
  const amt = Math.abs(d);
  if (more) await creditSupplier(partyId, amt);
  else await debitSupplier(partyId, amt);

  // Running totals kept by the receipt / payment flows
  if (payment.paymentCategory === "DuePayment") {
    await Supplier.updateOne(
      { _id: partyId },
      [{ $set: { totalPaid: { $max: [0, { $add: [{ $ifNull: ["$totalPaid", 0] }, d] }] } } }],
      { updatePipeline: true } // Mongoose 9: pipeline updates must be enabled explicitly
    );
  }
};

// ─────────────────────────────── cashbox ───────────────────────────────

/**
 * Moves the cashbox side of an edit: the old amount is taken back from the old account and the
 * new amount is posted to the new one (same rules as a new entry: tenant / warehouse access and,
 * for money going out, enough balance). If posting fails, the reversal is undone - nothing changes.
 */
export const moveEntryCash = async (req, payment, { newAccountId, newAmount }) => {
  const direction = payment.direction;
  const oldAccountId = payment.accountId && mongoose.Types.ObjectId.isValid(String(payment.accountId)) ? payment.accountId : null;
  const oldAmount = r2(payment.amount);
  const targetId = newAccountId || oldAccountId;
  if (!targetId) {
    // Legacy entry recorded without a cashbox: nothing to move
    return { accountId: null, accountName: payment.accountName || "" };
  }
  if (String(targetId) === String(oldAccountId || "") && r2(newAmount) === oldAmount) {
    return { accountId: payment.accountId, accountName: payment.accountName };
  }

  if (oldAccountId) {
    await reverseAccountTransaction({ req, accountId: oldAccountId, amount: oldAmount, direction });
  }
  try {
    return await recordAccountTransaction({
      req,
      accountId: targetId,
      amount: r2(newAmount),
      direction,
      // The entry's own warehouse (= its party's warehouse): the new cashbox must belong to it
      warehouseId: payment.warehouseId || null,
    });
  } catch (err) {
    if (oldAccountId) {
      // undo the reversal so the cashbox is exactly as before
      await Account.findByIdAndUpdate(oldAccountId, {
        $inc: { currentBalance: direction === "In" ? oldAmount : -oldAmount },
      });
    }
    throw err;
  }
};

/** Takes an entry's money back out of its cashbox (delete). */
export const reverseEntryCash = async (req, payment) => {
  if (!isCashPayment(payment)) return;
  if (!payment.accountId || !mongoose.Types.ObjectId.isValid(String(payment.accountId))) return;
  await reverseAccountTransaction({ req, accountId: payment.accountId, amount: payment.amount, direction: payment.direction });
};

// ─────────────────────────────── transfer guard ───────────────────────────────

/** A transfer can only move balance the sender still holds as advance. */
export const assertSenderCanSend = async (senderPayment, extra) => {
  const more = r2(extra);
  if (more <= 0) return;
  const Model = senderPayment.partyType === "Supplier" ? Supplier : Customer;
  const sender = await Model.findById(senderPayment.partyId).select("advanceBalance name customerName supplierName");
  const adv = Number(sender?.advanceBalance) || 0;
  if (adv + 0.005 < more) {
    throw new apiError(
      400,
      `প্রেরকের জমার ব্যালেন্স (৳${adv}) যথেষ্ট নয় - সর্বোচ্চ আরও ৳${adv} ট্রান্সফার করা যাবে। (The sender only holds ৳${adv} more advance balance.)`
    );
  }
};
