// READ-ONLY audit: which customers/suppliers carry fake allocation rows, and what the ledger
// identity (stored opening + rows == live balance) looks like for each.
import mongoose from "mongoose";
import dotenv from "dotenv";
dotenv.config();
import { Customer } from "../src/models/customer.model.js";
import { Supplier } from "../src/models/supplier.model.js";
import { Sale } from "../src/models/sale.model.js";
import { buildCustomerLedgerEntries } from "../src/controllers/customer.controller.js";
import { isLegacyAllocationPayment } from "../src/utils/reconcileHelper.js";

const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

await mongoose.connect(process.env.MONGODB_URI);

const customers = await Customer.find({}).sort({ customerCode: 1 });
console.log(`Customers: ${customers.length}`);
let flagged = 0;
for (const c of customers) {
  const sales = await Sale.find({ customerId: c._id }).lean();
  let legacy = 0;
  let autoNoCash = 0;
  for (const s of sales) {
    for (const p of s.payments || []) {
      if (isLegacyAllocationPayment(p)) {
        legacy++;
        if ((p.paymentTypeName || p.paymentType) === "Auto Payment Adjustment") autoNoCash++;
      }
    }
  }
  const entries = await buildCustomerLedgerEntries(c._id);
  const sumOther = r2(entries.reduce((s, e) => s + (Number(e.rawAmount) || 0), 0));
  const liveNet = r2((c.openingBalance || 0) + (c.salesDue || 0) - (c.advanceBalance || 0));
  const derivedInitial = r2(liveNet - sumOther);
  const stored = c.initialOpeningBalance;
  const flag = legacy > 0 || (stored != null && r2(stored + sumOther) !== liveNet);
  if (flag) flagged++;
  console.log(
    `${flag ? "!!" : "  "} ${c.customerCode} ${String(c.name).slice(0, 18).padEnd(18)} sales=${sales.length} legacyRows=${legacy} (auto=${autoNoCash}) ` +
      `opening=${c.openingBalance} due=${c.salesDue} adv=${c.advanceBalance} liveNet=${liveNet} ` +
      `rowsSum=${sumOther} derivedInitial=${derivedInitial} storedInitial=${stored ?? "-"}`
  );
}
console.log(`flagged customers: ${flagged}`);

const suppliers = await Supplier.find({}).sort({ supplierCode: 1 });
console.log(`Suppliers: ${suppliers.length} (stored initialOpeningBalance present on ${suppliers.filter((s) => s.initialOpeningBalance != null).length})`);

await mongoose.disconnect();
