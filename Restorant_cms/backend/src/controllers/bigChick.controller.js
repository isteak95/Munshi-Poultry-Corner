import mongoose from "mongoose";
import { BigChick } from "../models/bigChick.model.js";
import { Customer } from "../models/customer.model.js";
import { Supplier } from "../models/supplier.model.js";
import { apiError } from "../utils/apiError.js";
import { apiResponse } from "../utils/apiResponse.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { applySupplierCredit, reconcileSupplierWithPurchases } from "../utils/reconcileHelper.js";
import { rebuildCustomerBalance, rebuildCustomerBalances } from "../utils/customerLedger.js";
import { scoped, visibilityFilter, findVisible, resolveOwner, withOwner, assertPartyWarehouse, assertOwned } from "../utils/access.js";
import { toBDDate, toBDDateKeepTime, bdStartOfDay, bdEndOfDay } from "../utils/bdTime.js";
import { logDeletion } from "../utils/trashHelper.js";
import { logEdit, editSnapshot } from "../utils/editHelper.js";
import { buildSupplierLedgerEntriesBatch, generatePaymentCode } from "./supplier.controller.js";
import { PartyPayment } from "../models/partyPayment.model.js";
import {
  recordAccountTransaction,
  reverseAccountTransaction,
} from "../utils/accountBalanceHelper.js";
import { debitSupplier } from "../utils/partyTxnEngine.js";
import { requestBusiness, bigChickBusinessCondition } from "../utils/businessFilterHelper.js";
import {
  rowBuyerTotal,
  rowBuyerRate,
  rowRateProfit,
  hasSeparateRate,
  rowCustomerDeduction,
  rowBuyerDeduction,
} from "../utils/bigChickRates.js";
/**
 * Big Chick (বড় মুরগি জমা) — DUAL ACCOUNTING
 *
 *  Customer side (unchanged): the customer hands grown birds to the shop, the voucher total is
 *  CREDITED to the customer (opening -> oldest open memos -> advance). No cashbox, no stock.
 *
 *  Supplier side (new): every row names the Big Chick Buyer who takes those birds. The row total
 *  is DEBITED to that supplier (what the supplier owes us grows). In the Supplier model's sign
 *  (+ = we owe them) that is applySupplierCredit(): our payable to them shrinks first, the rest
 *  becomes advanceBalance (= the supplier owes us). The exact split is stored in `supplierApplied`
 *  so edit / delete reverse it precisely.
 */

const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const num = (v) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : 0;
};
const escapeRegex = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// ONE visibility rule (utils/access.js); lists pass the optional Admin / Super Admin warehouse filter
const withScope = (req, query, warehouseId = null) => scoped(req, query, { warehouseId });
const netBalance = (c) =>
  r2((Number(c.openingBalance) || 0) + (Number(c.salesDue) || 0) - (Number(c.advanceBalance) || 0));
const isValidId = (v) => v && mongoose.Types.ObjectId.isValid(String(v));

// ── Code: BC0001, BC0002 ... ────────────────────────────────────────────────
export const generateBigChickCode = async () => {
  const docs = await BigChick.find({ bigChickCode: /^BC\d+$/i }, { bigChickCode: 1 }).lean();
  let max = 0;
  for (const d of docs) {
    const m = d.bigChickCode.match(/\d+$/);
    if (m) max = Math.max(max, parseInt(m[0], 10));
  }
  return `BC${String(max + 1).padStart(4, "0")}`;
};

// Row math: (KG if given, otherwise pieces) x rate - optional charge
const normalizeRows = (rawRows, { requireSupplier = true } = {}) => {
  if (!Array.isArray(rawRows) || rawRows.length === 0) {
    throw new apiError(400, "At least one Big Chick row is required");
  }

  const rows = [];

  for (const [i, r] of rawRows.entries()) {
    const pieces = num(r.pieces);
    const weightKg = num(r.weightKg);
    const rate = num(r.rate);
    const charge = num(r.charge);

    const separateRate =
      r.separateRate === true || r.separateRate === "true";

    // Separate Rate ON: use independent deductions.
    // Separate Rate OFF: keep old charge behavior.
    const customerDeduction = separateRate
      ? num(r.customerDeduction ?? r.charge)
      : charge;

    const buyerDeduction = separateRate
      ? num(r.buyerDeduction ?? r.charge)
      : charge;

    const description = String(r.description || "").trim();
    const note = String(r.note || "").trim();

    const supplierId = isValidId(r.supplierId)
      ? String(r.supplierId)
      : null;

    const isBlank =
      !description &&
      !pieces &&
      !weightKg &&
      !rate &&
      !charge &&
      !customerDeduction &&
      !buyerDeduction &&
      !note &&
      !supplierId;

    if (isBlank) continue;

    if (!pieces && !weightKg) {
      throw new apiError(400, `Row ${i + 1}: enter Pieces or Weight (KG)`);
    }

    if (!rate) {
      throw new apiError(400, `Row ${i + 1}: Rate must be greater than 0`);
    }

    if (requireSupplier && !supplierId) {
      throw new apiError(
        400,
        `Row ${i + 1}: বড় মুরগি ক্রেতা নির্বাচন করুন (Big Chick Buyer is required)`
      );
    }

    const qty = weightKg > 0 ? weightKg : pieces;

    // Customer side total
    const total = r2(
      r2(qty * rate) - customerDeduction
    );

    if (total <= 0) {
      throw new apiError(
        400,
        `Row ${i + 1}: customer row total must be greater than 0`
      );
    }

    let buyerRate = 0;
    let buyerTotal = total;

    if (separateRate) {
      buyerRate = num(r.buyerRate);

      if (!buyerRate) {
        throw new apiError(
          400,
          `Row ${i + 1}: ক্রেতার রেট দিন (Buyer rate must be greater than 0)`
        );
      }

      // Buyer side total uses only buyer deduction
      buyerTotal = r2(
        r2(qty * buyerRate) - buyerDeduction
      );

      if (buyerTotal <= 0) {
        throw new apiError(
          400,
          `Row ${i + 1}: buyer total must be greater than 0`
        );
      }
    }

    rows.push({
      description,
      pieces,
      weightKg,
      rate,

      // Old field kept for backward compatibility
      charge,

      // New independent deduction fields
      customerDeduction,
      buyerDeduction,

      // Customer credit
      total,

      separateRate,
      buyerRate,

      // Buyer debit
      buyerTotal,

      note,
      supplierId,
      sellDate: r.sellDate ? toBDDate(r.sellDate) : null,
    });
  }

  if (rows.length === 0) {
    throw new apiError(400, "At least one Big Chick row is required");
  }

  return rows;
};


const totalsOf = (rows) => ({
  totalPieces: r2(rows.reduce((s, r) => s + r.pieces, 0)),
  totalKg: r2(rows.reduce((s, r) => s + r.weightKg, 0)),
  grandTotal: r2(rows.reduce((s, r) => s + r.total, 0)),
});

// The voucher's warehouse (Manager: own, Super Admin: must choose) decides its company
const resolveWarehouse = (req, warehouseId) => resolveOwner(req, warehouseId);

// The voucher's customer: visible to the user AND of the voucher's warehouse (D3)
const findCustomerScoped = async (req, customerId, owner) => {
  if (!customerId || !mongoose.Types.ObjectId.isValid(customerId)) throw new apiError(400, "Valid Customer is required");
  const customer = await findVisible(req, Customer, customerId);
  if (!customer) throw new apiError(404, "Customer not found");
  assertPartyWarehouse(customer, owner, "Customer");
  return customer;
};

// Resolves (and validates) every Big Chick Buyer used on the rows; fills supplierName / code.
// Every buyer must belong to the voucher's warehouse (D3).
const resolveRowSuppliers = async (req, rows, owner) => {
  const ids = [...new Set(rows.map((r) => r.supplierId).filter(Boolean).map(String))];
  if (!ids.length) return new Map();
  const suppliers = await Supplier.find(scoped(req, { _id: { $in: ids } }))
    .select("name supplierName supplierCode supplierType status warehouseId")
    .lean();
  const map = new Map(suppliers.map((s) => [String(s._id), s]));
  for (const id of ids) {
    const s = map.get(id);
    if (!s) throw new apiError(404, "Big Chick Buyer not found");
    if (s.supplierType !== "big_chick") {
      throw new apiError(400, `${s.name || s.supplierName} বড় মুরগি ক্রেতা নয় (is not a Big Chick Buyer)`);
    }
    assertPartyWarehouse(s, owner, "Big Chick Buyer");
  }
  for (const r of rows) {
    if (!r.supplierId) continue;
    const s = map.get(String(r.supplierId));
    r.supplierName = s.name || s.supplierName || "";
    r.supplierCode = s.supplierCode || "";
  }
  return map;
};

// Debit each supplier with the sum of its rows. Returns the exact split per supplier.
const debitSuppliers = async (rows) => {
  const totals = new Map();
  for (const r of rows) {
    if (!r.supplierId) continue;
    totals.set(String(r.supplierId), r2((totals.get(String(r.supplierId)) || 0) + rowBuyerTotal(r)));
  }
  const applied = [];
  for (const [supplierId, amount] of totals) {
    const supplier = await Supplier.findById(supplierId);
    if (!supplier) throw new apiError(404, "Big Chick Buyer not found");
    const op0 = Number(supplier.openingBalance) || 0;
    const pd0 = Number(supplier.purchaseDue) || 0;
    const adv0 = Number(supplier.advanceBalance) || 0;
    applySupplierCredit(supplier, amount);
    applied.push({
      supplierId: supplier._id,
      amount,
      fromOpening: r2(op0 - (Number(supplier.openingBalance) || 0)),
      fromPurchaseDue: r2(pd0 - (Number(supplier.purchaseDue) || 0)),
      toAdvance: r2((Number(supplier.advanceBalance) || 0) - adv0),
    });
    await supplier.save();
    await reconcileSupplierWithPurchases(supplier._id);
  }
  return applied;
};

// Exact reverse of debitSuppliers(). If part of the advance was already consumed (the supplier paid
// us meanwhile), that part becomes what we owe the supplier (opening payable).
const reverseSupplierDebits = async (applied = []) => {
  for (const a of applied || []) {
    if (!a?.supplierId) continue;
    const supplier = await Supplier.findById(a.supplierId);
    if (!supplier) continue;
    supplier.openingBalance = r2((Number(supplier.openingBalance) || 0) + (Number(a.fromOpening) || 0));
    supplier.purchaseDue = r2((Number(supplier.purchaseDue) || 0) + (Number(a.fromPurchaseDue) || 0));
    const adv = Number(supplier.advanceBalance) || 0;
    const take = Math.min(adv, Number(a.toAdvance) || 0);
    supplier.advanceBalance = r2(adv - take);
    const rest = r2((Number(a.toAdvance) || 0) - take);
    if (rest > 0) supplier.openingBalance = r2((Number(supplier.openingBalance) || 0) + rest);
    await supplier.save();
    await reconcileSupplierWithPurchases(supplier._id);
  }
};

const plainApplied = (list) => (list || []).map((a) => (a?.toObject ? a.toObject() : a));
const supplierIdsOf = (rows) => [...new Set(rows.map((r) => r.supplierId).filter(Boolean).map(String))];

const asApiError = (err) =>
  err instanceof apiError ? err : new apiError(err?.statusCode || 500, err?.message || "Big Chick operation failed");

// GET /api/v1/big-chick/next-code
export const getNextBigChickCode = asyncHandler(async (req, res) => {
  return res.status(200).json(new apiResponse(200, "Next code", { bigChickCode: await generateBigChickCode() }));
});

// GET /api/v1/big-chick   (search / warehouse / customer / supplier / date range / sort + summary)
export const getAllBigChick = asyncHandler(async (req, res) => {
  const { search, warehouseId, customerId, supplierId, startDate, endDate, sort = "newest", businessType } = req.query;
  const query = {};

  if (customerId && mongoose.Types.ObjectId.isValid(customerId)) query.customerId = customerId;
  if (supplierId && mongoose.Types.ObjectId.isValid(supplierId)) query["rows.supplierId"] = new mongoose.Types.ObjectId(String(supplierId));
  // Big Chick is a poultry-only module: shown under Poultry / All Business, empty under Medicine
  Object.assign(query, bigChickBusinessCondition(requestBusiness(req, businessType)) || {});
  if (startDate || endDate) {
    query.bigChickDate = {};
    if (startDate) query.bigChickDate.$gte = bdStartOfDay(startDate);
    if (endDate) query.bigChickDate.$lte = bdEndOfDay(endDate);
  }
  if (search && String(search).trim()) {
    const rx = new RegExp(escapeRegex(String(search).trim()), "i");
    query.$or = [
      { bigChickCode: rx },
      { customerName: rx },
      { customerMobile: rx },
      { note: rx },
      { "rows.description": rx },
      { "rows.note": rx },
      { "rows.supplierName": rx },
    ];
  }

  const sortMap = {
    newest: { bigChickDate: -1, createdAt: -1 },
    oldest: { bigChickDate: 1, createdAt: 1 },
    amountHigh: { grandTotal: -1 },
    amountLow: { grandTotal: 1 },
    customer: { customerName: 1, bigChickDate: -1 },
    code: { bigChickCode: -1 },
  };

  const records = await BigChick.find(withScope(req, query, warehouseId))
    .populate("createdBy", "name username email roleName")
    .sort(sortMap[sort] || sortMap.newest)
    .lean();

  const summary = {
    totalEntries: records.length,
    totalPieces: r2(records.reduce((s, r) => s + (Number(r.totalPieces) || 0), 0)),
    totalKg: r2(records.reduce((s, r) => s + (Number(r.totalKg) || 0), 0)),
    totalAmount: r2(records.reduce((s, r) => s + (Number(r.grandTotal) || 0), 0)),
  };

  return res.status(200).json(new apiResponse(200, "Big Chick records fetched", { records, summary }));
});

/**
 * GET /api/v1/big-chick/lines  — "All Big Chick Purchase List"
 * One row per Big Chick line, showing which supplier took it, with Paid / Partial / Unpaid status.
 * Status = the supplier's money paid in (and any opening credit) allocated FIFO, oldest first, over
 * everything the supplier owes (opening due, Big Chick lines, cash withdrawals) — the same ledger the
 * supplier's "View Full Account" shows.
 */
export const getBigChickLines = asyncHandler(async (req, res) => {
  const { search, warehouseId, customerId, supplierId, status, startDate, endDate, sort = "newest", businessType } = req.query;
  const query = { "rows.supplierId": { $ne: null }, ...(bigChickBusinessCondition(requestBusiness(req, businessType)) || {}) };
  if (isValidId(customerId)) query.customerId = customerId;
  if (isValidId(supplierId)) query["rows.supplierId"] = new mongoose.Types.ObjectId(String(supplierId));

  const docs = await BigChick.find(withScope(req, query, warehouseId)).sort({ bigChickDate: 1, createdAt: 1 }).lean();

  // Paid / Partial / Unpaid per line (FIFO over each supplier's ledger, customer-like sign)
  const ids = [...new Set(docs.flatMap((d) => (d.rows || []).map((r) => (r.supplierId ? String(r.supplierId) : null))).filter(Boolean))];
  const suppliers = ids.length ? await Supplier.find({ _id: { $in: ids } }).lean() : [];
  const entriesMap = await buildSupplierLedgerEntriesBatch(suppliers, visibilityFilter(req));
  // Paid per line, per buyer (customer-like sign: + = the buyer owes us):
  //   1. a memo-wise payment (Sell List "Pay") goes to ITS line first; whatever is above that line's
  //      total flows into the buyer's pool,
  //   2. every other payment (and any opening advance) is applied oldest-first over what is still open.
  const paidByLine = new Map(); // `${bigChickId}-${lineNo}` -> paid (total)
  const memoPaidByLine = new Map(); // part of it paid memo-wise
  for (const sup of suppliers) {
    const entries = (entriesMap.get(String(sup._id)) || [])
      .map((e, seq) => ({ ...e, view: -(Number(e.rawAmount) || 0), seq }))
      .sort((a, b) => new Date(a.date) - new Date(b.date) || a.seq - b.seq);
    const opening = -r2(sup.initialOpeningBalance ?? sup.openingBalance ?? 0); // + = they owed us
    const keyOf = (ref) => `${ref.bigChickId}-${ref.line}`;

    const lineTotal = new Map();
    for (const e of entries) if (e.view > 0 && e.bigChick) lineTotal.set(keyOf(e.bigChick), e.view);

    let pool = opening < 0 ? -opening : 0;
    const memo = new Map();
    for (const e of entries) {
      if (e.view >= 0) continue;
      const amt = -e.view;
      const key = e.bigChickTarget ? keyOf(e.bigChickTarget) : null;
      if (key && lineTotal.has(key)) {
        const room = Math.max(0, r2(lineTotal.get(key) - (memo.get(key) || 0)));
        const use = Math.min(room, amt);
        if (use > 0) memo.set(key, r2((memo.get(key) || 0) + use));
        pool = r2(pool + (amt - use));
      } else {
        pool = r2(pool + amt);
      }
    }
    if (opening > 0) pool = r2(Math.max(0, pool - opening)); // opening due is settled first

    for (const e of entries) {
      if (e.view <= 0) continue;
      const key = e.bigChick ? keyOf(e.bigChick) : null;
      const already = key ? memo.get(key) || 0 : 0;
      const pay = Math.min(pool, Math.max(0, r2(e.view - already)));
      pool = r2(pool - pay);
      if (key) {
        paidByLine.set(key, r2(already + pay));
        if (already > 0) memoPaidByLine.set(key, already);
      }
    }
  }

  const rx = search && String(search).trim() ? new RegExp(escapeRegex(String(search).trim()), "i") : null;
  const from = startDate ? bdStartOfDay(startDate) : null;
  const to = endDate ? bdEndOfDay(endDate) : null;
  let lines = [];
  for (const d of docs) {
    (d.rows || []).forEach((r, idx) => {
      if (!r.supplierId) return;
      if (isValidId(supplierId) && String(r.supplierId) !== String(supplierId)) return;
      const sellDate = r.sellDate || d.bigChickDate;
      if (from && new Date(sellDate) < from) return;
      if (to && new Date(sellDate) > to) return;
      if (rx && ![d.bigChickCode, d.customerName, d.customerMobile, r.supplierName, r.supplierCode, r.description, r.note].some((v) => rx.test(String(v || "")))) return;
      const total = rowBuyerTotal(r); // what the buyer is charged for this line
      const paid = r2(Math.min(total, paidByLine.get(`${d._id}-${idx + 1}`) || 0));
      const due = r2(total - paid);
      const lineStatus = due <= 0.005 ? "Paid" : paid > 0 ? "Partial" : "Unpaid";
      lines.push({
        _id: `${d._id}-${idx}`,
        bigChickId: d._id,
        bigChickCode: d.bigChickCode,
        bigChickDate: d.bigChickDate,
        memoCreatedAt: d.createdAt,
        line: idx + 1,
        sellDate,
        customerId: d.customerId,
        customerName: d.customerName,
        customerMobile: d.customerMobile,
        supplierId: r.supplierId,
        supplierName: r.supplierName,
        supplierCode: r.supplierCode,
        warehouseId: d.warehouseId, // the line is paid only into a cashbox of this warehouse
        adminId: d.adminId,
        warehouseName: d.warehouseName,
        description: r.description,
        pieces: r.pieces,
        weightKg: r.weightKg,
        rate: rowBuyerRate(r), // the rate the buyer pays
        customerRate: r.rate,
        buyerRate: rowBuyerRate(r),
        separateRate: hasSeparateRate(r),
        customerTotal: r2(r.total),
        rateProfit: rowRateProfit(r),
        charge: r.charge,
        customerDeduction: rowCustomerDeduction(r),
        buyerDeduction: rowBuyerDeduction(r),
        total,
        paidAmount: paid,
        memoPaidAmount: r2(memoPaidByLine.get(`${d._id}-${idx + 1}`) || 0),
        dueAmount: due,
        paymentStatus: lineStatus,
        note: r.note || "",
      });
    });
  }
  if (status && status !== "all") lines = lines.filter((l) => l.paymentStatus.toLowerCase() === String(status).toLowerCase());

  const sorters = {
    newest: (a, b) => new Date(b.sellDate) - new Date(a.sellDate) || String(b.bigChickCode).localeCompare(String(a.bigChickCode)),
    oldest: (a, b) => new Date(a.sellDate) - new Date(b.sellDate),
    supplier: (a, b) => String(a.supplierName).localeCompare(String(b.supplierName)) || new Date(b.sellDate) - new Date(a.sellDate),
    amountHigh: (a, b) => b.total - a.total,
    dueHigh: (a, b) => b.dueAmount - a.dueAmount,
  };
  lines.sort(sorters[sort] || sorters.newest);

  const summary = {
    totalLines: lines.length,
    totalPieces: r2(lines.reduce((s, l) => s + (Number(l.pieces) || 0), 0)),
    totalKg: r2(lines.reduce((s, l) => s + (Number(l.weightKg) || 0), 0)),
    totalAmount: r2(lines.reduce((s, l) => s + l.total, 0)),
    totalPaid: r2(lines.reduce((s, l) => s + l.paidAmount, 0)),
    totalDue: r2(lines.reduce((s, l) => s + l.dueAmount, 0)),
    paidCount: lines.filter((l) => l.paymentStatus === "Paid").length,
    partialCount: lines.filter((l) => l.paymentStatus === "Partial").length,
    unpaidCount: lines.filter((l) => l.paymentStatus === "Unpaid").length,
  };

  return res.status(200).json(new apiResponse(200, "Big Chick purchase lines fetched", { lines, summary }));
});

// POST /api/v1/big-chick/lines/pay  { bigChickId, line, amount, accountId, paymentTypeId, paymentTypeName, paymentDate, note }
// Memo-wise payment: the buyer pays one Sell List line. Cash comes into the chosen cashbox and the
// buyer owes less (same effect as a buyer deposit). The payment is tagged with the memo + line, so
// the Sell List applies it to that line first; anything above the line's due flows oldest-first.
// It is a normal buyer payment afterwards (ledger row, Edit / Delete through the payment engine).
export const payBigChickLine = asyncHandler(async (req, res) => {
  const { bigChickId, line, amount, accountId, paymentTypeId, paymentTypeName = "Cash", paymentDate, note = "" } = req.body;
  if (!isValidId(bigChickId)) throw new apiError(400, "Valid Big Chick memo is required");
  const lineNo = parseInt(line, 10);
  if (!(lineNo >= 1)) throw new apiError(400, "Valid memo line is required");
  const amt = r2(amount);
  if (!(amt > 0)) throw new apiError(400, "পরিমাণ ০ এর বেশি হতে হবে (Amount must be greater than zero)");

  const doc = await BigChick.findOne(withScope(req, { _id: bigChickId }));
  if (!doc) throw new apiError(404, "Big Chick memo not found");
  assertOwned(doc, "Big Chick memo");
  const row = (doc.rows || [])[lineNo - 1];
  if (!row || !row.supplierId) throw new apiError(400, "এই লাইনে কোনো বড় মুরগি ক্রেতা নেই (This line has no Big Chick Buyer)");
  const buyer = await Supplier.findById(row.supplierId);
  if (!buyer || buyer.supplierType !== "big_chick") throw new apiError(400, "Big Chick Buyer not found");

  // 1. cash into the cashbox (the memo's warehouse cashbox when none is chosen)
  const cash = await recordAccountTransaction({
    req,
    accountId,
    amount: amt,
    direction: "In",
    warehouseId: doc.warehouseId || null,
  });

  // 2. the payment entry (tagged with memo + line)
  let payment;
  try {
    payment = await PartyPayment.create(withOwner(req, { adminId: doc.adminId, warehouseId: doc.warehouseId, warehouseName: doc.warehouseName }, {
      paymentCode: await generatePaymentCode(),
      paymentDate: toBDDate(paymentDate),
      partyType: "Supplier",
      partyId: buyer._id,
      partyName: buyer.name || buyer.supplierName,
      businessType: "poultry", // Big Chick = poultry module
      paymentCategory: "BalanceWithdraw", // buyer pays us (same as a Big Chick Buyer deposit)
      direction: "In",
      amount: amt,
      paymentTypeId: isValidId(paymentTypeId) ? paymentTypeId : null,
      paymentTypeName: paymentTypeName || "Cash",
      accountId: cash.accountId,
      accountName: cash.accountName,
      referenceInvoiceNo: doc.bigChickCode,
      bigChickId: doc._id,
      bigChickLine: lineNo,
      note: String(note || "").trim() || `Memo-wise payment: ${doc.bigChickCode} line ${lineNo}`,
    }));
  } catch (err) {
    if (cash.accountId) await reverseAccountTransaction({ req, accountId: cash.accountId, amount: amt, direction: "In" });
    throw err;
  }

  // 3. the buyer owes less
  await debitSupplier(buyer._id, amt);

  return res.status(201).json(
    new apiResponse(201, `৳ ${amt} paid on ${doc.bigChickCode} line ${lineNo}`, {
      payment,
      buyer: await Supplier.findById(buyer._id).lean(),
    })
  );
});

// GET /api/v1/big-chick/:id
export const getBigChickById = asyncHandler(async (req, res) => {
  const doc = await BigChick.findOne(withScope(req, { _id: req.params.id })).populate("customerId");
  if (!doc) throw new apiError(404, "Big Chick record not found");
  return res.status(200).json(new apiResponse(200, "Big Chick fetched", doc));
});

// POST /api/v1/big-chick
export const createBigChick = asyncHandler(async (req, res) => {
  const { bigChickDate, warehouseId, customerId, rows: rawRows, note = "" } = req.body;

  const wh = await resolveWarehouse(req, warehouseId);
  const customer = await findCustomerScoped(req, customerId, wh);
  const rows = normalizeRows(rawRows);
  await resolveRowSuppliers(req, rows, wh); // validates BEFORE any balance changes
  const totals = totalsOf(rows);
  if (totals.grandTotal <= 0) throw new apiError(400, "Grand total must be greater than 0");

  const bigChickCode = await generateBigChickCode();
  const date = toBDDate(bigChickDate);
  for (const r of rows) if (!r.sellDate) r.sellDate = date;

  // 1. Supplier debit (per row's supplier). The customer credit is the voucher itself: once it is
  //    saved, the customer's balance and memos are rebuilt from the ledger (step 3).
  let supplierApplied = [];
  try {
    supplierApplied = await debitSuppliers(rows);
  } catch (err) {
    throw asApiError(err);
  }

  let doc;
  try {
    doc = await BigChick.create(
      withOwner(req, wh, {
        bigChickCode,
        bigChickDate: date,
        customerId: customer._id,
        customerName: customer.name || customer.customerName,
        customerMobile: customer.mobile || "",
        rows,
        ...totals,
        note: String(note || "").trim(),
        applied: { toOpening: 0, toSales: [], toAdvance: 0 }, // allocation now lives in the ledger rebuild
        supplierApplied,
        supplierIds: supplierIdsOf(rows),
        businessType: "poultry", // Big Chick = poultry module
        createdByName: req.user?.name || "Administrator",
      })
    );
  } catch (err) {
    // A failed insert must never leave money on the supplier side
    await reverseSupplierDebits(supplierApplied).catch(() => { });
    throw asApiError(err);
  }

  // 3. Customer credit: balance + memo allocations from the ledger
  const credited = await rebuildCustomerBalance(customer._id);
  doc.balanceAfter = netBalance(credited || customer);
  await doc.save();
  return res.status(201).json(new apiResponse(201, "Big Chick recorded: customer credited & supplier debited", doc));
});

// PUT /api/v1/big-chick/:id
export const updateBigChick = asyncHandler(async (req, res) => {
  const doc = await BigChick.findOne(withScope(req, { _id: req.params.id }));
  if (!doc) throw new apiError(404, "Big Chick record not found");
  assertOwned(doc, "Big Chick memo");
  const editBefore = editSnapshot(doc); // Edit History: state before this edit

  const { bigChickDate, warehouseId, customerId, rows: rawRows, note } = req.body;

  const wh = await resolveWarehouse(req, warehouseId || doc.warehouseId);
  if (String(wh.adminId) !== String(doc.adminId)) {
    throw new apiError(400, "ভাউচারটি অন্য কোম্পানির গুদামে সরানো যাবে না। (A voucher cannot move to another company.)");
  }
  const newCustomer = await findCustomerScoped(req, customerId || doc.customerId, wh);
  const rows =
    rawRows !== undefined
      ? normalizeRows(rawRows)
      : doc.rows.map((r) => (r.toObject ? r.toObject() : r));
  await resolveRowSuppliers(req, rows, wh);
  const totals = totalsOf(rows);
  if (totals.grandTotal <= 0) throw new apiError(400, "Grand total must be greater than 0");

  const oldSupplierApplied = plainApplied(doc.supplierApplied);
  const oldCustomerId = doc.customerId;
  const date = toBDDateKeepTime(bigChickDate, doc.bigChickDate);
  for (const r of rows) if (!r.sellDate) r.sellDate = date;

  // 1. Reverse the previous supplier debits
  await reverseSupplierDebits(oldSupplierApplied);

  // 2. Apply the new supplier debits (the customer side is rebuilt from the saved voucher, step 4)
  let supplierApplied = [];
  try {
    supplierApplied = await debitSuppliers(rows);
  } catch (err) {
    await debitSuppliers(doc.rows.map((r) => (r.toObject ? r.toObject() : r))).catch(() => { });
    throw asApiError(err);
  }

  doc.bigChickDate = date;
  if (wh) {
    doc.warehouseId = wh.warehouseId;
    doc.warehouseName = wh.warehouseName;
  }
  doc.customerId = newCustomer._id;
  doc.customerName = newCustomer.name || newCustomer.customerName;
  doc.customerMobile = newCustomer.mobile || "";
  doc.rows = rows;
  doc.totalPieces = totals.totalPieces;
  doc.totalKg = totals.totalKg;
  doc.grandTotal = totals.grandTotal;
  if (note !== undefined) doc.note = String(note || "").trim();
  doc.applied = { toOpening: 0, toSales: [], toAdvance: 0 };
  doc.supplierApplied = supplierApplied;
  doc.supplierIds = supplierIdsOf(rows);
  await doc.save();

  // 4. Old + new customer: balance + memo allocations from the ledger
  const [credited] = await rebuildCustomerBalances(newCustomer._id, oldCustomerId);
  doc.balanceAfter = netBalance(credited || newCustomer);
  await doc.save();
  // Memo-wise payments of this voucher stay in its warehouse
  await PartyPayment.updateMany(
    { bigChickId: doc._id, warehouseId: { $ne: null } }, // old rows: data-fix script only
    { $set: { adminId: wh.adminId, warehouseId: wh.warehouseId, warehouseName: wh.warehouseName } }
  );
  await logEdit(req, "Big Chick", editBefore, doc);

  return res.status(200).json(new apiResponse(200, "Big Chick updated: customer & supplier balances recalculated", doc));
});

// DELETE /api/v1/big-chick/:id
export const deleteBigChick = asyncHandler(async (req, res) => {
  const doc = await BigChick.findOne(withScope(req, { _id: req.params.id }));
  if (!doc) throw new apiError(404, "Big Chick record not found");
  assertOwned(doc, "Big Chick memo");

  // Memo-wise buyer payments (cash already in the cashbox) are tied to this memo's lines. Deleting the
  // memo would leave them pointing at nothing, so they must be deleted first (payment delete reverses
  // the cashbox and the buyer balance).
  const linePayments = await PartyPayment.countDocuments({ bigChickId: doc._id });
  if (linePayments > 0) {
    throw new apiError(
      400,
      `এই মেমোর লাইনে ${linePayments}টি পেমেন্ট আছে, আগে পেমেন্টগুলো ডিলিট করুন। (This memo has ${linePayments} line payment(s). Delete them first.)`
    );
  }

  await reverseSupplierDebits(plainApplied(doc.supplierApplied));
  await logDeletion(req, "Big Chick", doc);
  await BigChick.deleteOne({ _id: doc._id });
  await rebuildCustomerBalance(doc.customerId); // credit gone: memos it settled reopen, from the ledger
  return res.status(200).json(new apiResponse(200, "Big Chick deleted: customer & supplier balances reversed", { _id: doc._id }));
});
