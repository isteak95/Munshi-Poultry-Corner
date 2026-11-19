import mongoose from "mongoose";
import { Customer } from "../models/customer.model.js";
import { Supplier } from "../models/supplier.model.js";
import { Purchase } from "../models/purchase.model.js";
import { rebuildCustomerBalance, BIG_CHICK_ADJ } from "./customerLedger.js";

/**
 * Universal Auto-Reconciliation of Dues vs. Advances
 * Enforces the core accounting law:
 * A contact MUST NEVER simultaneously show an unpaid Due (totalDue > 0)
 * AND an unapplied Advance (advanceBalance > 0) as conflicting numbers.
 */
export const reconcileContactBalances = (contact, type = "customer") => {
  if (!contact) return contact;

  // 1. Sanitize any legacy negative numbers into advance balance
  if (contact.openingBalance && contact.openingBalance < 0) {
    contact.advanceBalance = (contact.advanceBalance || 0) + Math.abs(contact.openingBalance);
    contact.openingBalance = 0;
  }

  if (type === "customer") {
    if (contact.salesDue && contact.salesDue < 0) {
      contact.advanceBalance = (contact.advanceBalance || 0) + Math.abs(contact.salesDue);
      contact.salesDue = 0;
    }
  } else {
    if (contact.purchaseDue && contact.purchaseDue < 0) {
      contact.advanceBalance = (contact.advanceBalance || 0) + Math.abs(contact.purchaseDue);
      contact.purchaseDue = 0;
    }
  }

  const opening = Number(contact.openingBalance) || 0;
  const currentDue = type === "customer" ? (Number(contact.salesDue) || 0) : (Number(contact.purchaseDue) || 0);
  const currentAdvance = Number(contact.advanceBalance) || 0;
  const rawTotalDue = opening + currentDue;

  // 2. Auto-Offset Due vs Advance
  if (rawTotalDue > 0 && currentAdvance > 0) {
    const offset = Math.min(rawTotalDue, currentAdvance);

    // Apply offset against openingBalance first
    const openingOffset = Math.min(opening, offset);
    contact.openingBalance = Math.round((opening - openingOffset) * 100) / 100;
    const remainingOffset = offset - openingOffset;

    // Apply remainder against salesDue or purchaseDue
    if (type === "customer") {
      contact.salesDue = Math.round(Math.max(0, currentDue - remainingOffset) * 100) / 100;
    } else {
      contact.purchaseDue = Math.round(Math.max(0, currentDue - remainingOffset) * 100) / 100;
    }

    // Deduct offset from advanceBalance
    contact.advanceBalance = Math.round(Math.max(0, currentAdvance - offset) * 100) / 100;
  }

  return contact;
};

const r2 = (n) => Math.round(n * 100) / 100;

/**
 * Entries inside `sale.payments` that are NOT cash received - they only re-allocate money that was
 * already counted at its real source (advance deposit, sales return, big chick voucher, due receipt).
 * They must never be shown as ledger rows and never touch a cashbox.
 */
// Single source of truth lives in salePaymentType.js (also drives the memo "Payment Type")
export { isAdjustmentPayment } from "./salePaymentType.js";

/** Legacy fake rows that older versions wrote into sale.payments for advance / auto allocation. */
export const isLegacyAllocationPayment = (p) =>
  Boolean(p?.adjustAdvance) ||
  ["Advance Adjustment", "Auto Payment Adjustment"].includes(p?.paymentTypeName || p?.paymentType);

/**
 * Credit a supplier (reduces what we owe): opening balance first, then purchaseDue,
 * and any surplus becomes advanceBalance. Caller must save().
 */
export const applySupplierCredit = (supplier, amount) => {
  let remaining = Number(amount) || 0;
  if (remaining <= 0) return supplier;
  const op = Math.min(Number(supplier.openingBalance) || 0, remaining);
  supplier.openingBalance = r2((Number(supplier.openingBalance) || 0) - op);
  remaining = r2(remaining - op);
  const pd = Math.min(Number(supplier.purchaseDue) || 0, remaining);
  supplier.purchaseDue = r2((Number(supplier.purchaseDue) || 0) - pd);
  remaining = r2(remaining - pd);
  if (remaining > 0) supplier.advanceBalance = r2((Number(supplier.advanceBalance) || 0) + remaining);
  return supplier;
};

/**
 * Debit a supplier (increases what we owe): consumes advanceBalance first,
 * remainder is added to purchaseDue. Caller must save().
 */
export const applySupplierDebit = (supplier, amount) => {
  let remaining = Number(amount) || 0;
  if (remaining <= 0) return supplier;
  const adv = Math.min(Number(supplier.advanceBalance) || 0, remaining);
  supplier.advanceBalance = r2((Number(supplier.advanceBalance) || 0) - adv);
  remaining = r2(remaining - adv);
  if (remaining > 0) supplier.purchaseDue = r2((Number(supplier.purchaseDue) || 0) + remaining);
  return supplier;
};

/**
 * Undo the due of a purchase memo on the supplier (memo deleted / edited): purchaseDue first, and
 * anything beyond it becomes advance (the pre-save hook then offsets advance against opening).
 * The opening balance itself is never touched directly. Caller must save().
 */
export const releaseSupplierPurchaseDue = (supplier, amount) => {
  let remaining = r2(Number(amount) || 0);
  if (remaining <= 0) return supplier;
  const pd = Math.min(Number(supplier.purchaseDue) || 0, remaining);
  supplier.purchaseDue = r2((Number(supplier.purchaseDue) || 0) - pd);
  remaining = r2(remaining - pd);
  if (remaining > 0) supplier.advanceBalance = r2((Number(supplier.advanceBalance) || 0) + remaining);
  return supplier;
};

const purchasePaymentStatus = (p) =>
  (Number(p.dueAmount) || 0) <= 0.005 && (Number(p.grandTotal) || 0) > 0
    ? "Paid"
    : (Number(p.paidAmount) || 0) > 0
      ? "Partial"
      : "Unpaid";

/**
 * Keeps purchase memos in step with the supplier's balance (single source of truth =
 * supplier.purchaseDue). Supplier-level money (Pay Due, advance / balance add, purchase-return
 * credit) lowers supplier.purchaseDue without touching any memo, so:
 *
 *   memo dues  > supplier.purchaseDue -> the difference is allocated to the OLDEST open memos
 *                                        (paid up, dueAmount down, status Partial / Paid)
 *   memo dues  < supplier.purchaseDue -> earlier allocations are released again, newest first
 *                                        (e.g. a supplier payment or a return was deleted)
 *
 * Only `balanceAdjusted` allocations are moved - real payment rows on a memo are never changed,
 * the supplier balance is never changed and no cash is touched.
 */
export const reconcileSupplierWithPurchases = async (supplierId) => {
  if (!supplierId || !mongoose.Types.ObjectId.isValid(String(supplierId))) return null;
  const supplier = await Supplier.findById(supplierId);
  if (!supplier) return null;

  // Normalise due vs advance first (same rule as the model pre-save hook)
  const before = `${supplier.openingBalance}|${supplier.purchaseDue}|${supplier.advanceBalance}`;
  reconcileContactBalances(supplier, "supplier");
  if (before !== `${supplier.openingBalance}|${supplier.purchaseDue}|${supplier.advanceBalance}`) {
    await supplier.save();
  }

  const target = r2(Number(supplier.purchaseDue) || 0);
  const purchases = await Purchase.find({ supplierId: supplier._id }).sort({ purchaseDate: 1, createdAt: 1 });
  const docDue = r2(purchases.reduce((s, p) => s + (Number(p.dueAmount) || 0), 0));

  if (docDue > target + 0.005) {
    let diff = r2(docDue - target);
    for (const p of purchases) {
      if (diff <= 0) break;
      const due = Number(p.dueAmount) || 0;
      if (due <= 0) continue;
      const apply = Math.min(due, diff);
      p.balanceAdjusted = r2((Number(p.balanceAdjusted) || 0) + apply);
      p.paidAmount = r2((Number(p.paidAmount) || 0) + apply);
      p.dueAmount = r2(Math.max(0, due - apply));
      p.paymentStatus = purchasePaymentStatus(p);
      await p.save();
      diff = r2(diff - apply);
    }
  } else if (docDue < target - 0.005) {
    let diff = r2(target - docDue);
    for (const p of [...purchases].reverse()) {
      if (diff <= 0) break;
      const adj = Number(p.balanceAdjusted) || 0;
      if (adj <= 0) continue;
      const undo = Math.min(adj, diff);
      p.balanceAdjusted = r2(adj - undo);
      p.paidAmount = r2(Math.max(0, (Number(p.paidAmount) || 0) - undo));
      p.dueAmount = r2((Number(p.dueAmount) || 0) + undo);
      p.paymentStatus = purchasePaymentStatus(p);
      await p.save();
      diff = r2(diff - undo);
    }
  }

  return supplier;
};

/**
 * Customer balances are a CACHE of the customer ledger: rebuilt deterministically from the real
 * documents (memos, payments, returns, advances, big chick, transfers, discounts) by
 * utils/customerLedger.js. Kept under its old name so every existing call site gets the rebuild.
 */
export const reconcileCustomerWithInvoices = (customerId) => rebuildCustomerBalance(customerId);

export { BIG_CHICK_ADJ };

/**
 * Universal startup reconciliation routine.
 * Scans all Customers and Suppliers in MongoDB on server boot.
 */
export const runStartupReconciliation = async () => {
  try {
    const customers = await Customer.find({});
    for (const c of customers) {
      await reconcileCustomerWithInvoices(c._id);
    }

    const suppliers = await Supplier.find({});
    for (const s of suppliers) {
      const rawTotal = (s.openingBalance || 0) + (s.purchaseDue || 0);
      const rawAdv = s.advanceBalance || 0;
      if (
        (rawTotal > 0 && rawAdv > 0) ||
        (s.openingBalance && s.openingBalance < 0) ||
        (s.purchaseDue && s.purchaseDue < 0)
      ) {
        reconcileContactBalances(s, "supplier");
        await s.save();
      }
      // Purchase memos follow the supplier balance (Paid / Partial / Unpaid stay correct)
      await reconcileSupplierWithPurchases(s._id);
    }

    console.log("Universal Due vs. Advance Auto-Reconciliation successfully verified.");
  } catch (err) {
    console.error("Error during startup reconciliation:", err);
  }
};

