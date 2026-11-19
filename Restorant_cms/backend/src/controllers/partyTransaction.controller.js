import mongoose from "mongoose";
import { PartyPayment } from "../models/partyPayment.model.js";
import { Customer } from "../models/customer.model.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { apiError } from "../utils/apiError.js";
import { apiResponse } from "../utils/apiResponse.js";
import { scoped, assertOwned } from "../utils/access.js";
import { requestBusiness, andConditions, businessFieldCondition } from "../utils/businessFilterHelper.js";
import { escapeRegex } from "../utils/searchHelper.js";
import { toBDDateKeepTime, bdStartOfDay, bdEndOfDay } from "../utils/bdTime.js";
import { logDeletion } from "../utils/trashHelper.js";
import { logEdit, editSnapshot } from "../utils/editHelper.js";
import {
  effectOf,
  isTransferPayment,
  isCashPayment,
  findPaymentLinks,
  describePayment,
  applyPartyDelta,
  moveEntryCash,
  reverseEntryCash,
  assertSenderCanSend,
} from "../utils/partyTxnEngine.js";
import { rebuildCustomerBalances } from "../utils/customerLedger.js";

// Customer balances follow the ledger: rebuilt AFTER the entry is saved / deleted
const rebuildCustomers = (...payments) =>
  rebuildCustomerBalances(payments.filter((p) => p && p.partyType === "Customer").map((p) => p.partyId));

/**
 * Individual Edit / Delete of customer & supplier money entries (deposit / receipt, withdraw,
 * transfer, overall discount, return refund) - Step 3 of the client brief.
 * The balance / memo / cashbox work is done by utils/partyTxnEngine.js.
 * Routes: PUT / DELETE /customers/payments/:paymentId and /suppliers/payments/:paymentId
 */

const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

const moduleLabel = (p) => {
  const party = p.partyType === "Supplier" ? "Supplier" : "Customer";
  if (p.paymentCategory === "Discount") return "Customer Discount";
  if (isTransferPayment(p)) return `${party} Transfer`;
  return `${party} Payment`;
};

const LINK_HINT = {
  Sale: (c) => `এই পেমেন্টটি বিক্রয় মেমো ${c} এর অংশ — মেমো থেকে পরিবর্তন করুন। (This payment belongs to sale memo ${c}; change it from the memo.)`,
  Purchase: (c) => `এই পেমেন্টটি ক্রয় মেমো ${c} এর অংশ — মেমো থেকে পরিবর্তন করুন। (This payment belongs to purchase memo ${c}; change it from the memo.)`,
  SalesReturn: (c) => `এই পেমেন্টটি বিক্রয় ফেরত ${c} এর অংশ। (This payment belongs to sales return ${c}; change it there.)`,
  PurchaseReturn: (c) => `এই পেমেন্টটি ক্রয় ফেরত ${c} এর অংশ। (This payment belongs to purchase return ${c}; change it there.)`,
  Advance: (c) => `এটি অগ্রিম বুকিং ${c} — Advance মেনু থেকে এডিট / ডিলিট করুন। (This is advance booking ${c}; edit or delete it from Advance.)`,
};

const loadScopedPayment = async (req, paymentId, partyType) => {
  if (!mongoose.Types.ObjectId.isValid(paymentId)) throw new apiError(404, "Payment record not found");
  const payment = await PartyPayment.findOne(scoped(req, { _id: paymentId, partyType }));
  if (!payment) throw new apiError(404, "Payment record not found");
  assertOwned(payment, "Payment");
  return payment;
};

const assertManagedHere = async (payment) => {
  const links = await findPaymentLinks([payment]);
  const link = links.get(String(payment._id));
  if (link) throw new apiError(400, (LINK_HINT[link.kind] || (() => "This entry is managed elsewhere."))(link.code));
  if (!effectOf(payment)) throw new apiError(400, "এই ধরনের এন্ট্রি এখান থেকে পরিবর্তন করা যাবে না। (This entry type cannot be changed here.)");
};

// Both legs of a transfer (sender = *TransferOut, receiver = *TransferIn)
const transferLegs = async (payment) => {
  if (!payment.transferCode) throw new apiError(400, "Transfer code missing on this entry");
  const legs = await PartyPayment.find({ transferCode: payment.transferCode, partyType: payment.partyType });
  const out = legs.find((l) => /TransferOut$/.test(l.paymentCategory));
  const inn = legs.find((l) => /TransferIn$/.test(l.paymentCategory));
  if (!out || !inn) throw new apiError(400, "এই ট্রান্সফারের দুই অংশ পাওয়া যায়নি। (Both sides of this transfer were not found.)");
  return { out, inn };
};

const transferNote = (leg, note) => {
  const other = leg.relatedPartyName || "";
  const suffix = /TransferOut$/.test(leg.paymentCategory) ? `Transferred to ${other}` : `Transferred from ${other}`;
  const text = String(note || "").trim();
  return text ? `${text} (${suffix})` : suffix;
};

// PUT /customers/payments/:paymentId  |  PUT /suppliers/payments/:paymentId
const updatePartyPayment = (partyType) =>
  asyncHandler(async (req, res) => {
    const { amount, paymentDate, paymentTypeId, paymentTypeName, accountId, note, referenceInvoiceNo } = req.body;
    const payment = await loadScopedPayment(req, req.params.paymentId, partyType);
    await assertManagedHere(payment);

    const newAmount = amount !== undefined && amount !== "" ? r2(amount) : r2(payment.amount);
    if (!(newAmount > 0)) throw new apiError(400, "পরিমাণ ০ এর বেশি হতে হবে (Amount must be greater than zero)");
    const delta = r2(newAmount - payment.amount);

    if (isTransferPayment(payment)) {
      // Amount / date / note only - both sender and receiver are reconciled
      const { out, inn } = await transferLegs(payment);
      const before = { out: editSnapshot(out), inn: editSnapshot(inn) };
      if (delta > 0) await assertSenderCanSend(out, delta);
      if (delta !== 0) {
        await applyPartyDelta(out, delta); // sender gives more / less
        await applyPartyDelta(inn, delta); // receiver gets more / less
      }
      for (const leg of [out, inn]) {
        leg.amount = newAmount;
        if (paymentDate) leg.paymentDate = toBDDateKeepTime(paymentDate, leg.paymentDate);
        if (note !== undefined) leg.note = transferNote(leg, note);
        await leg.save();
      }
      await rebuildCustomers(out, inn);
      await logEdit(req, moduleLabel(out), before.out, out, { note: `Transfer ${out.transferCode}` });
      await logEdit(req, moduleLabel(inn), before.inn, inn, { note: `Transfer ${inn.transferCode}` });
      return res
        .status(200)
        .json(new apiResponse(200, "Transfer updated: both balances reconciled", { payment: payment._id.equals(out._id) ? out : inn }));
    }

    const before = editSnapshot(payment);

    // 1. Cashbox first: if the new account / amount is not allowed, nothing else changes
    if (isCashPayment(payment)) {
      const newAccountId = accountId && mongoose.Types.ObjectId.isValid(String(accountId)) ? accountId : null;
      const acc = await moveEntryCash(req, payment, { newAccountId, newAmount });
      payment.accountId = acc.accountId || payment.accountId || null;
      payment.accountName = acc.accountName || payment.accountName || "";
    }

    // 2. Party balance + memo statuses (difference only)
    if (delta !== 0) await applyPartyDelta(payment, delta);

    // 3. The entry itself
    payment.amount = newAmount;
    if (paymentDate) payment.paymentDate = toBDDateKeepTime(paymentDate, payment.paymentDate);
    if (note !== undefined) payment.note = String(note || "").trim();
    if (isCashPayment(payment)) {
      if (paymentTypeName !== undefined && String(paymentTypeName).trim()) payment.paymentTypeName = String(paymentTypeName).trim();
      if (paymentTypeId !== undefined) {
        payment.paymentTypeId = paymentTypeId && mongoose.Types.ObjectId.isValid(String(paymentTypeId)) ? paymentTypeId : null;
      }
      if (referenceInvoiceNo !== undefined) payment.referenceInvoiceNo = String(referenceInvoiceNo || "").trim();
    }
    await payment.save();
    await rebuildCustomers(payment);
    await logEdit(req, moduleLabel(payment), before, payment);

    return res.status(200).json(new apiResponse(200, "Entry updated and balances reconciled", { payment }));
  });

// DELETE /customers/payments/:paymentId  |  DELETE /suppliers/payments/:paymentId
const deletePartyPaymentEntry = (partyType) =>
  asyncHandler(async (req, res) => {
    const payment = await loadScopedPayment(req, req.params.paymentId, partyType);
    await assertManagedHere(payment);

    if (isTransferPayment(payment)) {
      const { out, inn } = await transferLegs(payment);
      await applyPartyDelta(inn, -r2(inn.amount)); // receiver gives the transferred balance back
      await applyPartyDelta(out, -r2(out.amount)); // sender gets it back
      for (const leg of [out, inn]) {
        await logDeletion(req, moduleLabel(leg), leg);
        await PartyPayment.findByIdAndDelete(leg._id);
      }
      await rebuildCustomers(out, inn);
      return res.status(200).json(new apiResponse(200, "Transfer deleted: both balances restored", { transferCode: out.transferCode }));
    }

    await reverseEntryCash(req, payment);
    await applyPartyDelta(payment, -r2(payment.amount));
    await logDeletion(req, moduleLabel(payment), payment);
    await PartyPayment.findByIdAndDelete(payment._id);
    await rebuildCustomers(payment);
    return res.status(200).json(new apiResponse(200, "Entry deleted and balances restored", { id: payment._id }));
  });

export const updateCustomerPartyPayment = updatePartyPayment("Customer");
export const deleteCustomerPartyPayment = deletePartyPaymentEntry("Customer");
export const updateSupplierPartyPayment = updatePartyPayment("Supplier");
export const deleteSupplierPartyPayment = deletePartyPaymentEntry("Supplier");

// GET /customers/discounts?customerId=&startDate=&endDate=&search=
export const getCustomerDiscounts = asyncHandler(async (req, res) => {
  const { customerId, startDate, endDate, search, businessType, warehouseId } = req.query;
  // Same business rule as the Reports "Overall Discounts" figure
  const q = {
    partyType: "Customer",
    paymentCategory: "Discount",
    ...(businessFieldCondition(requestBusiness(req, businessType)) || {}),
  };
  if (customerId && mongoose.Types.ObjectId.isValid(customerId)) q.partyId = new mongoose.Types.ObjectId(customerId);
  if (startDate || endDate) {
    q.paymentDate = {};
    if (startDate) q.paymentDate.$gte = bdStartOfDay(startDate);
    if (endDate) q.paymentDate.$lte = bdEndOfDay(endDate);
  }
  if (search && String(search).trim()) {
    const rx = new RegExp(escapeRegex(String(search).trim()), "i");
    q.$or = [{ partyName: rx }, { paymentCode: rx }, { note: rx }];
  }
  const rows = await PartyPayment.find(scoped(req, q, { warehouseId }))
    .sort({ paymentDate: -1, createdAt: -1 })
    .lean();

  const ids = [...new Set(rows.map((r) => String(r.partyId)))];
  const customers = await Customer.find({ _id: { $in: ids } }).select("customerCode mobile name").lean();
  const byId = new Map(customers.map((c) => [String(c._id), c]));

  const discounts = rows.map((r) => {
    const c = byId.get(String(r.partyId)) || {};
    return {
      ...r,
      customerCode: c.customerCode || "",
      customerMobile: c.mobile || "",
      partyName: r.partyName || c.name || "",
    };
  });
  return res.status(200).json(
    new apiResponse(200, "Overall discounts fetched", {
      discounts,
      total: discounts.length,
      totalAmount: r2(discounts.reduce((s, d) => s + (Number(d.amount) || 0), 0)),
    })
  );
});

/**
 * Adds UI flags to PartyPayment rows / history items: `editable` (Edit + Delete here), `link`
 * (memo / advance that owns the entry), `cash` (has a cashbox) and `transfer`.
 * items: objects with the PartyPayment fields (or { paymentRef } pointing at one).
 */
export const withPaymentFlags = async (items, getPayment = (x) => x) => {
  const payments = items.map(getPayment).filter(Boolean);
  const links = await findPaymentLinks(payments);
  return items.map((it) => {
    const p = getPayment(it);
    return p ? { ...it, ...describePayment(p, links) } : it;
  });
};
