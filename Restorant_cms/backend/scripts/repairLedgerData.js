/**
 * One-time data repair for the clean-ledger rules.
 *
 *   node scripts/repairLedgerData.js [--opening=CU0002=35000 ...]            -> DRY RUN (default, writes nothing)
 *   node scripts/repairLedgerData.js --apply [--opening=CU0002=35000 ...]    -> backup + write
 *
 * Phase A (every sale)     : remove the fake "Advance Adjustment" / "Auto Payment Adjustment" rows from
 *                            sale.payments. The money they represented stays tracked in
 *                            sale.advanceAdjusted (paid/due figures are NOT touched in this phase).
 * Phase B (every customer) : store the TRUE original opening position in `initialOpeningBalance`.
 *                            - customers named with --opening=CODE=AMOUNT get that explicit original opening AND
 *                              their invoice allocation is rebuilt from real events only (cash payments, advance
 *                              deposits, big chick / return / transfer credits, over-payments), oldest memo first.
 *                            - other customers (data already consistent) keep their stored remaining opening.
 * Phase C (every supplier) : same, for suppliers without any activity.
 * Verification             : ledger running balance == live balance for everyone, else the script exits non-zero.
 */
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import mongoose from "mongoose";
import dotenv from "dotenv";
dotenv.config();

import { Customer } from "../src/models/customer.model.js";
import { Supplier } from "../src/models/supplier.model.js";
import { Sale } from "../src/models/sale.model.js";
import { Purchase } from "../src/models/purchase.model.js";
import { PartyPayment } from "../src/models/partyPayment.model.js";
import { buildCustomerLedgerEntries } from "../src/controllers/customer.controller.js";
import { finalizeLedger } from "../src/utils/ledgerHelper.js";
import { isAdjustmentPayment, isLegacyAllocationPayment } from "../src/utils/reconcileHelper.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const APPLY = process.argv.includes("--apply");
const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const openingOverrides = {};
for (const a of process.argv.filter((x) => x.startsWith("--opening="))) {
  const [code, amount] = a.slice("--opening=".length).split("=");
  openingOverrides[code] = Number(amount);
}

const log = (...a) => console.log(...a);
const statusOf = (grand, paid, due) => (due <= 0 && grand > 0 ? "Paid" : paid > 0 ? "Partial" : "Unpaid");

await mongoose.connect(process.env.MONGODB_URI);
log(APPLY ? "=== APPLY MODE ===" : "=== DRY RUN (nothing is written) ===");

// ---------------------------------------------------------------- backup
if (APPLY) {
  const backupDir = path.join(__dirname, "..", "backups");
  fs.mkdirSync(backupDir, { recursive: true });
  const file = path.join(backupDir, `ledger-repair-${new Date().toISOString().replace(/[:.]/g, "-")}.json`);
  const dump = {
    takenAt: new Date().toISOString(),
    customers: await Customer.find({}).lean(),
    suppliers: await Supplier.find({}).lean(),
    sales: await Sale.find({}).lean(),
  };
  fs.writeFileSync(file, JSON.stringify(dump, null, 2));
  log(`Backup written: ${file} (${dump.customers.length} customers, ${dump.suppliers.length} suppliers, ${dump.sales.length} sales)`);
}

// ---------------------------------------------------------------- Phase A: strip fake rows
log("\n-- Phase A: fake allocation rows in sale.payments");
const allSales = await Sale.find({}).lean();
let strippedSales = 0;
for (const s of allSales) {
  const fake = (s.payments || []).filter(isLegacyAllocationPayment);
  if (!fake.length) continue;
  const removedSum = r2(fake.reduce((t, p) => t + (Number(p.amount) || 0), 0));
  const keep = (s.payments || []).filter((p) => !isLegacyAllocationPayment(p));
  const newAdvAdj = Math.max(r2(s.advanceAdjusted), removedSum);
  log(`  ${s.salesCode}: remove ${fake.length} fake row(s) = ৳${removedSum}; advanceAdjusted ${s.advanceAdjusted} -> ${newAdvAdj}`);
  strippedSales++;
  if (APPLY) await Sale.updateOne({ _id: s._id }, { $set: { payments: keep, advanceAdjusted: newAdvAdj } });
}
log(`  sales cleaned: ${strippedSales}`);

// ---------------------------------------------------------------- Phase B: customers
log("\n-- Phase B: customers");
const customers = await Customer.find({}).sort({ customerCode: 1 });
for (const c of customers) {
  const override = openingOverrides[c.customerCode];
  const liveNetNow = r2((c.openingBalance || 0) + (c.salesDue || 0) - (c.advanceBalance || 0));

  if (override === undefined) {
    // Consistent customer: nothing was consumed unexplained; the stored remaining opening is the original.
    if (c.initialOpeningBalance == null) {
      log(`  ${c.customerCode}: initialOpeningBalance = ${r2(c.openingBalance)} (stored remaining opening)`);
      if (APPLY) await Customer.updateOne({ _id: c._id }, { $set: { initialOpeningBalance: r2(c.openingBalance) } });
    }
    continue;
  }

  // ---- explicit rebuild from real events
  const sales = await Sale.find({ customerId: c._id }).sort({ salesDate: 1, createdAt: 1 });
  // after Phase A (dry-run: emulate it) no allocation rows may remain, otherwise a manual review is needed
  const remainingAdj = sales.flatMap((s) => (s.payments || []).filter((p) => isAdjustmentPayment(p) && !isLegacyAllocationPayment(p)));
  if (remainingAdj.length) throw new Error(`${c.customerCode}: return/big-chick allocation rows present - rebuild needs manual review`);

  const entries = await buildCustomerLedgerEntries(c._id);
  const invoiceOwn = new Set(["Sale", "Buyback", "Payment"]);
  let pool = r2(-entries.filter((e) => !invoiceOwn.has(e.category)).reduce((t, e) => t + (Number(e.rawAmount) || 0), 0));

  const plan = sales.map((s) => {
    const cash = r2((s.payments || []).filter((p) => !isLegacyAllocationPayment(p)).reduce((t, p) => t + (Number(p.amount) || 0), 0));
    const bb = r2(s.birdBuyback?.enabled ? s.birdBuyback.totalAmount : 0);
    const own = r2(cash + bb);
    const residual = r2((Number(s.grandTotal) || 0) - own);
    if (residual < 0) pool = r2(pool + -residual); // an over-paid memo is real credit
    return { s, own, residual };
  });

  const initial = r2(override);
  let openRemain = Math.max(0, initial);
  if (initial < 0) pool = r2(pool - initial); // opening ADVANCE is credit too
  const useOpen = Math.min(openRemain, Math.max(0, pool));
  openRemain = r2(openRemain - useOpen);
  pool = r2(pool - useOpen);

  let totalDue = 0;
  const saleUpdates = [];
  for (const p of plan) {
    const due0 = Math.max(0, p.residual);
    const apply = Math.min(due0, Math.max(0, pool));
    pool = r2(pool - apply);
    const due = r2(due0 - apply);
    const paid = r2(p.own + apply);
    totalDue = r2(totalDue + due);
    saleUpdates.push({
      id: p.s._id,
      code: p.s.salesCode,
      before: { paid: p.s.paidAmount, due: p.s.dueAmount, adv: p.s.advanceAdjusted, st: p.s.paymentStatus },
      after: { paid, due, adv: apply, st: statusOf(p.s.grandTotal, paid, due) },
    });
  }
  let advance = 0;
  if (pool > 0) advance = pool;
  else if (pool < 0) openRemain = r2(openRemain - pool); // net debits beyond all credit -> owed again

  log(`  ${c.customerCode}: REBUILD  initialOpening=${initial}`);
  for (const u of saleUpdates) {
    log(`     ${u.code}: paid ${u.before.paid}->${u.after.paid}  due ${u.before.due}->${u.after.due}  allocated ${u.before.adv}->${u.after.adv}  ${u.before.st}->${u.after.st}`);
  }
  log(`     customer: opening ${c.openingBalance}->${openRemain}  salesDue ${c.salesDue}->${totalDue}  advance ${c.advanceBalance}->${advance}  (net ${liveNetNow} -> ${r2(openRemain + totalDue - advance)})`);

  if (APPLY) {
    for (const u of saleUpdates) {
      await Sale.updateOne(
        { _id: u.id },
        { $set: { paidAmount: u.after.paid, dueAmount: u.after.due, advanceAdjusted: u.after.adv, paymentStatus: u.after.st } }
      );
    }
    await Customer.updateOne(
      { _id: c._id },
      { $set: { initialOpeningBalance: initial, openingBalance: openRemain, salesDue: totalDue, advanceBalance: advance } }
    );
  }
}

// ---------------------------------------------------------------- Phase C: suppliers
log("\n-- Phase C: suppliers");
for (const sp of await Supplier.find({}).sort({ supplierCode: 1 })) {
  if (sp.initialOpeningBalance != null) continue;
  const purchases = await Purchase.countDocuments({ supplierId: sp._id });
  const payments = await PartyPayment.countDocuments({ partyId: sp._id, partyType: "Supplier" });
  if (purchases + payments > 0) {
    log(`  ${sp.supplierCode}: has ${purchases} purchase(s)/${payments} payment(s) - NOT auto-migrated (review manually)`);
    continue;
  }
  log(`  ${sp.supplierCode}: no activity, initialOpeningBalance = ${r2(sp.openingBalance)}`);
  if (APPLY) await Supplier.updateOne({ _id: sp._id }, { $set: { initialOpeningBalance: r2(sp.openingBalance) } });
}

// ---------------------------------------------------------------- verification
log("\n-- Verification (ledger running balance vs. stored balance)");
let bad = 0;
if (APPLY) {
  for (const c of await Customer.find({}).sort({ customerCode: 1 })) {
    const entries = await buildCustomerLedgerEntries(c._id);
    const openingAmount = r2(c.initialOpeningBalance ?? c.openingBalance ?? 0);
    const { ledger, closingBalance } = finalizeLedger({
      entries,
      openingAmount,
      positiveSide: "debit",
      openingEntry: { date: c.createdAt, type: "Opening Due", category: "Initial", code: c.customerCode, description: "Opening Previous Due", note: "Customer Opening Due" },
    });
    const liveNet = r2((c.openingBalance || 0) + (c.salesDue || 0) - (c.advanceBalance || 0));
    const totalDebit = r2(ledger.reduce((t, r) => t + (Number(r.debit) || 0), 0));
    const totalCredit = r2(ledger.reduce((t, r) => t + (Number(r.credit) || 0), 0));
    const ok = closingBalance === liveNet && r2(totalDebit - totalCredit) === closingBalance;
    if (!ok) bad++;
    log(`  ${ok ? "OK " : "BAD"} ${c.customerCode}: rows=${ledger.length} debit=${totalDebit} credit=${totalCredit} debit-credit=${r2(totalDebit - totalCredit)} lastRunning=${closingBalance} liveNet=${liveNet}`);
    if (c.customerCode in openingOverrides) {
      for (const r of ledger) {
        log(`      #${r.serial} ${new Date(r.date).toISOString()} ${String(r.type).padEnd(16)} ${String(r.code || "-").padEnd(9)} dr=${r.debit} cr=${r.credit} run=${r.runningBalance}${r.isDayEnd ? "  [day-end]" : ""}`);
      }
    }
  }
} else {
  log("  (run with --apply to verify after writing)");
}

await mongoose.disconnect();
if (bad) {
  console.error(`\n${bad} customer(s) failed verification`);
  process.exit(1);
}
