/**
 * Customer ledger engine - the ONE place that turns a customer's real documents into money figures.
 *
 *   entriesFromCustomerDocs()       ledger rows (what "View Full Account" shows)
 *   computeCustomerLedgerBalances() closing balance per customer (Customer List column)
 *   rebuildCustomerBalance()        writes the stored balance fields (openingBalance / salesDue /
 *                                   advanceBalance / salesReturnDue) and every memo's paid / due /
 *                                   status FROM those same rows, so stored data can never drift
 *                                   from the ledger again.
 *
 * Stored balances are a CACHE of the ledger. Every customer-affecting write saves / deletes its own
 * source document first and then calls rebuildCustomerBalance(customerId) - never a hand-computed
 * "+x / -x" on the customer or on other memos.
 */
import mongoose from "mongoose";
import { Customer } from "../models/customer.model.js";
import { PartyPayment } from "../models/partyPayment.model.js";
import { Sale } from "../models/sale.model.js";
import { SalesReturn } from "../models/salesReturn.model.js";
import { CustomerAdvance } from "../models/customerAdvance.model.js";
import { BigChick } from "../models/bigChick.model.js";
import { isAdjustmentPayment, salePaymentType } from "./salePaymentType.js";
import { finalizeLedger } from "./ledgerHelper.js";

const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

export const SALES_RETURN_ADJ = "Sales Return Adjustment";
export const BIG_CHICK_ADJ = "Big Chick Adjustment";

// Main summary row shows ONLY the totals: "বড় মুরগি জমা (BC0001): মোট 12 পিস, 25.5 কেজি".
// The line-by-line rows travel separately (bigChickDetails) and are opened via view / expand.
export const bigChickSummary = (bc) =>
  `বড় মুরগি জমা (${bc.bigChickCode}): মোট ${bc.totalPieces || 0} পিস, ${bc.totalKg || 0} কেজি`;

export const bigChickDetails = (bc) => ({
  totalPieces: Number(bc.totalPieces) || 0,
  totalKg: Number(bc.totalKg) || 0,
  grandTotal: Number(bc.grandTotal) || 0,
  rows: (bc.rows || []).map((r) => ({
    description: r.description || "",
    pieces: Number(r.pieces) || 0,
    weightKg: Number(r.weightKg) || 0,
    rate: Number(r.rate) || 0,
    charge: Number(r.charge) || 0,
    total: Number(r.total) || 0,
    note: r.note || "",
  })),
});

/**
 * READ-ONLY. Builds the raw ledger rows (no opening row, unsorted) for one customer from REAL
 * events only. Source-based accounting: every Taka is counted ONCE, where it truly entered/left.
 *   Debit  (customer owes more): sales memos, cash paid out to the customer
 *   Credit (customer owes less): cash received, bird buyback, advance deposits, sales returns,
 *                                big chick vouchers, transfers in
 * Memo-level allocations (advance / return / auto settlement applied to an open memo) only
 * RE-ALLOCATE money already counted at its source, so they are NEVER listed as ledger rows.
 */
export const entriesFromCustomerDocs = ({ sales, advances, bigChicks, returns, partyPayments }) => {
  const entries = [];

  // 1. Sales invoices & the payments really received on them

  for (const s of sales) {
    entries.push({
      date: s.salesDate,
      type: "Sales Invoice",
      category: "Sale",
      code: s.salesCode,
      description: `বিক্রয় মেমো (${s.salesCode})`,
      // Payment Type of the memo: "From Balance" / "Cash / From Balance" ...
      productDetails: (s.items || [])
        .map((item) =>
          `${item.itemName} Qty: ${Number(item.quantity || 0)}`
        )
        .join(" || "),
      method: salePaymentType(s),
      debit: Number(s.grandTotal) || 0,
      credit: 0,
      rawAmount: Number(s.grandTotal) || 0,
      note: `Invoice total ৳${s.grandTotal}`,
      src: { kind: "sale", id: String(s._id) },
    });

    // Ready Bird Buyback (মুরগী বিক্রয় জমা)
    if (s.birdBuyback && s.birdBuyback.enabled && Number(s.birdBuyback.totalAmount) > 0) {
      const bb = s.birdBuyback;
      entries.push({
        date: s.salesDate,
        type: "Bird Buyback",
        category: "Buyback",
        code: s.salesCode,
        description: `মুরগী বিক্রয় জমা (${bb.pieces || 0} পিস, ${bb.weightKg || 0} কেজি × ৳${bb.rate || 0})`,
        method: "Bird Buyback",
        debit: 0,
        credit: Number(bb.totalAmount) || 0,
        rawAmount: -Number(bb.totalAmount) || 0,
        note: bb.note || `Bird buyback for ${s.salesCode}`,
        src: { kind: "memoCredit", id: String(s._id) },
      });
    }

    for (const p of s.payments || []) {
      // Allocation entries (advance / auto / return / big chick) are not events -> never a row
      if (isAdjustmentPayment(p)) continue;
      entries.push({
        date: p.paymentDate || s.salesDate,
        type: "Invoice Payment",
        category: "Payment",
        code: p.paymentCode || s.salesCode,
        description: `নগদ জমা (${p.paymentTypeName || p.paymentType || "Cash"})`,
        method: p.paymentTypeName || p.paymentType || "Cash",
        debit: 0,
        credit: Number(p.amount) || 0,
        rawAmount: -Number(p.amount) || 0,
        note: p.note || `Paid on ${s.salesCode}`,
        src: { kind: "memoCredit", id: String(s._id) },
      });
    }
  }

  // 2. Customer Advance bookings (credit, once)
  for (const adv of advances) {
    const amt = Number(adv.amount) || 0;
    if (amt <= 0) continue;
    entries.push({
      date: adv.advanceDate,
      type: "Customer Advance",
      category: "Advance",
      code: adv.advanceCode,
      description: `অগ্রিম জমা (Advance: ${adv.advanceCode})`,
      method: adv.paymentTypeName || "Cash",
      debit: 0,
      credit: amt,
      rawAmount: -amt,
      note: adv.note || `Advance booking via ${adv.paymentTypeName || "Cash"}`,
      src: { kind: "credit" },
    });
  }

  // 2b. Big Chick vouchers (credit, once — no cashbox / stock involved)
  for (const bc of bigChicks) {
    const amt = Number(bc.grandTotal) || 0;
    if (amt <= 0) continue;
    entries.push({
      date: bc.bigChickDate,
      type: "Big Chick",
      category: "Big Chick",
      code: bc.bigChickCode,
      description: bigChickSummary(bc),
      details: bigChickDetails(bc),
      method: "Big Chick",
      debit: 0,
      credit: amt,
      rawAmount: -amt,
      note: bc.note || `Big Chick credit ${bc.bigChickCode}`,
      src: { kind: "credit", adj: BIG_CHICK_ADJ, code: bc.bigChickCode },
    });
  }

  // 3. Sales Returns (credit = full return value; any cash refund is a separate debit below)
  for (const ret of returns) {
    const total = Number(ret.grandTotal) || 0;
    if (total <= 0) continue;
    entries.push({
      date: ret.returnDate,
      type: "Sales Return",
      category: "Return",
      code: ret.returnCode,
      description: `পণ্য ফেরত (${ret.returnCode}) — বাকি/অগ্রিমে জমা`,
      method: "Return Credit",
      debit: 0,
      productDetails: (ret.items || [])
        .map((item) =>
          `${item.itemName || "Unknown"} Qty: ${Number(item.quantity || 0)}`
        )
        .join(" || "),
      credit: total,
      rawAmount: -total,
      note: `Return total ৳${total}`,
      src: { kind: "credit", adj: SALES_RETURN_ADJ, code: ret.returnCode, saleId: ret.saleId ? String(ret.saleId) : null },
    });
  }

  // 4. Party payments (due collections, balance add/withdraw, transfers, cash refunds)
  const recordedPartyIds = new Set();
  const invoiceCodes = new Set(sales.map((s) => s.salesCode));
  for (const s of sales) {
    for (const p of s.payments || []) {
      if (p.partyPaymentId) recordedPartyIds.add(p.partyPaymentId.toString());
    }
  }

  for (const pp of partyPayments) {
    const amt = Number(pp.amount) || 0;
    if (amt <= 0) continue;
    if (recordedPartyIds.has(pp._id.toString())) continue; // already shown as an invoice payment
    if (pp.paymentCategory === "AdvancePayment") continue; // shown via CustomerAdvance
    // The bird-buyback helper record is shown on the invoice itself (a real due receipt that merely
    // quotes an invoice number as its reference is still a real event and stays in the ledger)
    const isBuybackHelper = /Murgi Bikroy|মুরগী বিক্রয়/i.test(pp.paymentTypeName || "");
    if (isBuybackHelper && pp.referenceInvoiceNo && invoiceCodes.has(pp.referenceInvoiceNo)) continue;

    const isIn = pp.direction === "In";
    let typeText = "Due Payment Received";
    let categoryText = "Party Due";
    let descText = `বাকি আদায় (${pp.paymentTypeName || "Cash"})`;

    if (pp.paymentCategory === "ReturnDuePayment") {
      // Only a CASH refund paid out matters here (credit-only returns are never PartyPayments)
      if (isIn) continue;
      typeText = "Return Refund Paid";
      categoryText = "Refund";
      descText = `ফেরতের টাকা নগদ প্রদান (${pp.paymentTypeName || "Cash"})`;
    } else if (pp.paymentCategory === "BalanceAdd") {
      typeText = "Balance Deposit";
      categoryText = "Balance Add";
      descText = `ব্যালেন্স যোগ (${pp.accountName || "Account"})`;
    } else if (pp.paymentCategory === "BalanceWithdraw") {
      typeText = "Balance Withdraw";
      categoryText = "Withdrawal";
      descText = `ব্যালেন্স উত্তোলন (${pp.accountName || "Account"})`;
    } else if (pp.paymentCategory === "CustomerTransferIn") {
      typeText = "Transfer Received";
      categoryText = "Transfer";
      descText = `ট্রান্সফার গ্রহণ (${pp.relatedPartyName || "Customer"})`;
    } else if (pp.paymentCategory === "CustomerTransferOut") {
      typeText = "Transfer Sent";
      categoryText = "Transfer";
      descText = `ট্রান্সফার প্রদান (${pp.relatedPartyName || "Customer"})`;
    } else if (pp.paymentCategory === "Discount") {
      typeText = "Overall Discount";
      categoryText = "Discount";
      descText = `সার্বিক ছাড় (Overall Discount)${pp.note ? ` — ${pp.note}` : ""}`;
    }

    entries.push({
      date: pp.paymentDate,
      type: typeText,
      category: categoryText,
      code: pp.paymentCode,
      description: descText,
      method: pp.paymentCategory === "Discount" ? "Discount" : pp.paymentTypeName || pp.accountName || "Cash",
      debit: isIn ? 0 : amt,
      credit: isIn ? amt : 0,
      rawAmount: isIn ? -amt : amt,
      note: pp.note || (pp.referenceInvoiceNo ? `Ref: ${pp.referenceInvoiceNo}` : typeText),
      src: { kind: isIn ? "credit" : "debit" },
    });
  }

  return entries;
};

// Loads every ledger document of the given customers in ONE query per collection.
// { full: true } loads complete sale / return documents (rebuildCustomerBalance writes them back).
// docScope: the viewer's visibility rule (utils/access.js visibilityFilter) for ledger VIEWS, so a
// statement shows exactly the documents the lists show. Stored balances are rebuilt without it (all
// documents of the party) - identical by rule D3 (every document of a party is in its warehouse).
export const loadCustomerLedgerDocs = async (customerIds, { full = false, docScope = {} } = {}) => {
  const ids = customerIds.map((x) => new mongoose.Types.ObjectId(String(x)));
  const sc = (cond) => (Object.keys(docScope || {}).length ? { $and: [cond, docScope] } : cond);
  const saleQuery = Sale.find(sc({ customerId: { $in: ids } })).sort({ salesDate: 1, createdAt: 1 });
  const returnQuery = SalesReturn.find(sc({ customerId: { $in: ids }, returnStatus: { $in: ["Return", "Returned"] } })).sort({
    returnDate: 1,
    createdAt: 1,
  });
  if (!full) {
    saleQuery.select("customerId salesCode salesDate grandTotal paidAmount dueAmount payments birdBuyback createdAt items.itemName items.quantity items.unitName");
    returnQuery.select("customerId saleId returnCode returnDate grandTotal payments items createdAt");
  }
  const [sales, advances, bigChicks, returns, partyPayments] = await Promise.all([
    saleQuery,
    CustomerAdvance.find(sc({ customerId: { $in: ids } })).sort({ advanceDate: 1, createdAt: 1 }),
    BigChick.find(sc({ customerId: { $in: ids } })).sort({ bigChickDate: 1, createdAt: 1 }),
    returnQuery,
    PartyPayment.find(sc({ partyId: { $in: ids }, partyType: "Customer" })).sort({ paymentDate: 1 }),
  ]);
  return { sales, advances, bigChicks, returns, partyPayments };
};

// Splits batch-loaded documents per customer (order preserved).
const groupCustomerDocs = (docs) => {
  const out = new Map();
  const bucket = (id) => {
    const k = String(id);
    if (!out.has(k)) out.set(k, { sales: [], advances: [], bigChicks: [], returns: [], partyPayments: [] });
    return out.get(k);
  };
  for (const d of docs.sales) bucket(d.customerId).sales.push(d);
  for (const d of docs.advances) bucket(d.customerId).advances.push(d);
  for (const d of docs.bigChicks) bucket(d.customerId).bigChicks.push(d);
  for (const d of docs.returns) bucket(d.customerId).returns.push(d);
  for (const d of docs.partyPayments) bucket(d.partyId).partyPayments.push(d);
  return out;
};

// `src` is internal allocation metadata (see allocateCustomerBalance) - not part of the ledger API
const stripSrc = (entries) => entries.map(({ src, ...e }) => e);

export const buildCustomerLedgerEntries = async (customerId, docScope = {}) =>
  stripSrc(entriesFromCustomerDocs(await loadCustomerLedgerDocs([customerId], { docScope })));

/**
 * Ledger closing balance per customer (the exact number "View Full Account" shows), batch-computed
 * for a list. closing = stored ORIGINAL opening + sum(rawAmount of every ledger row).
 * Positive = customer owes us (Due), negative = advance.
 */
export const computeCustomerLedgerBalances = async (customers, docScope = {}) => {
  const list = (customers || []).filter((c) => c && c._id);
  const result = new Map();
  if (!list.length) return result;
  const grouped = groupCustomerDocs(await loadCustomerLedgerDocs(list.map((c) => c._id), { docScope }));
  const empty = { sales: [], advances: [], bigChicks: [], returns: [], partyPayments: [] };
  for (const c of list) {
    const entries = entriesFromCustomerDocs(grouped.get(String(c._id)) || empty);
    const opening = r2(c.initialOpeningBalance ?? c.openingBalance ?? 0);
    result.set(String(c._id), r2(entries.reduce((sum, e) => sum + (Number(e.rawAmount) || 0), opening)));
  }
  return result;
};

/** Ledger closing balance of ONE customer (+ = Due, - = Advance). */
export const getCustomerLedgerNet = async (customer) => {
  const c = customer && customer._id ? customer : await Customer.findById(customer);
  if (!c) return 0;
  return (await computeCustomerLedgerBalances([c])).get(String(c._id)) ?? 0;
};

/** { ledgerBalance, ledgerDue, ledgerAdvance } - the same figures partyBalanceParts() reads. */
export const ledgerFields = (net) => {
  const lb = r2(net);
  return { ledgerBalance: lb, ledgerDue: Math.max(0, lb), ledgerAdvance: Math.max(0, -lb) };
};

const timeOf = (d) => {
  const t = new Date(d).getTime();
  return Number.isNaN(t) ? 0 : t;
};
const byTime = (a, b) => a.t - b.t || a.seq - b.seq;

/**
 * PURE. Distributes a customer's ledger rows over the stored balance buckets and the memos.
 *
 *   debits : the opening due, each memo's own remaining bill (grand total - cash / buyback received ON
 *            that memo), and non-memo debits (withdrawals, transfers out, cash refunds)
 *   credits: the opening advance, advance bookings, big chick vouchers, sales returns, receipts /
 *            balance adds / transfers in / discounts not paid on a memo, and any memo over-payment
 *
 * Returns linked to a memo settle that memo first; everything else is matched oldest credit ->
 * oldest debit. Exactly one side can be left over, so the result never shows a Due and an Advance
 * at the same time, and   openingBalance + salesDue - advanceBalance === ledger closing balance
 * by construction (every figure comes from the same rows the ledger sums).
 */
export const allocateCustomerBalance = ({ customer, entries }) => {
  const opening = r2(customer.initialOpeningBalance ?? customer.openingBalance ?? 0);
  const memos = new Map(); // saleId -> { bill, received, need, allocated, silent, rows }
  const debits = [];
  const credits = [];
  let seq = 0;

  if (opening > 0) debits.push({ kind: "opening", amount: opening, t: -Infinity, seq: seq++ });
  if (opening < 0) credits.push({ amount: -opening, t: -Infinity, seq: seq++ });

  const memoOf = (id) => {
    if (!memos.has(id)) memos.set(id, { bill: 0, received: 0, need: 0, allocated: 0, silent: 0, rows: new Map(), t: 0, seq: 0 });
    return memos.get(id);
  };

  for (const e of entries) {
    const src = e.src || {};
    const t = timeOf(e.date);
    if (src.kind === "sale") {
      const m = memoOf(src.id);
      m.bill = r2(m.bill + (Number(e.debit) || 0));
      m.t = t;
      m.seq = seq++;
    } else if (src.kind === "memoCredit") {
      const m = memoOf(src.id);
      m.received = r2(m.received + (Number(e.credit) || 0));
    } else if (src.kind === "debit") {
      debits.push({ kind: "opening", amount: r2(e.debit), t, seq: seq++ });
    } else if (src.kind === "credit") {
      credits.push({
        amount: r2(e.credit),
        t,
        seq: seq++,
        adj: src.adj || null,
        code: src.code || "",
        saleId: src.saleId || null,
        date: e.date,
      });
    }
  }

  for (const [id, m] of memos) {
    const own = r2(m.bill - m.received);
    if (own < 0) credits.push({ amount: -own, t: m.t, seq: m.seq + 0.5 }); // memo over-paid -> surplus credit
    m.need = Math.max(0, own);
    debits.push({ kind: "memo", id, amount: m.need, t: m.t, seq: m.seq });
  }

  const give = (debit, credit, amount) => {
    const amt = r2(amount);
    debit.amount = r2(debit.amount - amt);
    credit.amount = r2(credit.amount - amt);
    if (debit.kind !== "memo") return;
    const m = memos.get(debit.id);
    m.allocated = r2(m.allocated + amt);
    if (credit.adj) {
      const key = `${credit.adj}|${credit.code}`;
      const row = m.rows.get(key) || { type: credit.adj, code: credit.code, date: credit.date, amount: 0 };
      row.amount = r2(row.amount + amt);
      m.rows.set(key, row);
    } else {
      m.silent = r2(m.silent + amt);
    }
  };

  // 1. A return raised against a specific memo settles that memo first
  for (const c of credits) {
    if (!c.saleId || c.amount <= 0) continue;
    const d = debits.find((x) => x.kind === "memo" && x.id === c.saleId);
    if (d && d.amount > 0) give(d, c, Math.min(d.amount, c.amount));
  }

  // 2. Oldest credit -> oldest debit
  debits.sort(byTime);
  credits.sort(byTime);
  let di = 0;
  let ci = 0;
  while (di < debits.length && ci < credits.length) {
    const d = debits[di];
    const c = credits[ci];
    if (d.amount <= 0.004) {
      di++;
      continue;
    }
    if (c.amount <= 0.004) {
      ci++;
      continue;
    }
    give(d, c, Math.min(d.amount, c.amount));
  }

  const openingBalance = r2(debits.filter((d) => d.kind !== "memo").reduce((s, d) => s + Math.max(0, d.amount), 0));
  const salesDue = r2(debits.filter((d) => d.kind === "memo").reduce((s, d) => s + Math.max(0, d.amount), 0));
  const advanceBalance = r2(credits.reduce((s, c) => s + Math.max(0, c.amount), 0));
  const ledgerNet = r2(entries.reduce((s, e) => s + (Number(e.rawAmount) || 0), opening));

  return { opening, ledgerNet, openingBalance, salesDue, advanceBalance, memos };
};

const memoStatus = (grandTotal, received, due) =>
  grandTotal > 0 && due <= 0.005 ? "Paid" : received > 0.005 ? "Partial" : "Unpaid";

const rowKey = (p) => `${p.paymentTypeName || p.paymentType}|${p.paymentCode || ""}|${r2(p.amount)}`;

/**
 * Core of the rebuild. Computes every derived figure of one customer from the ledger and, when
 * `write` is true, writes the ones that differ. Always returns the change set
 * ({ customer, sales, returns } with before / after values), so a dry run and the real write share
 * exactly the same code path.
 */
const rebuildCore = async (customerId, { write }) => {
  if (!customerId || !mongoose.Types.ObjectId.isValid(String(customerId))) return null;
  const customer = await Customer.findById(customerId);
  if (!customer) return null;

  const docs = await loadCustomerLedgerDocs([customer._id], { full: true });
  const entries = entriesFromCustomerDocs(docs);
  const result = allocateCustomerBalance({ customer, entries });
  const changes = { customer: null, sales: [], returns: [], result, docs, entries, customerDoc: customer };

  // Memos
  for (const sale of docs.sales) {
    const m = result.memos.get(String(sale._id)) || { allocated: 0, silent: 0, need: 0, rows: new Map() };
    const payments = (sale.payments || []).map((p) => (p.toObject ? p.toObject() : p));
    const realRows = payments.filter((p) => !isAdjustmentPayment(p));
    const oldAdjRows = payments.filter((p) => isAdjustmentPayment(p));
    const newAdjRows = [...m.rows.values()]
      .filter((r) => r.amount > 0.004)
      .map((r) => {
        const row = {
          paymentCode: r.code,
          paymentDate: r.date || sale.salesDate,
          amount: r2(r.amount),
          paymentType: r.type,
          paymentTypeName: r.type,
          note: r.type === SALES_RETURN_ADJ ? `Adjusted from Sales Return ${r.code}` : `Credited from Big Chick ${r.code}`,
          adjustAdvance: false,
        };
        const same = oldAdjRows.find((p) => rowKey(p) === rowKey(row));
        return same ? { ...row, _id: same._id } : row;
      });

    const cash = r2(realRows.reduce((s, p) => s + (Number(p.amount) || 0), 0));
    const buyback = sale.birdBuyback?.enabled ? Number(sale.birdBuyback.totalAmount) || 0 : 0;
    const grandTotal = r2(sale.grandTotal);
    const dueAmount = r2(Math.max(0, m.need - m.allocated));
    const paidAmount = r2(cash + m.allocated); // like a new memo: cash + credit used (buyback kept apart)
    const advanceAdjusted = r2(m.silent);
    const paymentStatus = memoStatus(grandTotal, r2(paidAmount + buyback), dueAmount);

    const rowsChanged = oldAdjRows.map(rowKey).sort().join(";") !== newAdjRows.map(rowKey).sort().join(";");
    if (
      rowsChanged ||
      r2(sale.paidAmount) !== paidAmount ||
      r2(sale.dueAmount) !== dueAmount ||
      r2(sale.advanceAdjusted) !== advanceAdjusted ||
      sale.paymentStatus !== paymentStatus
    ) {
      const $set = { paidAmount, dueAmount, advanceAdjusted, paymentStatus };
      if (rowsChanged) $set.payments = [...realRows, ...newAdjRows];
      changes.sales.push({
        id: sale._id,
        code: sale.salesCode,
        before: {
          paidAmount: sale.paidAmount,
          dueAmount: sale.dueAmount,
          advanceAdjusted: sale.advanceAdjusted,
          paymentStatus: sale.paymentStatus,
          adjRows: oldAdjRows.map(rowKey),
        },
        after: { paidAmount, dueAmount, advanceAdjusted, paymentStatus, adjRows: newAdjRows.map(rowKey) },
      });
      if (write) await Sale.updateOne({ _id: sale._id }, { $set });
    }
  }

  // Sales returns: the whole un-refunded value is credited to the customer's account (ledger row
  // "Sales Return"), so an active return is always settled by account credit.
  for (const ret of docs.returns) {
    if ((Number(ret.dueAmount) || 0) <= 0.005) continue;
    const credited = r2((Number(ret.grandTotal) || 0) - (Number(ret.paidAmount) || 0));
    changes.returns.push({ id: ret._id, code: ret.returnCode, before: { dueAmount: ret.dueAmount }, after: { dueAmount: 0 } });
    if (!write) continue;
    await SalesReturn.updateOne(
      { _id: ret._id },
      {
        $set: { paidAmount: r2(ret.grandTotal), dueAmount: 0, paymentStatus: "Paid" },
        $push: {
          payments: {
            paymentCode: `ADJ-${ret.returnCode}`,
            paymentDate: ret.returnDate || new Date(),
            amount: credited,
            paymentTypeName: "Account Credit / Advance",
            note: "Auto-credited to customer sales invoices and advance balance",
          },
        },
      }
    );
  }

  // Customer (updateOne: the figures are already normalised, the pre-save offset must not re-run)
  const $set = {
    openingBalance: result.openingBalance,
    salesDue: result.salesDue,
    advanceBalance: result.advanceBalance,
    salesReturnDue: 0,
  };
  if (customer.initialOpeningBalance === undefined || customer.initialOpeningBalance === null) {
    $set.initialOpeningBalance = result.opening; // freeze the opening before the remaining one is overwritten
  }
  const before = {
    openingBalance: r2(customer.openingBalance),
    salesDue: r2(customer.salesDue),
    advanceBalance: r2(customer.advanceBalance),
    salesReturnDue: r2(customer.salesReturnDue),
    initialOpeningBalance: customer.initialOpeningBalance ?? null,
  };
  if (Object.keys($set).some((k) => r2(before[k]) !== r2($set[k]) || (k === "initialOpeningBalance" && before[k] === null))) {
    changes.customer = { before, after: { ...before, ...$set } };
  }
  if (write) await Customer.updateOne({ _id: customer._id }, { $set });

  const stored = r2(result.openingBalance + result.salesDue - result.advanceBalance);
  if (Math.abs(stored - result.ledgerNet) > 0.005) {
    console.error(`[rebuildCustomerBalance] ${customer.customerCode}: stored ${stored} != ledger ${result.ledgerNet}`);
  }
  return changes;
};

/** DRY RUN of rebuildCustomerBalance(): the change set it would write, nothing is written. */
export const planCustomerRebuild = (customerId) => rebuildCore(customerId, { write: false });

/**
 * Recomputes EVERYTHING derived for one customer from the ledger and writes it back:
 *   customer.openingBalance / salesDue / advanceBalance / salesReturnDue
 *   each memo's paidAmount / dueAmount / advanceAdjusted / paymentStatus and its allocation rows
 *   (Sales Return / Big Chick Adjustment - real cash rows are never touched)
 * Deterministic and idempotent: running it twice changes nothing. Call it AFTER the source document
 * of a change has been saved / deleted. Returns the fresh customer document (or null).
 */
export const rebuildCustomerBalance = async (customerId) => {
  const changes = await rebuildCore(customerId, { write: true });
  return changes ? Customer.findById(changes.customerDoc._id) : null;
};

/** Rebuilds several customers (duplicates / empty ids ignored). */
export const rebuildCustomerBalances = async (...ids) => {
  const unique = [...new Set(ids.flat().filter(Boolean).map(String))];
  const out = [];
  for (const id of unique) out.push(await rebuildCustomerBalance(id));
  return out;
};

/**
 * PURE. The balance snapshot printed on each memo (সাবেক বাকি / অগ্রিম জমা ...), recomputed from the
 * ledger: `before` = the ledger running balance just before the memo's row, in the exact order the
 * Party Ledger shows (finalizeLedger). Same formulas createSale uses at save time:
 *   previousDue = max(0, before)      previousAdvance = max(0, -before)
 *   totalDueAfterSale = before + bill - bird buyback - cash received with the memo
 *   remainingAdvance  = max(0, -totalDueAfterSale)
 *   advanceUsedAtSale = advance that covered the rest of the bill
 * Used by the data repair only - printed snapshots are never re-written by normal writes.
 */
export const memoBalanceSnapshots = ({ customer, entries, sales }) => {
  const { ledger } = finalizeLedger({
    entries,
    openingAmount: r2(customer.initialOpeningBalance ?? customer.openingBalance ?? 0),
    positiveSide: "debit",
    openingEntry: { date: customer.createdAt, type: "Opening Due", category: "Initial", code: "", description: "", note: "Opening Due" },
  });
  const beforeOf = new Map();
  for (const row of ledger) {
    if (row.src?.kind === "sale") beforeOf.set(row.src.id, r2(row.runningBalance - (Number(row.rawAmount) || 0)));
  }

  const out = new Map();
  for (const s of sales) {
    const before = beforeOf.get(String(s._id));
    if (before === undefined) continue;
    const saleTime = timeOf(s.salesDate);
    const cashAtSale = r2(
      (s.payments || [])
        .filter((p) => !isAdjustmentPayment(p) && timeOf(p.paymentDate || s.salesDate) === saleTime)
        .reduce((t, p) => t + (Number(p.amount) || 0), 0)
    );
    const buyback = s.birdBuyback?.enabled ? Number(s.birdBuyback.totalAmount) || 0 : 0;
    const bill = r2(s.grandTotal);
    const previousAdvance = r2(Math.max(0, -before));
    const totalDueAfterSale = r2(before + bill - buyback - cashAtSale);
    out.set(String(s._id), {
      previousDue: r2(Math.max(0, before)),
      previousAdvance,
      advanceUsedAtSale: r2(Math.min(previousAdvance, Math.max(0, bill - buyback - cashAtSale))),
      totalDueAfterSale,
      remainingAdvance: r2(Math.max(0, -totalDueAfterSale)),
    });
  }
  return out;
};
