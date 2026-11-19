/**
 * Supplier balance check / one-time repair (the supplier twin of syncCustomerBalances.js).
 *
 *   node scripts/syncSupplierBalances.js            -> DRY RUN (default, writes nothing)
 *   node scripts/syncSupplierBalances.js --apply    -> backup + write
 *
 * For every supplier it compares
 *   STORED net  = openingBalance + purchaseDue - advanceBalance      (what the Supplier List shows)
 *   LEDGER net  = original opening + purchases - payments - returns + refunds received
 *                 (what the Account Book / Ledger proves from the real documents)
 *
 * With --apply the ledger is taken as the source of truth: the stored balance of every out-of-sync
 * supplier is rewritten from it and the purchase memos are re-allocated (Paid / Partial / Unpaid).
 * A JSON backup of all suppliers and purchases is written to backend/backups first.
 */
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import mongoose from "mongoose";
import dotenv from "dotenv";
dotenv.config();

import { Supplier } from "../src/models/supplier.model.js";
import { Purchase } from "../src/models/purchase.model.js";
import { PurchaseReturn } from "../src/models/purchaseReturn.model.js";
import { PartyPayment } from "../src/models/partyPayment.model.js";
import { reconcileSupplierWithPurchases } from "../src/utils/reconcileHelper.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const APPLY = process.argv.includes("--apply");
const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const storedNetOf = (s) => r2((s.openingBalance || 0) + (s.purchaseDue || 0) - (s.advanceBalance || 0));

// Same sources and the same de-duplication rules as GET /suppliers/:id/ledger
const ledgerNetOf = async (s) => {
  let net = r2(s.initialOpeningBalance ?? s.openingBalance ?? 0);
  const partyIds = new Set();
  const codes = new Set();
  const unlinked = new Map();
  const noteUnlinked = (invoice, pay) => {
    if (pay.partyPaymentId || pay.paymentCode) return;
    const list = unlinked.get(invoice) || [];
    list.push(Math.round((Number(pay.amount) || 0) * 100));
    unlinked.set(invoice, list);
  };

  const purchases = await Purchase.find({ supplierId: s._id }).select("purchaseCode grandTotal payments").lean();
  for (const p of purchases) {
    codes.add(p.purchaseCode);
    net += Number(p.grandTotal) || 0;
    for (const pay of p.payments || []) {
      if (pay.partyPaymentId) partyIds.add(String(pay.partyPaymentId));
      if (pay.paymentCode) codes.add(pay.paymentCode);
      noteUnlinked(p.purchaseCode, pay);
      net -= Number(pay.amount) || 0;
    }
  }

  const returns = await PurchaseReturn.find({ supplierId: s._id }).select("returnCode grandTotal payments").lean();
  for (const r of returns) {
    codes.add(r.returnCode);
    net -= Number(r.grandTotal) || 0;
    for (const rp of r.payments || []) {
      if (rp.partyPaymentId) partyIds.add(String(rp.partyPaymentId));
      if (rp.paymentCode) codes.add(rp.paymentCode);
      noteUnlinked(r.returnCode, rp);
      net += Number(rp.amount) || 0;
    }
  }

  const partyPayments = await PartyPayment.find({ partyId: s._id, partyType: "Supplier" }).lean();
  for (const pp of partyPayments) {
    if (partyIds.has(String(pp._id)) || (pp.paymentCode && codes.has(pp.paymentCode))) continue;
    const amt = Number(pp.amount) || 0;
    if (amt <= 0) continue;
    const twins = pp.referenceInvoiceNo ? unlinked.get(pp.referenceInvoiceNo) : null;
    if (twins) {
      const at = twins.indexOf(Math.round(amt * 100));
      if (at !== -1) {
        twins.splice(at, 1);
        continue;
      }
    }
    net += pp.direction === "Out" ? -amt : amt;
  }
  return r2(net);
};

if (!process.env.MONGODB_URI) {
  console.error("MONGODB_URI is not set (backend/.env)");
  process.exit(1);
}
await mongoose.connect(process.env.MONGODB_URI);
console.log(APPLY ? "=== APPLY MODE ===" : "=== DRY RUN (nothing is written) ===");

const suppliers = await Supplier.find({}).sort({ supplierCode: 1 });
const plan = [];
let staleMemos = 0;
for (const s of suppliers) {
  const stored = storedNetOf(s);
  const ledger = await ledgerNetOf(s);
  const memoDue = r2(
    (await Purchase.find({ supplierId: s._id }).select("dueAmount").lean()).reduce((t, p) => t + (Number(p.dueAmount) || 0), 0)
  );
  const memoGap = r2(memoDue - (Number(s.purchaseDue) || 0));
  if (Math.abs(memoGap) >= 0.005) staleMemos++;
  if (Math.abs(stored - ledger) < 0.005) {
    if (Math.abs(memoGap) >= 0.005) {
      console.log(
        `MEMO ${s.supplierCode} ${String(s.name).slice(0, 22).padEnd(22)} balance OK (${stored}); open memo dues ${memoDue} vs supplier purchase due ${s.purchaseDue} -> memo statuses are re-allocated automatically at server start`
      );
    }
    continue;
  }
  plan.push({ s, stored, ledger });
  console.log(
    `DIFF ${s.supplierCode} ${String(s.name).slice(0, 22).padEnd(22)} stored net=${stored} ledger net=${ledger} (difference ${r2(stored - ledger)})`
  );
}
console.log(
  `suppliers checked: ${suppliers.length}, list/ledger out of sync: ${plan.length}, suppliers whose memo statuses need re-allocation: ${staleMemos}`
);

let bad = 0;
if (APPLY && (plan.length || staleMemos)) {
  const backupDir = path.join(__dirname, "..", "backups");
  fs.mkdirSync(backupDir, { recursive: true });
  const file = path.join(backupDir, `supplier-balance-sync-${new Date().toISOString().replace(/[:.]/g, "-")}.json`);
  fs.writeFileSync(
    file,
    JSON.stringify(
      { takenAt: new Date().toISOString(), suppliers: await Supplier.find({}).lean(), purchases: await Purchase.find({}).lean() },
      null,
      2
    )
  );
  console.log(`Backup written: ${file}`);

  for (const p of plan) {
    const s = await Supplier.findById(p.s._id);
    if (p.ledger >= 0) {
      // keep as much of the remaining opening as the ledger still supports; the rest is memo due
      const opening = Math.min(Math.max(0, Number(s.openingBalance) || 0), p.ledger);
      s.openingBalance = r2(opening);
      s.purchaseDue = r2(p.ledger - opening);
      s.advanceBalance = 0;
    } else {
      s.openingBalance = 0;
      s.purchaseDue = 0;
      s.advanceBalance = r2(-p.ledger);
    }
    await s.save();
    await reconcileSupplierWithPurchases(s._id);
    const fresh = await Supplier.findById(s._id);
    const ok = Math.abs(storedNetOf(fresh) - (await ledgerNetOf(fresh))) < 0.005;
    if (!ok) bad++;
    console.log(
      `  ${ok ? "OK " : "BAD"} ${fresh.supplierCode}: opening=${fresh.openingBalance} purchaseDue=${fresh.purchaseDue} advance=${fresh.advanceBalance} (net ${storedNetOf(fresh)})`
    );
  }
  // Memo statuses (Paid / Partial / Unpaid) follow the supplier balance for EVERY supplier
  let memoFixed = 0;
  for (const s of suppliers) {
    const before = await Purchase.find({ supplierId: s._id }).select("dueAmount paymentStatus").lean();
    await reconcileSupplierWithPurchases(s._id);
    const after = await Purchase.find({ supplierId: s._id }).select("purchaseCode dueAmount paymentStatus").lean();
    const prev = new Map(before.map((p) => [String(p._id), p]));
    for (const p of after) {
      const old = prev.get(String(p._id));
      if (old && (old.paymentStatus !== p.paymentStatus || r2(old.dueAmount) !== r2(p.dueAmount))) {
        memoFixed++;
        console.log(`  MEMO ${s.supplierCode} ${p.purchaseCode}: ${old.paymentStatus} (due ${old.dueAmount}) -> ${p.paymentStatus} (due ${p.dueAmount})`);
      }
    }
    const fresh = await Supplier.findById(s._id);
    if (Math.abs(storedNetOf(fresh) - (await ledgerNetOf(fresh))) >= 0.005) {
      bad++;
      console.log(`  BAD ${fresh.supplierCode}: balance no longer matches the ledger after memo re-allocation`);
    }
  }
  console.log(`purchase memos re-allocated: ${memoFixed}`);
} else if (!APPLY && (plan.length || staleMemos)) {
  console.log("Run again with --apply to write these corrections (a backup is taken first).");
} else {
  console.log("Nothing to repair.");
}

await mongoose.disconnect();
if (bad) {
  console.error(`${bad} supplier(s) still out of sync after the repair`);
  process.exit(1);
}
