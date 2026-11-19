/**
 * One-time data clean-up for the "Invoice Payment Method" rule: the only Invoice Payment Method is
 * "From Balance". Older memos stored whatever the dropdown defaulted to ("Cash", "Balance", ...).
 *
 * The memo's Payment Type ("From Balance" / "Cash / From Balance" ...) is computed from its real
 * payment rows, so this script changes no money, no balance and no ledger figure - it only rewrites
 * the stored invoice method label. It prints each memo with the Payment Type it will show.
 *
 * Usage (from /backend):
 *   node scripts/migrateInvoicePaymentType.js           -> dry run
 *   node scripts/migrateInvoicePaymentType.js --apply   -> writes the change
 */
import mongoose from "mongoose";
import dotenv from "dotenv";
dotenv.config();

import { Sale } from "../src/models/sale.model.js";
import { FROM_BALANCE, salePaymentType } from "../src/utils/salePaymentType.js";

const APPLY = process.argv.includes("--apply");

async function run() {
  await mongoose.connect(process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/billing_book_erp");
  console.log(`Connected to MongoDB (${APPLY ? "APPLY" : "DRY RUN"})\n`);

  const sales = await Sale.find({})
    .select("salesCode invoicePaymentTypeName invoicePaymentTypeId payments")
    .sort({ salesDate: 1, createdAt: 1 })
    .lean();

  const needsFix = (s) => s.invoicePaymentTypeName !== FROM_BALANCE || s.invoicePaymentTypeId;
  let toFix = 0;
  for (const s of sales) {
    const fix = needsFix(s);
    if (fix) toFix++;
    console.log(
      `${fix ? "~" : " "} ${String(s.salesCode || s._id).padEnd(10)} invoice method: ` +
        `${JSON.stringify(s.invoicePaymentTypeName ?? "")} -> "${FROM_BALANCE}"   Payment Type: ${salePaymentType(s)}`
    );
  }

  if (APPLY && toFix > 0) {
    const res = await Sale.updateMany(
      { $or: [{ invoicePaymentTypeName: { $ne: FROM_BALANCE } }, { invoicePaymentTypeId: { $ne: null } }] },
      { $set: { invoicePaymentTypeName: FROM_BALANCE, invoicePaymentTypeId: null } }
    );
    console.log(`\nUpdated memos: ${res.modifiedCount}`);
  }

  console.log(`\nMemos total: ${sales.length}   needing the label update: ${toFix}`);
  if (!APPLY) console.log("Dry run only. Re-run with --apply to write the change.");
  await mongoose.disconnect();
}

run().catch((err) => {
  console.error("Migration Error:", err);
  process.exit(1);
});
