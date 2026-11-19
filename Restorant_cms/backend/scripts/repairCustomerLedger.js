/**
 * Customer data repair: make every STORED customer / memo figure equal to the ledger again.
 *
 *   node scripts/repairCustomerLedger.js                 -> DRY RUN (default, writes nothing)
 *   node scripts/repairCustomerLedger.js --apply         -> backup snapshot + write + verify
 *   node scripts/repairCustomerLedger.js --only=CU0001,CU0002   (optional filter)
 *
 * Uses the SAME code the API runs after every customer-affecting write:
 *   1. rebuildCustomerBalance()  customer openingBalance / salesDue / advanceBalance / salesReturnDue,
 *                                each memo's paidAmount / dueAmount / advanceAdjusted / paymentStatus
 *                                and its allocation rows (phantom "Sales Return Adjustment" rows of
 *                                deleted returns are dropped)
 *   2. memoBalanceSnapshots()    the balance printed on each memo (previousDue / previousAdvance /
 *                                totalDueAfterSale / remainingAdvance / advanceUsedAtSale) from the
 *                                ledger running balance just before that memo
 *   3. code counters             SL / PAY / SR counters created & raised past every number ever used
 *                                (live + Trash log), so a deleted number is never issued again
 * Then verifies every customer: stored (opening + due - advance) === ledger closing balance, and a
 * second rebuild plans no change (idempotent). Exit code 1 when anything is off.
 */
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import mongoose from "mongoose";
import dotenv from "dotenv";
dotenv.config();

import { Customer } from "../src/models/customer.model.js";
import { Sale } from "../src/models/sale.model.js";
import { SalesReturn } from "../src/models/salesReturn.model.js";
import { PartyPayment } from "../src/models/partyPayment.model.js";
import { Counter } from "../src/models/counter.model.js";
import {
  planCustomerRebuild,
  rebuildCustomerBalance,
  memoBalanceSnapshots,
  getCustomerLedgerNet,
} from "../src/utils/customerLedger.js";
import { ensureCounter, peekCode, maxCodeNumber } from "../src/utils/codeSequence.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const APPLY = process.argv.includes("--apply");
const onlyArg = process.argv.find((a) => a.startsWith("--only="));
const ONLY = onlyArg ? onlyArg.slice(7).split(",").map((s) => s.trim()).filter(Boolean) : null;
const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const storedNetOf = (c) => r2((c.openingBalance || 0) + (c.salesDue || 0) - (c.advanceBalance || 0));
const SNAP_FIELDS = ["previousDue", "previousAdvance", "totalDueAfterSale", "remainingAdvance", "advanceUsedAtSale"];

const liveMax = (Model, field, prefix) => async () =>
  maxCodeNumber((await Model.find({ [field]: new RegExp(`^${prefix}\\d+$`, "i") }, { [field]: 1 }).lean()).map((d) => d[field]), prefix);
const COUNTERS = [
  { key: "sales", prefix: "SL", liveMax: liveMax(Sale, "salesCode", "SL") },
  { key: "partyPayments", prefix: "PAY", liveMax: liveMax(PartyPayment, "paymentCode", "PAY") },
  { key: "salesReturns", prefix: "SR", liveMax: liveMax(SalesReturn, "returnCode", "SR") },
];

/** Everything the repair would change for one customer (read-only). */
const planFor = async (c) => {
  const plan = await planCustomerRebuild(c._id);
  const snaps = memoBalanceSnapshots({ customer: plan.customerDoc, entries: plan.entries, sales: plan.docs.sales });
  const snapChanges = [];
  for (const s of plan.docs.sales) {
    const want = snaps.get(String(s._id));
    if (!want) continue;
    const diff = SNAP_FIELDS.filter((f) => s[f] === null || s[f] === undefined || r2(s[f]) !== want[f]);
    if (diff.length) {
      snapChanges.push({
        id: s._id,
        code: s.salesCode,
        before: Object.fromEntries(SNAP_FIELDS.map((f) => [f, s[f] ?? null])),
        after: want,
        fields: diff,
      });
    }
  }
  return { plan, snapChanges };
};

const printPlan = (c, { plan, snapChanges }) => {
  const ledgerNet = plan.result.ledgerNet;
  const storedNet = storedNetOf(c);
  console.log(
    `\n${c.customerCode} ${(c.name || c.customerName || "").padEnd(18)} stored ${storedNet}  ledger ${ledgerNet}  difference ${r2(storedNet - ledgerNet)}`
  );
  if (plan.customer) {
    const { before, after } = plan.customer;
    for (const k of Object.keys(after)) {
      if (r2(before[k]) !== r2(after[k]) || before[k] === null) console.log(`    customer.${k}: ${before[k]} -> ${after[k]}`);
    }
  }
  for (const s of plan.sales) {
    const b = s.before;
    const a = s.after;
    console.log(
      `    ${s.code} paid/due/status/advAdj: ${b.paidAmount}/${b.dueAmount}/${b.paymentStatus}/${b.advanceAdjusted} -> ${a.paidAmount}/${a.dueAmount}/${a.paymentStatus}/${a.advanceAdjusted}`
    );
    if (b.adjRows.join(";") !== a.adjRows.join(";")) console.log(`        allocation rows: [${b.adjRows.join(", ")}] -> [${a.adjRows.join(", ")}]`);
  }
  for (const r of plan.returns) console.log(`    ${r.code} return due ${r.before.dueAmount} -> 0 (credited to account)`);
  for (const s of snapChanges) {
    console.log(`    ${s.code} print snapshot: ${s.fields.map((f) => `${f} ${s.before[f]} -> ${s.after[f]}`).join(", ")}`);
  }
  if (!plan.customer && !plan.sales.length && !plan.returns.length && !snapChanges.length) console.log("    (no change)");
};

const backup = async (customers) => {
  const ids = customers.map((c) => c._id);
  const snapshot = {
    createdAt: new Date().toISOString(),
    database: mongoose.connection.name,
    customers: await Customer.find({ _id: { $in: ids } }).lean(),
    sales: await Sale.find({ customerId: { $in: ids } }).lean(),
    salesReturns: await SalesReturn.find({ customerId: { $in: ids } }).lean(),
    counters: await Counter.find({}).lean(),
  };
  const dir = path.join(__dirname, "..", "backups");
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `customer-ledger-repair-${snapshot.createdAt.replace(/[:.]/g, "-")}.json`);
  fs.writeFileSync(file, JSON.stringify(snapshot, null, 2));
  console.log(
    `\nBackup written: ${file}  (${snapshot.customers.length} customers, ${snapshot.sales.length} memos, ${snapshot.salesReturns.length} returns)`
  );
};

const verify = async (customers) => {
  console.log("\n=== VERIFY (stored vs ledger) ===");
  let bad = 0;
  for (const c0 of customers) {
    const c = await Customer.findById(c0._id);
    const ledgerNet = await getCustomerLedgerNet(c);
    const storedNet = storedNetOf(c);
    const difference = r2(storedNet - ledgerNet);
    const { plan, snapChanges } = await planFor(c);
    const pending = (plan.customer ? 1 : 0) + plan.sales.length + plan.returns.length + snapChanges.length;
    const memoDueSum = r2(plan.docs.sales.reduce((t, s) => t + (Number(s.dueAmount) || 0), 0));
    const ok = Math.abs(difference) < 0.005 && pending === 0 && Math.abs(memoDueSum - r2(c.salesDue)) < 0.005;
    if (!ok) bad++;
    console.log(
      `${ok ? "OK  " : "FAIL"} ${c.customerCode} ${(c.name || c.customerName || "").padEnd(18)} opening ${c.openingBalance}  salesDue ${c.salesDue} (memos ${memoDueSum})  advance ${c.advanceBalance}  stored ${storedNet}  ledger ${ledgerNet}  difference ${difference}  pending ${pending}`
    );
  }
  return bad;
};

const run = async () => {
  await mongoose.connect(process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/billing_book_erp");
  console.log(`${APPLY ? "=== APPLY MODE ===" : "=== DRY RUN (nothing is written) ==="}  db: ${mongoose.connection.name}`);

  const filter = ONLY ? { customerCode: { $in: ONLY } } : {};
  const customers = await Customer.find(filter).sort({ customerCode: 1 });
  console.log(`Customers in scope: ${customers.length}`);

  const plans = new Map();
  for (const c of customers) {
    const p = await planFor(c);
    plans.set(String(c._id), p);
    printPlan(c, p);
  }

  console.log("\n=== CODE COUNTERS (next number issued) ===");
  for (const k of COUNTERS) {
    const counter = await Counter.findById(k.key).lean();
    console.log(`  ${k.prefix.padEnd(4)} counter ${counter ? counter.seq : "(not created yet)"}  live max ${await k.liveMax()}  next ${await peekCode(k)}`);
  }

  if (!APPLY) {
    console.log("\nDry run only. Re-run with --apply to back up and write.");
    return 0;
  }

  await backup(customers);

  for (const c of customers) {
    await rebuildCustomerBalance(c._id);
    for (const s of plans.get(String(c._id)).snapChanges) {
      await Sale.updateOne({ _id: s.id }, { $set: s.after });
    }
  }
  for (const k of COUNTERS) await ensureCounter(k);
  console.log("\nCounters after apply:");
  for (const k of COUNTERS) console.log(`  ${k.prefix.padEnd(4)} next ${await peekCode(k)}`);

  const bad = await verify(customers);
  console.log(bad ? `\n${bad} customer(s) FAILED verification` : `\nAll ${customers.length} customers verified: difference === 0`);
  return bad ? 1 : 0;
};

run()
  .then(async (code) => {
    await mongoose.disconnect();
    process.exit(code);
  })
  .catch(async (e) => {
    console.error(e);
    await mongoose.disconnect();
    process.exit(1);
  });
