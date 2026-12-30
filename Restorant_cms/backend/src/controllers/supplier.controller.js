import mongoose from "mongoose";
import { rowBuyerTotal, rowBuyerRate, hasSeparateRate } from "../utils/bigChickRates.js";
import { Supplier } from "../models/supplier.model.js";
import { PartyPayment } from "../models/partyPayment.model.js";
import { attachCreatorNames } from "../utils/creatorNames.js";
import { PaymentType } from "../models/paymentType.model.js";
import { Purchase } from "../models/purchase.model.js";
import { PurchaseReturn } from "../models/purchaseReturn.model.js";
import { Account } from "../models/account.model.js";
import { recordAccountTransaction, reverseAccountTransaction } from "../utils/accountBalanceHelper.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { apiError } from "../utils/apiError.js";
import { apiResponse } from "../utils/apiResponse.js";
import { reconcileContactBalances, reconcileSupplierWithPurchases } from "../utils/reconcileHelper.js";
import { scoped, visibilityFilter, findVisible, resolveOwner, resolvePartyOwner, withOwner, assertOwned } from "../utils/access.js";
import { assertPartyDeletable, assertPartyDocsInWarehouse } from "../utils/partyDocs.js";
import { escapeRegex } from "../utils/searchHelper.js";
import { toBDDate, bdStartOfDay, bdEndOfDay } from "../utils/bdTime.js";
import { finalizeLedger } from "../utils/ledgerHelper.js";
import { logDeletion } from "../utils/trashHelper.js";
import { logEdit, editSnapshot } from "../utils/editHelper.js";
import { BigChick } from "../models/bigChick.model.js";
import { findPaymentLinks, describePayment, creditSupplier, debitSupplier } from "../utils/partyTxnEngine.js";
import { issueCodes, maxCodeNumber } from "../utils/codeSequence.js";
import {
  requestBusiness,
  andConditions,
  businessFieldCondition,
  partyPaymentBusinessCondition,
  buildBusinessDocCondition,
  bigChickBusinessCondition,
  assertPoultryModule,
} from "../utils/businessFilterHelper.js";

// Helper to generate next Supplier Code SP0001+
export const generateSupplierCode = async () => {
  const suppliers = await Supplier.find({ supplierCode: /^SP\d+$/i }, { supplierCode: 1 });
  let maxNum = 0;
  for (const s of suppliers) {
    const match = s.supplierCode?.match(/\d+$/);
    if (match) {
      const num = parseInt(match[0], 10);
      if (num > maxNum) maxNum = num;
    }
  }
  return `SP${String(maxNum + 1).padStart(4, "0")}`;
};

// Payment codes PAY0001+ come from a never-decreasing counter: the number of a deleted payment is
// never handed to a new one (see utils/codeSequence.js). Unique across suppliers and customers.
const livePaymentMax = async () =>
  maxCodeNumber((await PartyPayment.find({ paymentCode: /^PAY\d+$/i }, { paymentCode: 1 }).lean()).map((p) => p.paymentCode), "PAY");

export const generatePaymentCodes = async (count = 1) =>
  issueCodes({ key: "partyPayments", prefix: "PAY", liveMax: livePaymentMax, count: Math.max(1, Number(count) || 1) });

export const generatePaymentCode = async () => (await generatePaymentCodes(1))[0];

// GET /api/v1/suppliers
export const getAllSuppliers = asyncHandler(async (req, res) => {
  // Suppliers are company-wide master data, so the whole list is returned by default (a low
  // default limit silently cut the list off for companies with many suppliers).
  const { businessType, search, hasDue, status, warehouseId, page = 1, limit = 5000, supplierType, withLedger } = req.query;
  const query = {};
  const andConds = [];

  // Big Chick suppliers live in their own list. Default (purchase screens / Supplier List) = regular only.
  if (supplierType === "big_chick") query.supplierType = "big_chick";
  else if (supplierType !== "all") query.supplierType = { $ne: "big_chick" };

  const effectiveBusiness = requestBusiness(req, businessType);
  if (supplierType === "big_chick") {
    // Big Chick suppliers belong to the poultry-only Big Chick module (empty under Medicine)
    if (effectiveBusiness === "medicine") query._id = null;
  } else if (effectiveBusiness && effectiveBusiness !== "all") {
    query.businessType = { $in: [effectiveBusiness, "both", "all"] };
  }

  if (status) {
    query.status = new RegExp(`^${status}$`, "i");
  }

  if (hasDue === "true") {
    andConds.push({
      $or: [
        { openingBalance: { $gt: 0 } },
        { purchaseDue: { $gt: 0 } },
        { purchaseReturnDue: { $gt: 0 } },
      ],
    });
  }

  if (search) {
    const searchRegex = new RegExp(escapeRegex(search.trim()), "i");
    andConds.push({
      $or: [
        { name: searchRegex },
        { supplierName: searchRegex },
        { supplierCode: searchRegex },
        { mobile: searchRegex },
        { email: searchRegex },
        { city: searchRegex },

      ],
    });
  }
  if (andConds.length) query.$and = andConds;

  // ONE visibility rule: Admin / Super Admin optional ?warehouseId=, Manager only their warehouse
  const finalQuery = scoped(req, query, { warehouseId });

  let suppliers = await Supplier.find(finalQuery)
    .populate("createdBy", "name username email roleName")
    .populate("adminId", "name username email")
    .sort({ createdAt: -1 })
    .limit(Number(limit))
    .skip((Number(page) - 1) * Number(limit));

  const total = await Supplier.countDocuments(finalQuery);

  // Compute footer aggregate sums
  const allMatching = await Supplier.find(finalQuery);
  // "Current Due / Balance" = the SAME closing balance "View Full Account" shows (opt-in: the list
  // pages send ?withLedger=true, dropdown lookups skip the replay).
  const wantLedger = String(withLedger) === "true";
  const ledgerBalances = wantLedger
    ? await computeSupplierLedgerBalances(allMatching, visibilityFilter(req))
    : new Map();
  const summary = allMatching.reduce(
    (acc, curr) => {
      acc.totalOpeningBalance += curr.openingBalance || 0;
      acc.totalPurchaseDue += curr.purchaseDue || 0;
      acc.totalPurchaseReturnDue += curr.purchaseReturnDue || 0;
      acc.totalDue += (curr.openingBalance || 0) + (curr.purchaseDue || 0);
      const lb = ledgerBalances.get(String(curr._id)) || 0; // + we owe them, - they owe us
      acc.totalLedgerPayable += Math.max(0, lb);
      acc.totalLedgerReceivable += Math.max(0, -lb);
      acc.netLedgerBalance += lb;
      return acc;
    },
    { totalOpeningBalance: 0, totalPurchaseDue: 0, totalPurchaseReturnDue: 0, totalDue: 0, totalLedgerPayable: 0, totalLedgerReceivable: 0, netLedgerBalance: 0 }
  );
  summary.netLedgerBalance = Math.round(summary.netLedgerBalance * 100) / 100;
  if (wantLedger) {
    suppliers = suppliers.map((sp) => {
      const obj = typeof sp.toObject === "function" ? sp.toObject({ virtuals: true }) : sp;
      const lb = ledgerBalances.get(String(obj._id)) ?? 0;
      return { ...obj, ledgerBalance: lb, ledgerPayable: Math.max(0, lb), ledgerReceivable: Math.max(0, -lb) };
    });
  }

  return res.status(200).json(
    new apiResponse(200, "Suppliers retrieved successfully", {
      suppliers,
      total,
      summary,
      page: Number(page),
      totalPages: Math.ceil(total / Number(limit)),
    })
  );
});

// GET /api/v1/suppliers/:id
export const getSupplierById = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const supplier = await findVisible(req, Supplier, id);

  if (!supplier) {
    throw new apiError(404, "Supplier not found");
  }

  // Retrieve payment transaction history (same visibility rule as every list)
  const paymentQuery = scoped(req, { partyId: id, partyType: "Supplier" });

  const payments = await PartyPayment.find(paymentQuery)
    .populate("paymentTypeId", "name")
    .populate("createdBy", "name email")
    .sort({ paymentDate: -1, createdAt: -1 });

  return res.status(200).json(
    new apiResponse(200, "Supplier retrieved successfully", {
      supplier,
      payments,
    })
  );
});

// POST /api/v1/suppliers
export const createSupplier = asyncHandler(async (req, res) => {
  const {
    name,
    supplierName,
    supplierCode,
    mobile,
    phone,
    email,
    gstNumber,
    taxNumber,
    attachment,
    country = "Bangladesh",
    state = "Dhaka",
    city,
    postcode,
    address,
    businessType,
    openingBalance = 0,
    status = "Active",
    supplierType = "regular",
  } = req.body;

  const resolvedName = name || supplierName;
  if (!resolvedName || !resolvedName.trim()) {
    throw new apiError(400, "Supplier Name is required");
  }
  // D2: a supplier / Big Chick Buyer belongs to exactly ONE warehouse (Manager: their own)
  const owner = await resolveOwner(req, req.body.warehouseId);

  let finalCode = supplierCode && supplierCode.trim() ? supplierCode.trim() : await generateSupplierCode();
  const existing = await Supplier.findOne({ supplierCode: finalCode });
  if (existing) {
    finalCode = await generateSupplierCode();
  }

  let resolvedBusinessType = businessType;
  if (!resolvedBusinessType) {
    resolvedBusinessType = req.businessType && req.businessType !== "all" ? req.businessType : "poultry";
  }

  const isBigChickSupplier = supplierType === "big_chick";
  // Big Chick Buyers belong to the poultry-only Big Chick module (medicine-only company -> 403)
  if (isBigChickSupplier) assertPoultryModule(req);
  // Big Chick supplier form asks for "Opening Due" (what the supplier OWES us) = negative in supplier
  // sign. An explicit "Opening Balance" (we owe them) is kept positive.
  const initialOpeningBalance = isBigChickSupplier
    ? Math.round(((Number(req.body.openingBalanceOwed) || 0) - (Number(req.body.openingDue ?? openingBalance ?? req.body.previousDue) || 0)) * 100) / 100
    : Number(openingBalance || req.body.previousDue) || 0;

  const supplierPayload = withOwner(req, owner, {
    supplierCode: finalCode,
    name: resolvedName.trim(),
    supplierName: resolvedName.trim(),
    mobile: mobile ? mobile.trim() : "",
    phone: phone ? phone.trim() : "",
    email: email ? email.trim() : "",
    gstNumber: gstNumber ? gstNumber.trim() : "",
    taxNumber: taxNumber ? taxNumber.trim() : "",
    attachment: attachment || "",
    country: country || "Bangladesh",
    state: state || "Dhaka",
    city: city ? city.trim() : "",
    postcode: postcode ? postcode.trim() : "",
    address: address ? address.trim() : "",
    businessType: resolvedBusinessType,
    supplierType: isBigChickSupplier ? "big_chick" : "regular",
    openingBalance: initialOpeningBalance,
    initialOpeningBalance, // original opening position - never consumed by payments
    purchaseDue: 0,
    purchaseReturnDue: 0,
    totalPaid: 0,
    status: status || "Active",
  });

  const newSupplier = await Supplier.create(supplierPayload);

  return res.status(201).json(new apiResponse(201, "Supplier created successfully", newSupplier));
});

// PUT /api/v1/suppliers/:id
export const updateSupplier = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const updateData = { ...req.body };

  if (updateData.name && !updateData.supplierName) updateData.supplierName = updateData.name;
  if (updateData.supplierName && !updateData.name) updateData.name = updateData.supplierName;

  if (updateData.supplierCode) {
    const existing = await Supplier.findOne({ supplierCode: updateData.supplierCode, _id: { $ne: id } });
    if (existing) {
      throw new apiError(400, "Supplier code already in use");
    }
  }

  if (updateData.openingBalance !== undefined) {
    updateData.openingBalance = Number(updateData.openingBalance) || 0;
  } else if (updateData.previousDue !== undefined) {
    updateData.openingBalance = Number(updateData.previousDue) || 0;
  }

  const query = scoped(req, { _id: id });
  // The original opening is system-managed: a manual edit of the remaining opening shifts it by the same delta.
  delete updateData.initialOpeningBalance;
  delete updateData.adminId; // the company follows the warehouse, never the form
  delete updateData.createdBy;
  delete updateData.warehouseName;
  const editBefore = await Supplier.findOne(query).lean(); // Edit History: state before this edit
  if (!editBefore) throw new apiError(404, "Supplier not found");
  assertOwned(editBefore, "Supplier");
  let movedOwner = null;
  if (updateData.warehouseId !== undefined) {
    if (String(updateData.warehouseId || "") === String(editBefore.warehouseId || "")) {
      delete updateData.warehouseId;
    } else {
      movedOwner = await resolveOwner(req, updateData.warehouseId);
      if (String(movedOwner.adminId) !== String(editBefore.adminId)) {
        throw new apiError(400, "সাপ্লায়ারকে অন্য কোম্পানির গুদামে সরানো যাবে না। (A supplier cannot move to another company.)");
      }
      await assertPartyDocsInWarehouse("Supplier", editBefore._id, movedOwner.warehouseId);
      updateData.warehouseId = movedOwner.warehouseId;
      updateData.warehouseName = movedOwner.warehouseName;
    }
  }
  if (updateData.openingBalance !== undefined) {
    const current = await Supplier.findOne(query).select("openingBalance initialOpeningBalance");
    if (current) {
      const curRemaining = Number(current.openingBalance) || 0;
      const base = current.initialOpeningBalance ?? curRemaining;
      updateData.initialOpeningBalance = Math.round((base + (updateData.openingBalance - curRemaining)) * 100) / 100;
    }
  }
  const updatedSupplier = await Supplier.findOneAndUpdate(query, updateData, { new: true, runValidators: true });
  if (!updatedSupplier) {
    throw new apiError(404, "Supplier not found");
  }

  if (editBefore) await logEdit(req, "Supplier", editBefore, updatedSupplier);

  return res.status(200).json(new apiResponse(200, "Supplier updated successfully", updatedSupplier));
});

// PATCH /api/v1/suppliers/:id/status
export const toggleSupplierStatus = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const query = scoped(req, { _id: id });
  const supplier = await Supplier.findOne(query);
  if (!supplier) {
    throw new apiError(404, "Supplier not found");
  }
  assertOwned(supplier, "Supplier");

  const nextStatus = supplier.status && supplier.status.toLowerCase() === "active" ? "Inactive" : "Active";
  supplier.status = nextStatus;
  await supplier.save();

  return res.status(200).json(new apiResponse(200, `Supplier status updated to ${nextStatus}`, supplier));
});

// DELETE /api/v1/suppliers/:id
export const deleteSupplier = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const query = scoped(req, { _id: id });
  const supplier = await Supplier.findOne(query);
  if (!supplier) {
    throw new apiError(404, "Supplier not found");
  }
  assertOwned(supplier, "Supplier");

  await assertPartyDeletable("Supplier", supplier);

  if (supplier.supplierType === "big_chick") {
    if ((Number(supplier.advanceBalance) || 0) > 0) {
      throw new apiError(400, `এই সাপ্লায়ারের কাছে ৳ ${supplier.advanceBalance} বাকি আছে। আগে বাকি সমন্বয় করুন। (Supplier still owes ৳ ${supplier.advanceBalance}.)`);
    }
    const used = await BigChick.exists({ "rows.supplierId": supplier._id });
    if (used) {
      throw new apiError(400, "এই সাপ্লায়ার বড় মুরগি এন্ট্রিতে ব্যবহৃত হয়েছে, ডিলিট করা যাবে না। (Used on Big Chick entries - cannot be deleted.)");
    }
  }

  const activeDue = (supplier.openingBalance || 0) + (supplier.purchaseDue || 0);
  const returnDue = supplier.purchaseReturnDue || 0;
  const totalActive = activeDue + returnDue;
  if (totalActive > 0) {
    throw new apiError(
      400,
      `Cannot delete supplier with active balance of ৳ ${totalActive.toLocaleString()}. Please settle all outstanding balances first.`
    );
  }

  await logDeletion(req, "Supplier", supplier);
  await Supplier.deleteOne({ _id: supplier._id });
  return res.status(200).json(new apiResponse(200, "Supplier deleted successfully", null));
});

// POST /api/v1/suppliers/:id/pay-due
export const paySupplierDue = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const {
    amount,
    paymentTypeId,
    paymentTypeName = "Cash",
    paymentDate = new Date(),
    referenceInvoiceNo = "",
    note = "",
  } = req.body;

  const payAmount = Number(amount);
  if (!payAmount || payAmount <= 0) {
    throw new apiError(400, "Payment amount must be greater than zero");
  }

  const query = scoped(req, { _id: id });
  const supplier = await Supplier.findOne(query);
  if (!supplier) {
    throw new apiError(404, "Supplier not found");
  }

  // Cash leaves the cashbox first: this validates the cashbox exists and has enough balance
  // BEFORE any supplier balance is changed (so a rejected payment leaves everything untouched).
  const owner = await resolvePartyOwner(req, supplier, "Supplier");
  const accInfo = await recordAccountTransaction({
    req,
    accountId: req.body.accountId,
    accountName: req.body.accountName,
    amount: payAmount,
    direction: "Out", // Money leaving store to pay supplier
    warehouseId: owner.warehouseId,
  });

  // Deduct from openingBalance first, then remaining from purchaseDue, surplus into advanceBalance
  let remaining = payAmount;
  if (supplier.openingBalance > 0) {
    if (supplier.openingBalance >= remaining) {
      supplier.openingBalance -= remaining;
      remaining = 0;
    } else {
      remaining -= supplier.openingBalance;
      supplier.openingBalance = 0;
    }
  }

  if (remaining > 0) {
    if ((supplier.purchaseDue || 0) >= remaining) {
      supplier.purchaseDue = Math.max(0, (supplier.purchaseDue || 0) - remaining);
      remaining = 0;
    } else {
      remaining -= (supplier.purchaseDue || 0);
      supplier.purchaseDue = 0;
    }
  }

  // Any surplus money paid to supplier is recorded as advance credit with supplier
  if (remaining > 0) {
    supplier.advanceBalance = (supplier.advanceBalance || 0) + remaining;
  }

  supplier.totalPaid = (supplier.totalPaid || 0) + payAmount;
  reconcileContactBalances(supplier, "supplier");
  await supplier.save();
  // Open purchase memos follow the supplier balance: oldest memos become Partial / Paid
  await reconcileSupplierWithPurchases(supplier._id);

  // Create Master Ledger Payment Record
  const paymentCode = await generatePaymentCode();
  const paymentRecord = await PartyPayment.create(withOwner(req, owner, {
    paymentCode,
    paymentDate: toBDDate(paymentDate),
    partyType: "Supplier",
    partyId: supplier._id,
    partyName: supplier.name || supplier.supplierName,
    businessType: supplier.businessType || "both",
    paymentCategory: "DuePayment",
    direction: "Out", // Money leaving store to pay supplier
    amount: payAmount,
    paymentTypeId: paymentTypeId && mongoose.Types.ObjectId.isValid(paymentTypeId) ? paymentTypeId : null,
    paymentTypeName: paymentTypeName || "Cash",
    accountId: accInfo.accountId,
    accountName: accInfo.accountName,
    referenceInvoiceNo: referenceInvoiceNo ? referenceInvoiceNo.trim() : "",
    note: note ? note.trim() : "",
  }));

  return res.status(201).json(
    new apiResponse(201, `Payment of ৳ ${payAmount} recorded successfully for ${supplier.name}`, {
      supplier,
      payment: paymentRecord,
    })
  );
});

// POST /api/v1/suppliers/:id/pay-return-due
export const paySupplierReturnDue = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const {
    amount,
    paymentTypeId,
    paymentTypeName = "Cash",
    paymentDate = new Date(),
    note = "",
  } = req.body;

  const returnAmount = Number(amount);
  if (!returnAmount || returnAmount <= 0) {
    throw new apiError(400, "Amount must be greater than zero");
  }

  const query = scoped(req, { _id: id });
  const supplier = await Supplier.findOne(query);
  if (!supplier) {
    throw new apiError(404, "Supplier not found");
  }

  if (supplier.purchaseReturnDue <= 0) {
    throw new apiError(400, "This supplier has no return due balance pending");
  }

  // Create payment record: Supplier refunds money to store (direction: "In")
  const owner = await resolvePartyOwner(req, supplier, "Supplier");
  const accInfo = await recordAccountTransaction({
    req,
    accountId: req.body.accountId,
    accountName: req.body.accountName,
    amount: returnAmount,
    direction: "In", // Refund received from supplier
    warehouseId: owner.warehouseId,
  });

  supplier.purchaseReturnDue = Math.max(0, supplier.purchaseReturnDue - returnAmount);
  await supplier.save();

  const paymentCode = await generatePaymentCode();
  const paymentRecord = await PartyPayment.create(withOwner(req, owner, {
    paymentCode,
    paymentDate: toBDDate(paymentDate),
    partyType: "Supplier",
    partyId: supplier._id,
    partyName: supplier.name || supplier.supplierName,
    businessType: supplier.businessType || "both",
    paymentCategory: "ReturnDuePayment",
    direction: "In", // Refund received from supplier
    amount: returnAmount,
    paymentTypeId: paymentTypeId && mongoose.Types.ObjectId.isValid(paymentTypeId) ? paymentTypeId : null,
    paymentTypeName: paymentTypeName || "Cash",
    accountId: accInfo.accountId,
    accountName: accInfo.accountName,
    note: note ? note.trim() : "",
  }));

  return res.status(201).json(
    new apiResponse(201, `Purchase return settlement of ৳ ${returnAmount} recorded`, {
      supplier,
      payment: paymentRecord,
    })
  );
});

// GET /api/v1/suppliers/:id/payments
export const getSupplierPayments = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const supplier = await findVisible(req, Supplier, id);
  if (!supplier) {
    throw new apiError(404, "Supplier not found");
  }

  // Every payment of this supplier the user may see (ONE visibility rule), whoever recorded it
  const paymentQuery = scoped(req, { partyId: id, partyType: "Supplier" });

  const payments = await PartyPayment.find(paymentQuery)
    .populate("paymentTypeId", "name")
    .populate("createdBy", "name email")
    .sort({ paymentDate: -1, createdAt: -1 });

  // editable / link / cash / transfer flags for the Edit / Delete buttons
  const links = await findPaymentLinks(payments);
  const flagged = payments.map((pp) => ({ ...pp.toObject(), ...describePayment(pp, links) }));

  return res.status(200).json(new apiResponse(200, "Supplier payments retrieved", flagged));
});

// Individual Edit / Delete of supplier entries: see controllers/partyTransaction.controller.js

// ─── Supplier ledger: loader + pure builder (shared by the ledger, the list balance and Big Chick) ───
// Positive rawAmount = we owe the supplier (Due); negative = supplier owes us / holds our advance.
const loadSupplierLedgerDocs = async (supplierIds, docScope = {}) => {
  const ids = supplierIds.map((x) => new mongoose.Types.ObjectId(String(x)));
  const scoped = (cond) => (Object.keys(docScope).length > 0 ? { $and: [cond, docScope] } : cond);
  const [purchases, returns, partyPayments, bigChicks] = await Promise.all([
    Purchase.find(scoped({ supplierId: { $in: ids } })).select(
      "supplierId purchaseCode purchaseDate grandTotal paidAmount dueAmount payments notes items"
    ),
    PurchaseReturn.find(scoped({ supplierId: { $in: ids } })).select(
      "supplierId returnCode returnDate grandTotal payments items returnReason createdAt returnStatus"
    ),
    PartyPayment.find(scoped({ partyId: { $in: ids }, partyType: "Supplier" })),
    BigChick.find(scoped({ "rows.supplierId": { $in: ids } }))
      .select("bigChickCode bigChickDate customerId customerName customerMobile rows note createdAt")
      .sort({ bigChickDate: 1, createdAt: 1 }),
  ]);
  return { purchases, returns, partyPayments, bigChicks };
};

const groupSupplierDocs = (docs) => {
  const out = new Map();
  const bucket = (id) => {
    const k = String(id);
    if (!out.has(k)) out.set(k, { purchases: [], returns: [], partyPayments: [], bigChicks: [] });
    return out.get(k);
  };
  for (const d of docs.purchases) bucket(d.supplierId).purchases.push(d);
  for (const d of docs.returns) bucket(d.supplierId).returns.push(d);
  for (const d of docs.partyPayments) bucket(d.partyId).partyPayments.push(d);
  for (const d of docs.bigChicks) {
    const seen = new Set();
    for (const r of d.rows || []) {
      if (!r.supplierId || seen.has(String(r.supplierId))) continue;
      seen.add(String(r.supplierId));
      bucket(r.supplierId).bigChicks.push(d);
    }
  }
  return out;
};

// One ledger row per Big Chick line taken by this supplier (the supplier owes us the line total)
const bigChickSupplierEntries = (supplierId, bigChicks) => {
  const out = [];
  const sid = String(supplierId);
  for (const bc of bigChicks || []) {
    (bc.rows || []).forEach((r, idx) => {
      if (String(r.supplierId || "") !== sid) return;
      const amt = rowBuyerTotal(r); // the buyer is charged its own rate when "আলাদা রেট" is on
      if (amt <= 0) return;
      const weight = Number(r.weightKg) || 0;
      out.push({
        date: r.sellDate || bc.bigChickDate,
        type: "Big Chick",
        category: "Big Chick",
        code: bc.bigChickCode,
        description: `বড় মুরগি — ${bc.customerName || "Customer"}${r.description ? ` — ${r.description}` : ""} (${Number(r.pieces) || 0} পিস${weight ? `, ${weight} কেজি` : ""} × ৳${rowBuyerRate(r)})`,
        method: "Big Chick",
        debit: amt, // supplier sign: reduces what we owe / adds to what they owe us
        credit: 0,
        rawAmount: -amt,
        note: r.note || bc.note || `Big Chick ${bc.bigChickCode} line ${idx + 1}`,
        bigChick: {
          bigChickId: bc._id,
          memoCode: bc.bigChickCode,
          memoDate: bc.createdAt || bc.bigChickDate,
          voucherDate: bc.bigChickDate,
          sellDate: r.sellDate || bc.bigChickDate,
          customerId: bc.customerId,
          customerName: bc.customerName || "",
          customerMobile: bc.customerMobile || "",
          description: r.description || "",
          pieces: Number(r.pieces) || 0,
          weightKg: weight,
          rate: rowBuyerRate(r),
          customerRate: Number(r.rate) || 0,
          buyerRate: rowBuyerRate(r),
          separateRate: hasSeparateRate(r),
          charge: Number(r.charge) || 0,
          total: amt,
          line: idx + 1,
        },
      });
    });
  }
  return out;
};

const entriesFromSupplierDocs = (supplier, { purchases = [], returns = [], partyPayments = [], bigChicks = [] }) => {
  const isBigChickSupplier = supplier?.supplierType === "big_chick";
  const entries = [];

  // 1. Purchases + their payments

  const recordedPartyIds = new Set();
  const recordedCodes = new Set();
  // Legacy memo payments saved without a payment code / link: their PartyPayment twin can only be
  // recognised by "same invoice + same amount".
  const unlinkedInvoicePayments = new Map();
  const noteUnlinked = (invoiceCode, pay) => {
    if (pay.partyPaymentId || pay.paymentCode) return;
    const list = unlinkedInvoicePayments.get(invoiceCode) || [];
    list.push(Math.round((Number(pay.amount) || 0) * 100));
    unlinkedInvoicePayments.set(invoiceCode, list);
  };

  for (const p of purchases) {
    recordedCodes.add(p.purchaseCode);
    entries.push({
      date: p.purchaseDate,
      type: "Purchase Invoice",
      category: "Purchase",
      code: p.purchaseCode,
      description: `ক্রয় চালান (${p.purchaseCode})`,
      productDetails: (p.items || [])
        .map((item) =>
          `${item.itemName} Qty: ${Number(item.quantity || 0)}`
        )
        .join(" || "),
      method: "-",
      debit: 0,
      credit: Number(p.grandTotal) || 0,
      rawAmount: Number(p.grandTotal) || 0,
      note: `Purchase total ৳${p.grandTotal}`,
    });

    for (const pay of p.payments || []) {
      if (pay.partyPaymentId) recordedPartyIds.add(pay.partyPaymentId.toString());
      if (pay.paymentCode) recordedCodes.add(pay.paymentCode);
      noteUnlinked(p.purchaseCode, pay);
      entries.push({
        date: pay.paymentDate || p.purchaseDate,
        type: "Purchase Payment",
        category: "Payment",
        code: pay.paymentCode || p.purchaseCode,
        description: `মেমো ${p.purchaseCode} এর পেমেন্ট পরিশোধ (${pay.paymentTypeName || "Cash"}${pay.accountName ? ` — ${pay.accountName}` : ""})`,
        method: pay.paymentTypeName || "Cash",
        debit: Number(pay.amount) || 0,
        credit: 0,
        rawAmount: -Number(pay.amount) || 0,
        note: pay.note || `Paid for ${p.purchaseCode}`,
      });
    }
  }

  // 2. Purchase Returns (+ refunds received against them)

  for (const ret of returns) {
    recordedCodes.add(ret.returnCode);
    entries.push({
      date: ret.returnDate,
      type: "Purchase Return",
      category: "Return",
      code: ret.returnCode,
      description: `পণ্য ফেরত (${ret.returnCode})${ret.returnReason ? ` — কারণ: ${ret.returnReason}` : ""}`,
      method: "Return Credit",
      productDetails: (ret.items || [])
        .map((item) =>
          `${item.itemName || "Unknown"} Qty: ${Number(item.quantity || 0)}`
        )
        .join(" || "),
      debit: Number(ret.grandTotal) || 0,
      credit: 0,
      rawAmount: -Number(ret.grandTotal) || 0,
      note: `Return ৳${ret.grandTotal} — ${(ret.items || [])
        .map((i) => `${i.itemName} × ${i.quantity}`)
        .join(", ")}${ret.returnReason ? ` — কারণ: ${ret.returnReason}` : ""}`,
    });
    for (const rp of ret.payments || []) {
      if (rp.partyPaymentId) recordedPartyIds.add(rp.partyPaymentId.toString());
      if (rp.paymentCode) recordedCodes.add(rp.paymentCode);
      noteUnlinked(ret.returnCode, rp);
      if (Number(rp.amount) > 0) {
        entries.push({
          date: rp.paymentDate || ret.returnDate,
          type: "Return Refund Received",
          category: "Refund Received",
          code: rp.paymentCode || ret.returnCode,
          description: `রিটার্নের টাকা গ্রহণ (${rp.paymentTypeName || "Cash"})`,
          method: rp.paymentTypeName || "Cash",
          debit: 0,
          credit: Number(rp.amount) || 0,
          rawAmount: Number(rp.amount) || 0,
          note: rp.note || `Refund for ${ret.returnCode}`,
        });
      }
    }
  }

  // 3. Direct party payments (supplier payment, receive-from-supplier, advance add / withdraw)
  for (const pp of partyPayments) {
    // Already listed as a payment row of a memo / return (linked by id or by payment code)
    if (recordedPartyIds.has(pp._id.toString()) || (pp.paymentCode && recordedCodes.has(pp.paymentCode))) {
      continue;
    }
    const amt = Number(pp.amount) || 0;
    if (amt <= 0) continue;
    // A direct "Pay Supplier Due" that merely MENTIONS an invoice number is real money and must be
    // listed (it used to be dropped here, which made the ledger differ from the supplier list).
    // Only the twin of a legacy unlinked memo payment (same invoice, same amount) is skipped.
    const twins = pp.referenceInvoiceNo ? unlinkedInvoicePayments.get(pp.referenceInvoiceNo) : null;
    if (twins) {
      const at = twins.indexOf(Math.round(amt * 100));
      if (at !== -1) {
        twins.splice(at, 1);
        continue;
      }
    }

    const isOut = pp.direction === "Out";
    let typeText = isOut ? "Due Payment Made" : "Received From Supplier";
    let categoryText = "Party Due";
    let descText = isOut
      ? `বকেয়া পরিশোধ (${pp.paymentTypeName || "Cash"})`
      : `সাপ্লায়ার থেকে টাকা গ্রহণ (${pp.paymentTypeName || "Cash"})`;

    if (isBigChickSupplier) {
      // Big Chick Buyer (we are the seller): Out = cash paid out to the buyer, In = buyer paid us
      typeText = isOut ? "Supplier Withdraw" : "Payment Received";
      categoryText = isOut ? "Withdrawal" : "Party Due";
      const via = pp.accountName || pp.paymentTypeName || "Cash";
      descText = isOut
        ? `বড় মুরগি ক্রেতাকে টাকা প্রদান (${via})`
        : pp.bigChickId
          ? `বড় মুরগি মেমো ${pp.referenceInvoiceNo || ""} (লাইন ${pp.bigChickLine || "-"}) পরিশোধ (${via})`
          : `বড় মুরগি ক্রেতা থেকে টাকা জমা / বাকি আদায় (${via})`;
    } else if (pp.paymentCategory === "BalanceAdd") {
      typeText = "Advance / Balance Add";
      categoryText = "Advance";
      descText = `অগ্রিম জমা (${pp.accountName || "Account"})`;
    } else if (pp.paymentCategory === "BalanceWithdraw") {
      typeText = "Balance Withdraw";
      categoryText = "Refund Received";
      descText = `কোম্পানি থেকে টাকা ফেরত (${pp.accountName || "Account"})`;
    } else if (pp.paymentCategory === "SupplierTransferIn") {
      typeText = "Transfer In";
      categoryText = "Transfer";
      descText = `ব্যালেন্স ট্রান্সফার গ্রহণ (${pp.relatedPartyName || "Supplier"})`;
    } else if (pp.paymentCategory === "SupplierTransferOut") {
      typeText = "Transfer Out";
      categoryText = "Transfer";
      descText = `ব্যালেন্স ট্রান্সফার প্রদান (${pp.relatedPartyName || "Supplier"})`;
    }

    entries.push({
      date: pp.paymentDate,
      type: typeText,
      category: categoryText,
      code: pp.paymentCode,
      description: descText,
      method: pp.paymentTypeName || pp.accountName || "Cash",
      debit: isOut ? amt : 0,
      credit: isOut ? 0 : amt,
      rawAmount: isOut ? -amt : amt,
      note: pp.note || (pp.referenceInvoiceNo ? `Ref: ${pp.referenceInvoiceNo}` : typeText),
      // Memo-wise payment of one Big Chick line: applied to that line first (getBigChickLines)
      ...(pp.bigChickId ? { bigChickTarget: { bigChickId: String(pp.bigChickId), line: Number(pp.bigChickLine) || 0 } } : {}),
    });
  }


  entries.push(...bigChickSupplierEntries(supplier._id, bigChicks));
  return entries;
};

export const buildSupplierLedgerEntries = async (supplier, docScope = {}) =>
  entriesFromSupplierDocs(supplier, await loadSupplierLedgerDocs([supplier._id], docScope));

/** Map supplierId -> ledger entries (supplier sign), one query per collection for all suppliers. */
export const buildSupplierLedgerEntriesBatch = async (suppliers, docScope = {}) => {
  const list = (suppliers || []).filter((x) => x && x._id);
  const out = new Map();
  if (!list.length) return out;
  const grouped = groupSupplierDocs(await loadSupplierLedgerDocs(list.map((x) => x._id), docScope));
  for (const sup of list) out.set(String(sup._id), entriesFromSupplierDocs(sup, grouped.get(String(sup._id)) || {}));
  return out;
};

/** Ledger closing per supplier (supplier sign: + we owe them, - they owe us), batch-computed. */
export const computeSupplierLedgerBalances = async (suppliers, docScope = {}) => {
  const list = (suppliers || []).filter((x) => x && x._id);
  const result = new Map();
  if (!list.length) return result;
  const grouped = groupSupplierDocs(await loadSupplierLedgerDocs(list.map((x) => x._id), docScope));
  for (const sup of list) {
    const entries = entriesFromSupplierDocs(sup, grouped.get(String(sup._id)) || {});
    const opening = Math.round((Number(sup.initialOpeningBalance ?? sup.openingBalance ?? 0) || 0) * 100) / 100;
    const closing = entries.reduce((sum, e) => sum + (Number(e.rawAmount) || 0), opening);
    result.set(String(sup._id), Math.round(closing * 100) / 100);
  }
  return result;
};

// GET /api/v1/suppliers/:id/ledger
export const getSupplierLedger = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const query = scoped(req, { _id: id });
  let supplier = await Supplier.findOne(query);
  if (!supplier) {
    throw new apiError(404, "Supplier not found");
  }

  // Memos first follow the balance, then the freshly saved supplier is what the ledger is checked against
  await reconcileSupplierWithPurchases(supplier._id);
  supplier = (await Supplier.findById(supplier._id)) || supplier;

  // The supplier's balance is ONE number for the whole company, so the statement must list every
  // document of this supplier inside the company - not only the ones the current user created or
  // the ones of a single warehouse (that partial view was why list and ledger disagreed).
  const docScope = visibilityFilter(req);
  const entries = await buildSupplierLedgerEntries(supplier, docScope);

  // Live balance kept on the supplier document (payable positive) - used only as a consistency check
  const liveNet =
    Math.round(
      ((Number(supplier.openingBalance) || 0) +
        (Number(supplier.purchaseDue) || 0) -
        (Number(supplier.advanceBalance) || 0)) *
      100
    ) / 100;
  // TRUE opening position (stored, never consumed by payments). Suppliers saved before this field existed
  // fall back to their stored remaining opening until the repair script has run.
  const openingAmount = Math.round((Number(supplier.initialOpeningBalance ?? supplier.openingBalance ?? 0) || 0) * 100) / 100;

  // Big Chick suppliers are statemented like customers: + = the supplier owes us (Due),
  // Debit = Big Chick taken / cash withdrawn, Credit = money paid in. Same rows, mirrored sign.
  const isBigChickSupplier = supplier.supplierType === "big_chick";
  const sign = isBigChickSupplier ? -1 : 1;
  // Big Chick Buyer: we are the SELLER. The builder already puts Big Chick taken / cash paid out to the
  // buyer in Debit (RED, Due goes up) and the buyer's payments in Credit (GREEN, Due goes down), so only
  // the sign is mirrored (+ = buyer owes us). The columns were swapped here before, which showed Big
  // Chick in the green column and payments in the red one.
  const viewEntries = isBigChickSupplier
    ? entries.map((e) => ({ ...e, rawAmount: -(Number(e.rawAmount) || 0) }))
    : entries;

  const { ledger, closingBalance } = finalizeLedger({
    entries: viewEntries,
    openingAmount: sign * openingAmount,
    positiveSide: isBigChickSupplier ? "debit" : "credit",
    openingEntry: isBigChickSupplier
      ? {
        date: supplier.createdAt,
        type: "Opening Due",
        category: "Initial",
        code: supplier.supplierCode,
        description: "সাবেক বাকি (Opening Previous Due)",
        note: "Big Chick Buyer Opening Due",
      }
      : {
        date: supplier.createdAt,
        type: "Opening Due",
        category: "Initial",
        code: supplier.supplierCode,
        description: "পূর্বের বকেয়া (Opening Previous Balance)",
        note: "Supplier Opening Due",
      },
  });
  const liveView = Math.round(sign * liveNet * 100) / 100;

  return res.status(200).json(
    new apiResponse(200, "Supplier ledger retrieved successfully", {
      supplier,
      ledger,
      closingBalance,
      isBigChickSupplier,
      // "supplier": + = we owe them | "customer": + = they owe us (Big Chick supplier)
      ledgerSign: isBigChickSupplier ? "customer" : "supplier",
      balanceCheck: { ledgerNet: closingBalance, liveNet: liveView, difference: Math.round((closingBalance - liveView) * 100) / 100 },
      initialOpeningBalance: openingAmount,
      purchaseDue: supplier.purchaseDue,
      openingBalance: supplier.openingBalance,
      advanceBalance: supplier.advanceBalance || 0,
      totalDue: supplier.totalDue,
    })
  );
});

// POST /api/v1/suppliers/:id/add-balance
export const addSupplierBalance = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { amount, accountId, paymentTypeId, note, paymentDate } = req.body;

  const parsedAmount = Number(amount);
  if (!parsedAmount || parsedAmount <= 0) {
    throw new apiError(400, "Valid amount greater than 0 is required");
  }

  const query = scoped(req, { _id: id });
  const supplier = await Supplier.findOne(query);
  if (!supplier) throw new apiError(404, "Supplier not found");

  const owner = await resolvePartyOwner(req, supplier, "Supplier");
  const accountResult = await recordAccountTransaction({
    req,
    accountId,
    amount: parsedAmount,
    direction: "Out",
    warehouseId: owner.warehouseId,
  });

  const rawDue = (Number(supplier.openingBalance) || 0) + (Number(supplier.purchaseDue) || 0);
  if (rawDue > 0) {
    const dueOffset = Math.min(rawDue, parsedAmount);
    const opOffset = Math.min(Number(supplier.openingBalance) || 0, dueOffset);
    supplier.openingBalance = Math.round(((Number(supplier.openingBalance) || 0) - opOffset) * 100) / 100;
    const remainingDueOffset = dueOffset - opOffset;
    supplier.purchaseDue = Math.round(Math.max(0, (Number(supplier.purchaseDue) || 0) - remainingDueOffset) * 100) / 100;

    const remainingForAdvance = parsedAmount - dueOffset;
    if (remainingForAdvance > 0) {
      supplier.advanceBalance = Math.round(((Number(supplier.advanceBalance) || 0) + remainingForAdvance) * 100) / 100;
    }
  } else {
    supplier.advanceBalance = Math.round(((Number(supplier.advanceBalance) || 0) + parsedAmount) * 100) / 100;
  }
  await supplier.save();
  await reconcileSupplierWithPurchases(supplier._id);

  const paymentCode = await generatePaymentCode();
  const paymentRecord = await PartyPayment.create(withOwner(req, owner, {
    paymentCode,
    paymentDate: toBDDate(paymentDate),
    partyType: "Supplier",
    partyId: supplier._id,
    partyName: supplier.name || supplier.supplierName,
    businessType: supplier.businessType || "both",
    paymentCategory: "BalanceAdd",
    direction: "Out",
    amount: parsedAmount,
    accountId: accountResult.accountId,
    accountName: accountResult.accountName,
    paymentTypeId: paymentTypeId || null,
    paymentTypeName: req.body.paymentTypeName || "Advance / Balance Add",
    note: note || "Supplier Advance / Balance Added",
  }));

  return res.status(200).json(
    new apiResponse(200, "Supplier balance added successfully", {
      supplier,
      paymentRecord,
    })
  );
});

// POST /api/v1/suppliers/:id/withdraw
export const withdrawSupplierBalance = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { amount, accountId, paymentTypeId, note, paymentDate } = req.body;

  const parsedAmount = Number(amount);
  if (!parsedAmount || parsedAmount <= 0) {
    throw new apiError(400, "Valid amount greater than 0 is required");
  }

  const query = scoped(req, { _id: id });
  const supplier = await Supplier.findOne(query);
  if (!supplier) throw new apiError(404, "Supplier not found");

  // Money received from the supplier is allowed at any balance: it first consumes the advance we
  // hold with the supplier, and whatever exceeds it becomes what we OWE the supplier (Due). That
  // payable is not tied to a purchase memo, so it is kept in `openingBalance` (memos untouched).
  // Ledger: BalanceWithdraw = direction In = Credit (+amount) -> stays in sync with the list.
  const currentAdvance = Number(supplier.advanceBalance) || 0;
  const fromAdvance = Math.min(currentAdvance, parsedAmount);
  const addedToDue = Math.round((parsedAmount - fromAdvance) * 100) / 100;

  const owner = await resolvePartyOwner(req, supplier, "Supplier");
  const accountResult = await recordAccountTransaction({
    req,
    accountId,
    amount: parsedAmount,
    direction: "In",
    warehouseId: owner.warehouseId,
  });

  supplier.advanceBalance = Math.round((currentAdvance - fromAdvance) * 100) / 100;
  if (addedToDue > 0) {
    supplier.openingBalance = Math.round(((Number(supplier.openingBalance) || 0) + addedToDue) * 100) / 100;
  }
  await supplier.save();

  const paymentCode = await generatePaymentCode();
  const paymentRecord = await PartyPayment.create(withOwner(req, owner, {
    paymentCode,
    paymentDate: toBDDate(paymentDate),
    partyType: "Supplier",
    partyId: supplier._id,
    partyName: supplier.name || supplier.supplierName,
    businessType: supplier.businessType || "both",
    paymentCategory: "BalanceWithdraw",
    direction: "In",
    amount: parsedAmount,
    accountId: accountResult.accountId,
    accountName: accountResult.accountName,
    paymentTypeId: paymentTypeId || null,
    paymentTypeName: req.body.paymentTypeName || "Supplier Refund / Withdraw",
    note: note || (addedToDue > 0
      ? `৳${addedToDue} সাপ্লায়ারের পাওনায় যোগ (added to Supplier Due)`
      : "Supplier Balance Refund / জমার টাকা ফেরত"),
  }));

  return res.status(200).json(
    new apiResponse(200, "Supplier balance withdrawn successfully", {
      supplier,
      paymentRecord,
      fromAdvance,
      addedToDue,
    })
  );
});

// POST /api/v1/suppliers/transfer
// Moves advance (money the company holds with a supplier) from one supplier to another.
// Sender: advance goes down (like a withdraw, no cash) - Receiver: credited (like an advance add,
// no cash: settles what we owe them first, the rest becomes their advance).
export const transferSupplierBalance = asyncHandler(async (req, res) => {
  const { fromSupplierId, toSupplierId, amount, note, transferDate } = req.body;
  if (!fromSupplierId || !toSupplierId) {
    throw new apiError(400, "প্রেরক ও প্রাপক সাপ্লায়ার উভয়টি নির্বাচন করা আবশ্যক (Select both suppliers)");
  }
  if (String(fromSupplierId) === String(toSupplierId)) {
    throw new apiError(400, "একই সাপ্লায়ারের মধ্যে ট্রান্সফার সম্ভব নয়। (Choose a different receiver.)");
  }
  const parsedAmount = Math.round((Number(amount) || 0) * 100) / 100;
  if (!(parsedAmount > 0)) {
    throw new apiError(400, "সঠিক ট্রান্সফার পরিমাণ দিন (Amount must be greater than zero)");
  }

  const fromSupplier = await findVisible(req, Supplier, fromSupplierId);
  if (!fromSupplier) throw new apiError(404, "Source supplier not found or access denied");
  const toSupplier = await findVisible(req, Supplier, toSupplierId);
  if (!toSupplier) throw new apiError(404, "Destination supplier not found or access denied");
  // D5: a transfer never crosses warehouses
  const owner = await resolvePartyOwner(req, fromSupplier, "Supplier");
  if (String(toSupplier.warehouseId || "") !== String(owner.warehouseId)) {
    throw new apiError(
      400,
      "ভিন্ন গুদামের সাপ্লায়ারের মধ্যে ট্রান্সফার করা যাবে না। (Suppliers of different warehouses cannot transfer balance.)"
    );
  }
  if (fromSupplier.supplierType === "big_chick" || toSupplier.supplierType === "big_chick") {
    throw new apiError(400, "বড় মুরগি ক্রেতাের ব্যালেন্স এখান থেকে ট্রান্সফার করা যাবে না। (Big Chick suppliers are not supported here.)");
  }

  const fromAdvance = Number(fromSupplier.advanceBalance) || 0;
  if (fromAdvance + 0.005 < parsedAmount) {
    throw new apiError(
      400,
      `প্রেরক সাপ্লায়ার "${fromSupplier.name}" এর কাছে জমা (৳${fromAdvance}) কম। সর্বোচ্চ ৳${fromAdvance} ট্রান্সফার করা যাবে।`
    );
  }

  const transferCode = `STR${Date.now().toString().slice(-6)}`;
  const [pCode1, pCode2] = await generatePaymentCodes(2);
  const fromName = fromSupplier.name || fromSupplier.supplierName || "Supplier";
  const toName = toSupplier.name || toSupplier.supplierName || "Supplier";
  const base = { partyType: "Supplier", amount: parsedAmount, transferCode, paymentTypeName: "Internal Transfer", paymentDate: toBDDate(transferDate) };

  let outPayment;
  let inPayment;
  try {
    outPayment = await PartyPayment.create(withOwner(req, owner, {
      ...base,
      paymentCode: pCode1,
      partyId: fromSupplier._id,
      partyName: fromName,
      businessType: fromSupplier.businessType || "both",
      paymentCategory: "SupplierTransferOut",
      direction: "In", // sender holds less of our money (same ledger side as a withdraw)
      relatedPartyId: toSupplier._id,
      relatedPartyName: toName,
      note: note ? `${String(note).trim()} (Transferred to ${toName})` : `Transferred to ${toName}`,
    }));
    inPayment = await PartyPayment.create(withOwner(req, owner, {
      ...base,
      paymentCode: pCode2,
      partyId: toSupplier._id,
      partyName: toName,
      businessType: toSupplier.businessType || "both",
      paymentCategory: "SupplierTransferIn",
      direction: "Out", // receiver holds more of our money (same ledger side as an advance add)
      relatedPartyId: fromSupplier._id,
      relatedPartyName: fromName,
      note: note ? `${String(note).trim()} (Transferred from ${fromName})` : `Transferred from ${fromName}`,
    }));
  } catch (err) {
    if (outPayment?._id) await PartyPayment.findByIdAndDelete(outPayment._id);
    throw err;
  }

  // Balances move only after both ledger rows exist
  await debitSupplier(fromSupplier._id, parsedAmount);
  await creditSupplier(toSupplier._id, parsedAmount);

  return res.status(200).json(
    new apiResponse(200, "Supplier balance transferred successfully", {
      transferCode,
      outPayment,
      inPayment,
      fromSupplier: await Supplier.findById(fromSupplier._id),
      toSupplier: await Supplier.findById(toSupplier._id),
    })
  );
});

// GET /api/v1/suppliers/all-history
export const getAllSupplierHistory = asyncHandler(async (req, res) => {
  const { supplierId, type, startDate, endDate, search, businessType, supplierType, limit = 200 } = req.query;
  // Same business rule as every list / report (utils/businessFilterHelper.js); a locked user stays locked
  const histBiz = requestBusiness(req, businessType);

  // Big Chick suppliers (customer-like accounting) are labelled differently; ?supplierType=big_chick
  // narrows the feed to them, ?supplierType=regular hides them.
  const bigChickSupplierIds = new Set(
    (await Supplier.find({ supplierType: "big_chick" }).select("_id").lean()).map((x) => String(x._id))
  );
  // Big Chick Buyers have their own Buyer List / Sell List / ledger: never part of this feed
  const typeAllowed = (pid) => !bigChickSupplierIds.has(String(pid));

  const dateFilter = {};
  if (startDate) dateFilter.$gte = bdStartOfDay(startDate);
  if (endDate) dateFilter.$lte = bdEndOfDay(endDate);
  const hasDateFilter = Boolean(startDate || endDate);

  // 1. Fetch Purchases
  const scopeFilter = visibilityFilter(req, { warehouseId: req.query.warehouseId });
  const purQuery = {};
  if (supplierId && mongoose.Types.ObjectId.isValid(supplierId)) purQuery.supplierId = supplierId;
  if (hasDateFilter) purQuery.purchaseDate = dateFilter;
  if (search && search.trim()) {
    const sRegex = new RegExp(search.trim(), "i");
    purQuery.$or = [{ purchaseCode: sRegex }, { supplierName: sRegex }];
  }
  const finalPurQuery = andConditions(purQuery, await buildBusinessDocCondition(histBiz), scopeFilter);
  const purchases = await Purchase.find(finalPurQuery)
    .select("purchaseCode purchaseDate supplierId supplierName grandTotal paidAmount dueAmount paymentStatus businessType createdAt createdBy items.itemName items.quantity items.unitName")
    .lean();

  // 2. Fetch Party Payments
  const ppQuery = { partyType: "Supplier" };
  if (supplierId && mongoose.Types.ObjectId.isValid(supplierId)) ppQuery.partyId = supplierId;
  if (hasDateFilter) ppQuery.paymentDate = dateFilter;
  if (search && search.trim()) {
    const sRegex = new RegExp(search.trim(), "i");
    ppQuery.$or = [
      { paymentCode: sRegex },
      { partyName: sRegex },
      { note: sRegex },
      { referenceInvoiceNo: sRegex },
    ];
  }
  // Money Add / Withdraw / Transfer entries ignore the business toggle (warehouse + role only)
  const finalPpQuery = andConditions(ppQuery, partyPaymentBusinessCondition(histBiz), scopeFilter);
  const partyPayments = await PartyPayment.find(finalPpQuery).lean();

  const items = [];

  // Add Purchases
  for (const p of purchases) {
    if (!typeAllowed(p.supplierId)) continue;
    items.push({
      _id: p._id,
      date: p.purchaseDate || p.createdAt,
      createdAt: p.createdAt || null, // Created at
      createdById: p.createdBy || null, // -> createdBy (name) before the response
      type: "Purchase",
      categoryText: "Purchase Invoice",
      code: p.purchaseCode,
      partyName: p.supplierName,
      partyId: p.supplierId,
      description: `ক্রয় চালান (${p.purchaseCode}) - ${p.paymentStatus || "Due"}`,
      method: p.paidAmount > 0 ? "Paid / Partial" : "Due Bill",
      debit: 0,
      credit: Number(p.grandTotal) || 0,
      amount: Number(p.grandTotal) || 0,
      paidAmount: Number(p.paidAmount) || 0,
      dueAmount: Number(p.dueAmount) || 0,
      note: `Total ৳${p.grandTotal}, Paid ৳${p.paidAmount}, Due ৳${p.dueAmount}`,
    });
  }

  // Add Party Payments (with Edit / Delete / memo-link flags)
  const paymentLinks = await findPaymentLinks(partyPayments);
  for (const pp of partyPayments) {
    if (!typeAllowed(pp.partyId)) continue;
    let typeLabel = "Due Payment";
    let categoryText = "Supplier Payment";
    let desc = `মহাজনকে পরিশোধ (${pp.paymentTypeName || "Cash"})`;
    let isDebit = true;
    const isBcSupplier = bigChickSupplierIds.has(String(pp.partyId));

    if (isBcSupplier) {
      // Each Add / Withdraw is its own voucher row with its own print button on the page
      if (pp.direction === "Out") {
        typeLabel = "Supplier Withdraw";
        categoryText = "Big Chick Buyer";
        desc = `বড় মুরগি ক্রেতা টাকা উত্তোলন (${pp.accountName || pp.paymentTypeName || "Cash"})`;
      } else {
        typeLabel = "Supplier Deposit";
        categoryText = "Big Chick Buyer";
        desc = `বড় মুরগি ক্রেতা টাকা জমা / বাকি আদায় (${pp.accountName || pp.paymentTypeName || "Cash"})`;
        isDebit = false;
      }
    } else if (pp.paymentCategory === "BalanceAdd") {
      typeLabel = "Advance Add";
      categoryText = "Advance";
      desc = `কোম্পানিকে অগ্রিম জমা (${pp.accountName || "Account"})`;
    } else if (pp.paymentCategory === "BalanceWithdraw") {
      typeLabel = "Balance Withdraw";
      categoryText = "Refund Received";
      desc = `কোম্পানি থেকে টাকা ফেরত (${pp.accountName || "Account"})`;
      isDebit = false;
    } else if (pp.paymentCategory === "ReturnDuePayment") {
      typeLabel = "Return Adjustment";
      categoryText = "Return Due";
      desc = `ফেরত দেনা সমন্বয় (${pp.accountName || "Account"})`;
    } else if (pp.paymentCategory === "SupplierTransferIn") {
      typeLabel = "Transfer In";
      categoryText = "Transfer";
      desc = `ব্যালেন্স ট্রান্সফার গ্রহণ (${pp.relatedPartyName || "Supplier"})`;
    } else if (pp.paymentCategory === "SupplierTransferOut") {
      typeLabel = "Transfer Out";
      categoryText = "Transfer";
      desc = `ব্যালেন্স ট্রান্সফার প্রদান (${pp.relatedPartyName || "Supplier"})`;
      isDebit = false;
    }

    items.push({
      ...describePayment(pp, paymentLinks),
      source: "PartyPayment",
      sourceId: pp._id,
      adminId: pp.adminId || null, // company -> its memo header on print
      accountId: pp.accountId || null,
      paymentTypeId: pp.paymentTypeId || null,
      referenceInvoiceNo: pp.referenceInvoiceNo || "",
      relatedPartyName: pp.relatedPartyName || "",
      transferCode: pp.transferCode || "",
      _id: pp._id,
      date: pp.paymentDate || pp.createdAt,
      createdAt: pp.createdAt || null, // Created at
      createdById: pp.createdBy || null, // -> createdBy (name) before the response
      type: typeLabel,
      categoryText,
      code: pp.paymentCode,
      partyName: pp.partyName,
      partyId: pp.partyId,
      description: desc,
      method: pp.paymentTypeName || pp.accountName || "Cash",
      debit: isDebit ? Number(pp.amount) || 0 : 0,
      credit: isDebit ? 0 : Number(pp.amount) || 0,
      amount: Number(pp.amount) || 0,
      note: pp.note || "",
      direction: pp.direction,
      paymentCategory: pp.paymentCategory,
      accountName: pp.accountName || "",
      paymentTypeName: pp.paymentTypeName || "",
      printable: true,
      isBigChickSupplier: isBcSupplier,
    });
  }

  // Big Chick lines taken by Big Chick suppliers (one row per line, supplier owes us the line total)
  // Big Chick Buyer lines are not part of All Supplier History (kept separate - Sell List shows them)
  const includeBigChickBuyerLines = false;
  if (includeBigChickBuyerLines) {
    const bcQuery = { "rows.supplierId": { $ne: null } };
    if (supplierId && mongoose.Types.ObjectId.isValid(supplierId)) bcQuery["rows.supplierId"] = new mongoose.Types.ObjectId(String(supplierId));
    if (hasDateFilter) bcQuery.bigChickDate = dateFilter;
    const finalBcQuery = andConditions(bcQuery, bigChickBusinessCondition(histBiz), scopeFilter);
    const bcDocs = await BigChick.find(finalBcQuery).lean();
    const sRegex = search && search.trim() ? new RegExp(escapeRegex(search.trim()), "i") : null;
    for (const bc of bcDocs) {
      (bc.rows || []).forEach((r, idx) => {
        if (!r.supplierId) return;
        if (supplierId && String(r.supplierId) !== String(supplierId)) return;
        const amt = rowBuyerTotal(r);
        if (amt <= 0) return;
        if (sRegex && ![bc.bigChickCode, r.supplierName, bc.customerName, r.description, r.note].some((v) => sRegex.test(String(v || "")))) return;
        items.push({
          _id: `${bc._id}-${idx}`,
          sourceId: bc._id,
          date: r.sellDate || bc.bigChickDate,
          type: "Big Chick",
          categoryText: "Big Chick",
          code: bc.bigChickCode,
          partyName: r.supplierName,
          partyId: r.supplierId,
          customerName: bc.customerName,
          description: `বড় মুরগি — ${bc.customerName || ""}${r.description ? ` — ${r.description}` : ""} (${r.pieces || 0} পিস${r.weightKg ? `, ${r.weightKg} কেজি` : ""} × ৳${rowBuyerRate(r)})`,
          method: "Big Chick",
          debit: amt,
          credit: 0,
          amount: amt,
          note: r.note || bc.note || "",
          isBigChickSupplier: true,
        });
      });
    }
  }

  // Add Purchase Returns (debit to supplier) so this feed matches the per-supplier ledger
  const prQuery = { returnStatus: { $in: ["Return", "Returned"] } };
  if (supplierId && mongoose.Types.ObjectId.isValid(supplierId)) prQuery.supplierId = supplierId;
  if (hasDateFilter) prQuery.returnDate = dateFilter;
  if (search && search.trim()) {
    const sRegex = new RegExp(search.trim(), "i");
    prQuery.$or = [{ returnCode: sRegex }, { supplierName: sRegex }];
  }
  const finalPrQuery = andConditions(prQuery, await buildBusinessDocCondition(histBiz), scopeFilter);
  const purchaseReturnDocs = await PurchaseReturn.find(finalPrQuery)
    .select("returnCode returnDate createdAt createdBy supplierId supplierName grandTotal")
    .lean();
  for (const r of purchaseReturnDocs) {
    if (!typeAllowed(r.supplierId)) continue;
    const total = Number(r.grandTotal) || 0;
    if (total <= 0) continue;
    items.push({
      _id: r._id,
      date: r.returnDate || r.createdAt,
      createdAt: r.createdAt || null, // Created at
      createdById: r.createdBy || null, // -> createdBy (name) before the response
      type: "Purchase Return",
      categoryText: "Return",
      code: r.returnCode,
      partyName: r.supplierName,
      partyId: r.supplierId,
      description: `ক্রয় ফেরত (${r.returnCode})`,
      method: "Return Debit",
      debit: total,
      credit: 0,
      amount: total,
      note: `Return total ৳${total}`,
    });
  }

  let filtered = items;
  if (type && type !== "all" && type !== "All") {
    filtered = items.filter(
      (i) => i.type.toLowerCase() === type.toLowerCase() || i.categoryText.toLowerCase() === type.toLowerCase()
    );
  }

  filtered.sort((a, b) => new Date(b.date) - new Date(a.date));

  const totalPurchases = items.filter((i) => i.type === "Purchase").reduce((sum, i) => sum + i.amount, 0);
  const totalPaid = items
    .filter((i) => i.type === "Due Payment" || i.type === "Advance Add")
    .reduce((sum, i) => sum + i.amount, 0);
  const totalWithdrawn = items.filter((i) => i.type === "Balance Withdraw").reduce((sum, i) => sum + i.amount, 0);
  const totalBigChick = items.filter((i) => i.type === "Big Chick").reduce((sum, i) => sum + i.amount, 0);
  const totalSupplierWithdraw = items.filter((i) => i.type === "Supplier Withdraw").reduce((sum, i) => sum + i.amount, 0);
  const totalSupplierDeposit = items.filter((i) => i.type === "Supplier Deposit").reduce((sum, i) => sum + i.amount, 0);

  return res.status(200).json(
    new apiResponse(200, "All supplier transaction history fetched successfully", {
      stats: {
        totalPurchases,
        totalPaid,
        totalWithdrawn,
        totalBigChick,
        totalSupplierWithdraw,
        totalSupplierDeposit,
        totalTransactions: filtered.length,
      },
      // Created by (name) + Created at on every row
      history: await attachCreatorNames(filtered.slice(0, Number(limit) || 200)),
    })
  );
});

// POST /api/v1/suppliers/import
export const importSuppliers = asyncHandler(async (req, res) => {
  const { suppliers } = req.body;
  if (!Array.isArray(suppliers) || suppliers.length === 0) {
    throw new apiError(400, "Suppliers array is required for bulk import");
  }

  if (suppliers.length > 500) {
    throw new apiError(400, "Maximum batch size for import is 500 suppliers");
  }

  const importedList = [];
  const errors = [];

  // D2: imported suppliers belong to ONE chosen warehouse (Manager: their own)
  const owner = await resolveOwner(req, req.body.warehouseId);
  for (let i = 0; i < suppliers.length; i++) {
    const row = suppliers[i];
    const name = row.name || row.supplierName || row["Supplier Name"] || row["Name"] || row["মহাজনের নাম"];
    if (!name || !name.trim()) {
      errors.push(`Row ${i + 1}: Supplier Name is required`);
      continue;
    }

    let supplierCode = row.supplierCode || row["Supplier Code"] || row["Supplier ID"] || row["সাপ্লায়ার আইডি"];
    if (!supplierCode || !supplierCode.trim()) {
      supplierCode = await generateSupplierCode();
    } else {
      const exists = await Supplier.findOne({ supplierCode: supplierCode.trim() });
      if (exists) {
        supplierCode = await generateSupplierCode();
      }
    }

    const businessType = req.businessLocked ? req.businessType : row.businessType || row["Business Type"] || row["Business Scope"] || row["BusinessType"] || row["BusinessScope"] || (req.businessType !== "all" ? req.businessType : "poultry");
    const openingBalance = Number(row.openingBalance || row.previousDue || row["Previous Due"] || row["Previous Balance"] || row["Opening Balance"] || row["পূর্বের বকেয়া"] || 0);

    try {
      const created = await Supplier.create(withOwner(req, owner, {
        supplierCode: supplierCode.trim(),
        name: name.trim(),
        supplierName: name.trim(),
        mobile: row.mobile || row["Mobile"] || row["Phone"] || "",
        phone: row.phone || row["Alternative Phone"] || row["Phone"] || "",
        email: row.email || row["Email"] || "",
        gstNumber: row.gstNumber || row["GST Number"] || "",
        taxNumber: row.taxNumber || row["TAX Number"] || "",
        country: row.country || row["Country Name"] || row["Country"] || "Bangladesh",
        state: row.state || row["State Name"] || row["State"] || "Dhaka",
        city: row.city || row["City"] || row["Upazila"] || "",
        postcode: row.postcode || row["Postcode"] || "",
        address: row.address || row["Address"] || "",
        businessType: ["poultry", "medicine", "both"].includes(businessType) ? businessType : "poultry",
        openingBalance,
        status: "Active",
      }));
      importedList.push(created);
    } catch (err) {
      errors.push(`Row ${i + 1}: ${err.message}`);
    }
  }

  return res.status(200).json(
    new apiResponse(200, `Successfully imported ${importedList.length} suppliers (${errors.length} failed)`, {
      importedCount: importedList.length,
      failedCount: errors.length,
      errors: errors.slice(0, 20),
    })
  );
});
