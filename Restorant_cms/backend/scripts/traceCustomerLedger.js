/**
 * READ-ONLY diagnostic: why do a customer's stored balance fields differ from its ledger?
 *
 *   node scripts/traceCustomerLedger.js CU0001 [CU0002 ...]
 *
 * Prints the stored fields, every ledger row (running balance), the deterministic allocation
 * rebuildCustomerBalance() would write, each memo's stored vs. rebuilt paid / due / status, and the
 * Trash-log history of the customer. Writes NOTHING.
 */
import mongoose from "mongoose";
import dotenv from "dotenv";
dotenv.config();

import { Customer } from "../src/models/customer.model.js";
import { TrashLog } from "../src/models/trashLog.model.js";
import {
  loadCustomerLedgerDocs,
  entriesFromCustomerDocs,
  allocateCustomerBalance,
} from "../src/utils/customerLedger.js";

const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const d = (x) => (x ? new Date(x).toISOString().slice(0, 16).replace("T", " ") : "-");

const trace = async (code) => {
  const c = await Customer.findOne({ customerCode: code });
  if (!c) return console.log(`\n### ${code}: not found`);
  console.log(`\n################ ${code} (${c.name || c.customerName}) adminId=${c.adminId}`);
  const stored = r2((c.openingBalance || 0) + (c.salesDue || 0) - (c.advanceBalance || 0));
  console.log("stored:", {
    initialOpeningBalance: c.initialOpeningBalance,
    openingBalance: c.openingBalance,
    salesDue: c.salesDue,
    advanceBalance: c.advanceBalance,
    salesReturnDue: c.salesReturnDue,
    storedNet: stored,
  });

  const docs = await loadCustomerLedgerDocs([c._id], { full: true });
  const entries = entriesFromCustomerDocs(docs);
  const opening = r2(c.initialOpeningBalance ?? c.openingBalance ?? 0);
  let run = opening;
  console.log(`\nLEDGER  opening ${opening}`);
  for (const e of [...entries].sort((a, b) => new Date(a.date) - new Date(b.date))) {
    run = r2(run + (Number(e.rawAmount) || 0));
    console.log(
      `  ${d(e.date)}  ${String(e.code || "").padEnd(9)} ${String(e.type).padEnd(22)} Dr ${String(e.debit || 0).padStart(8)}  Cr ${String(
        e.credit || 0
      ).padStart(8)}  bal ${run}`
    );
  }

  const res = allocateCustomerBalance({ customer: c, entries });
  console.log("\nrebuild would write:", {
    openingBalance: res.openingBalance,
    salesDue: res.salesDue,
    advanceBalance: res.advanceBalance,
    ledgerNet: res.ledgerNet,
    difference_stored_minus_ledger: r2(stored - res.ledgerNet),
  });

  console.log("\nMEMOS  stored (paid/due/status/advAdj) -> rebuilt");
  for (const s of docs.sales) {
    const m = res.memos.get(String(s._id)) || { need: 0, allocated: 0, silent: 0 };
    const cash = r2((s.payments || []).filter((p) => !/Adjustment/i.test(p.paymentTypeName || p.paymentType || "")).reduce((a, p) => a + (p.amount || 0), 0));
    const due = r2(Math.max(0, m.need - m.allocated));
    const paid = r2(cash + m.allocated);
    const flag = r2(s.dueAmount) !== due || r2(s.paidAmount) !== paid ? "  <-- DRIFT" : "";
    console.log(
      `  ${s.salesCode} ${d(s.salesDate)} total ${s.grandTotal} prevDue ${s.previousDue}  stored ${s.paidAmount}/${s.dueAmount}/${s.paymentStatus}/${s.advanceAdjusted}  -> ${paid}/${due}${flag}`
    );
    for (const p of s.payments || []) console.log(`      row ${p.paymentCode} ${p.paymentTypeName || p.paymentType} ${p.amount}`);
  }
  console.log("\nRETURNS");
  for (const r of docs.returns) console.log(`  ${r.returnCode} ${d(r.returnDate)} total ${r.grandTotal} sale ${r.saleId} paid ${r.paidAmount} due ${r.dueAmount}`);

  const name = c.name || c.customerName;
  const logs = await TrashLog.find({
    $or: [{ partyName: name }, { "snapshot.customerId": c._id }, { "snapshot.partyId": c._id }, { "snapshot.customerId": String(c._id) }],
  })
    .sort({ createdAt: 1 })
    .lean();
  console.log(`\nTRASH LOG (${logs.length})`);
  for (const l of logs) console.log(`  ${d(l.createdAt)} ${l.module} ${l.code} amount ${l.amount}`);
};

const run = async () => {
  await mongoose.connect(process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/billing_book_erp");
  const codes = process.argv.slice(2);
  for (const code of codes.length ? codes : ["CU0001"]) await trace(code);
  await mongoose.disconnect();
};

run().catch(async (e) => {
  console.error(e);
  await mongoose.disconnect();
  process.exit(1);
});
