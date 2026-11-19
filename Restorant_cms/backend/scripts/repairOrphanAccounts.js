/**
 * Repairs orphaned Cashbox / Account records.
 *
 * Super Admin used to create cashboxes with adminId = null even when a warehouse of a client
 * company was selected, so the company's Admin and Managers could never see them. This script:
 *   1. sets adminId from the bound warehouse's adminId (accounts with a warehouse but no adminId)
 *   2. refreshes the copied warehouseName when the warehouse was renamed later
 * Company-wide orphans (no warehouse, no adminId) cannot be attributed automatically - they are
 * listed so Super Admin can assign them a warehouse in the Account form.
 *
 * Usage (from /backend):
 *   node scripts/repairOrphanAccounts.js           -> dry run, prints what would change
 *   node scripts/repairOrphanAccounts.js --apply   -> writes the changes
 */
import mongoose from "mongoose";
import dotenv from "dotenv";
dotenv.config();

import { Account } from "../src/models/account.model.js";
import { Warehouse } from "../src/models/warehouse.model.js";

const APPLY = process.argv.includes("--apply");

async function run() {
  await mongoose.connect(process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/billing_book_erp");
  console.log(`Connected to MongoDB (${APPLY ? "APPLY" : "DRY RUN"})\n`);

  const accounts = await Account.find({ warehouseId: { $ne: null } })
    .select("accountNumber accountName adminId warehouseId warehouseName")
    .lean();
  const whIds = [...new Set(accounts.map((a) => String(a.warehouseId)))];
  const warehouses = await Warehouse.find({ _id: { $in: whIds } }).select("name adminId").lean();
  const whById = new Map(warehouses.map((w) => [String(w._id), w]));

  let adminFixed = 0;
  let nameFixed = 0;
  for (const acc of accounts) {
    const wh = whById.get(String(acc.warehouseId));
    if (!wh) {
      console.log(`! ${acc.accountNumber} "${acc.accountName}": warehouse ${acc.warehouseId} no longer exists`);
      continue;
    }
    const set = {};
    if (!acc.adminId && wh.adminId) {
      set.adminId = wh.adminId;
      adminFixed++;
    }
    if (wh.name && acc.warehouseName !== wh.name) {
      set.warehouseName = wh.name;
      nameFixed++;
    }
    if (Object.keys(set).length === 0) continue;
    console.log(
      `~ ${acc.accountNumber} "${acc.accountName}": ` +
        Object.entries(set).map(([k, v]) => `${k} -> ${v}`).join(", ")
    );
    if (APPLY) await Account.updateOne({ _id: acc._id }, { $set: set });
  }

  const companyWideOrphans = await Account.find({
    $and: [
      { $or: [{ adminId: null }, { adminId: { $exists: false } }] },
      { $or: [{ warehouseId: null }, { warehouseId: { $exists: false } }] },
    ],
  })
    .select("accountNumber accountName createdBy")
    .lean();

  console.log(`\nadminId repaired from warehouse : ${adminFixed}`);
  console.log(`warehouseName refreshed        : ${nameFixed}`);
  console.log(`company-wide orphans (manual)  : ${companyWideOrphans.length}`);
  for (const a of companyWideOrphans) {
    console.log(`  - ${a.accountNumber} "${a.accountName}" (no warehouse, no company)`);
  }
  if (companyWideOrphans.length) {
    console.log(
      "  Note: the primary admin (admin@gmail.com) still sees these as legacy data. To give one to\n" +
        "  another company, open it as Super Admin and select that company's warehouse."
    );
  }
  if (!APPLY) console.log("\nDry run only. Re-run with --apply to write the changes.");
  await mongoose.disconnect();
}

run().catch((err) => {
  console.error("Repair Error:", err);
  process.exit(1);
});
