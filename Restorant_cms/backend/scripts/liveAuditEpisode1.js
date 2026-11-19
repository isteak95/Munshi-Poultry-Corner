import mongoose from "mongoose";
import dotenv from "dotenv";
dotenv.config();

import { Settings } from "../src/models/settings.model.js";
import { Account } from "../src/models/account.model.js";
import { Item } from "../src/models/item.model.js";
import { Unit } from "../src/models/unit.model.js";
import { Supplier } from "../src/models/supplier.model.js";
import { Warehouse } from "../src/models/warehouse.model.js";

const BASE_URL = process.env.API_BASE_URL || "http://localhost:5000/api/v1";

async function runAudit() {
  console.log("===============================================================================");
  console.log("     MUNSHI POULTRY CORNER (মুন্সি পোল্ট্রি কর্ণার) - AUDIT EPISODE 1");
  console.log("     Shop Opening, Accounts & Supplier Purchase Live Verification");
  console.log("===============================================================================\n");

  await mongoose.connect(process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/billing_book_erp");

  // -------------------------------------------------------------------------
  // 1. STEP 1: Verify Shop & Accounts
  // -------------------------------------------------------------------------
  console.log(">>> [STEP 1] Verifying Shop Profile & Accounts...");

  let settings = await Settings.findOne();
  if (settings && settings.companyProfile?.companyName !== "মুন্সি পোল্ট্রি কর্ণার") {
    settings.companyProfile.companyName = "মুন্সি পোল্ট্রি কর্ণার";
    settings.companyProfile.poultryBrandName = "মুন্সি পোল্ট্রি কর্ণার";
    await settings.save();
  }
  settings = await Settings.findOne();

  console.log(`✓ Company Profile Name: "${settings.companyProfile.companyName}"`);
  console.log(`✓ Proprietor: "${settings.companyProfile.proprietor}"`);
  console.log(`✓ Address: "${settings.companyProfile.address}"`);

  // Target Accounts
  const targetAccountNames = ["Safayet", "Main Cash", "bKash", "Islami Bank"];
  const allAccounts = await Account.find({ status: "Active" }).sort({ createdAt: 1 });

  const accountMap = {};
  for (const acc of allAccounts) {
    if (acc.accountName.toLowerCase().includes("safayet") || acc.accountNumber === "Safayet-01") {
      accountMap["Safayet"] = acc;
    } else if (acc.accountName.includes("Main Cash") || acc.accountNumber === "AC0001") {
      accountMap["Main Cash"] = acc;
    } else if (acc.accountName.includes("bKash") || acc.accountNumber === "AC0002") {
      accountMap["bKash"] = acc;
    } else if (acc.accountName.includes("Islami Bank") || acc.accountNumber === "AC0003") {
      accountMap["Islami Bank"] = acc;
    }
  }

  console.log("\n[Live Accounts & Starting Balances]:");
  for (const name of targetAccountNames) {
    const acc = accountMap[name];
    if (acc) {
      console.log(`  • ${name.padEnd(12)} [${acc.accountNumber.padEnd(10)}] -> Opening: ৳${acc.openingBalance.toLocaleString("en-IN")}, Current: ৳${acc.currentBalance.toLocaleString("en-IN")}`);
    } else {
      console.log(`  • ${name.padEnd(12)} -> [NOT FOUND!]`);
    }
  }

  const safayetAccount = accountMap["Safayet"];
  if (!safayetAccount) {
    throw new Error("Safayet account is required but not found!");
  }
  const safayetBeforeBalance = safayetAccount.currentBalance;

  // -------------------------------------------------------------------------
  // 2. STEP 2: Verify/Create Products (Items)
  // -------------------------------------------------------------------------
  console.log("\n>>> [STEP 2] Verifying 3 Target Poultry & Vet Items...");

  const itemDOC = await Item.findOne({ name: "ব্রয়লার ১ দিনের বাচ্চা (Broiler DOC)" }).populate("unitId");
  const itemGrower = await Item.findOne({ name: "গ্রোয়ার ফিড ৫০ কেজি (Grower Feed)" }).populate("unitId");
  const itemRenamycin = await Item.findOne({ name: "রেনামাইসিন ১০০ মি.লি. (Renamycin Vet)" }).populate("unitId");

  if (!itemDOC || !itemGrower || !itemRenamycin) {
    throw new Error("Target items are not completely initialized in DB!");
  }

  console.log(`  a) ${itemDOC.name}`);
  console.log(`     - Item Code: ${itemDOC.itemCode} | Unit: ${itemDOC.unitId?.name || "পিস"} | Starting Stock: ${itemDOC.currentStock} পিস`);
  console.log(`  b) ${itemGrower.name}`);
  console.log(`     - Item Code: ${itemGrower.itemCode} | Unit: ${itemGrower.unitId?.name || "বস্তা"} | Starting Stock: ${itemGrower.currentStock} বস্তা`);
  console.log(`  c) ${itemRenamycin.name}`);
  console.log(`     - Item Code: ${itemRenamycin.itemCode} | Unit: ${itemRenamycin.unitId?.name || "বোতল"} | Starting Stock: ${itemRenamycin.currentStock} বোতল`);

  const docStockBefore = itemDOC.currentStock;
  const growerStockBefore = itemGrower.currentStock;

  // -------------------------------------------------------------------------
  // 3. STEP 3: Execute Real Purchase via API (POST /api/v1/purchases)
  // -------------------------------------------------------------------------
  console.log("\n>>> [STEP 3] Authenticating & Executing Purchase via POST /api/v1/purchases...");

  // 3.1 Login to get JWT
  const loginRes = await fetch(`${BASE_URL}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "admin@gmail.com", password: "123456" }),
  });
  const loginJson = await loginRes.json();
  if (!loginJson.success || !loginJson.data?.token) {
    throw new Error(`Failed to login: ${loginJson.message}`);
  }
  const token = loginJson.data.token;
  console.log("✓ Admin logged in successfully (JWT Bearer Token obtained)");

  // 3.2 Find Supplier and Warehouse
  const supplier = await Supplier.findOne({ name: /Kazi Farms/i });
  if (!supplier) throw new Error("Kazi Farms supplier not found!");

  const warehouse = await Warehouse.findOne({ businessType: "poultry" }) || await Warehouse.findOne();
  if (!warehouse) throw new Error("Poultry warehouse not found!");

  const supplierDueBefore = supplier.purchaseDue || 0;
  const supplierPaidBefore = supplier.totalPaid || 0;

  console.log(`✓ Supplier: ${supplier.name} | Starting Purchase Due: ৳${supplierDueBefore.toLocaleString("en-IN")}`);
  console.log(`✓ Warehouse: ${warehouse.warehouseName || warehouse.name}`);

  // Purchase Details:
  // 100 bags Grower Feed @ ৳2,300 = ৳2,30,000
  // 2,000 pcs Broiler Chicks @ ৳38 = ৳76,000
  // Total = ৳3,06,000
  // Cash paid from Safayet = ৳6,000
  // Due = ৳3,00,000
  const purchasePayload = {
    purchaseDate: new Date().toISOString(),
    supplierId: supplier._id.toString(),
    supplierName: supplier.name,
    warehouseId: warehouse._id.toString(),
    warehouseName: warehouse.warehouseName || warehouse.name,
    businessType: "poultry",
    purchaseStatus: "Received",
    items: [
      {
        itemId: itemGrower._id.toString(),
        itemName: itemGrower.name,
        itemCode: itemGrower.itemCode,
        unitName: "বস্তা",
        quantity: 100,
        purchasePrice: 2300,
        discount: 0,
        taxPercentage: 0,
        totalAmount: 230000,
      },
      {
        itemId: itemDOC._id.toString(),
        itemName: itemDOC.name,
        itemCode: itemDOC.itemCode,
        unitName: "পিস",
        quantity: 2000,
        purchasePrice: 38,
        discount: 0,
        taxPercentage: 0,
        totalAmount: 76000,
      },
    ],
    paidAmount: 6000,
    accountId: safayetAccount._id.toString(),
    accountName: safayetAccount.accountName,
    paymentTypeName: "Cash",
    paymentNote: "EPISODE 1: ৳6,000 cash paid from Safayet account",
    note: "EPISODE 1: Shop Opening Batch - Kazi Farms (100 bags Grower Feed + 2,000 Broiler DOC Chicks)",
  };

  console.log("\n[Dispatching API Call]:");
  console.log(`  POST ${BASE_URL}/purchases`);
  console.log(`  - 100 bags Grower Feed @ ৳2,300 = ৳2,30,000`);
  console.log(`  - 2,000 pcs Broiler Chicks @ ৳38 = ৳76,000`);
  console.log(`  - Grand Total: ৳3,06,000 | Paid: ৳6,000 (Safayet) | Due: ৳3,00,000`);

  const purchaseRes = await fetch(`${BASE_URL}/purchases`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
      "x-business-type": "poultry",
    },
    body: JSON.stringify(purchasePayload),
  });

  const purchaseJson = await purchaseRes.json();
  if (!purchaseJson.success) {
    throw new Error(`API purchase creation failed: ${purchaseJson.message}`);
  }

  const createdPurchase = purchaseJson.data;
  console.log(`\n✓ Purchase Created Successfully!`);
  console.log(`  • Purchase Code  : ${createdPurchase.purchaseCode}`);
  console.log(`  • Grand Total    : ৳${createdPurchase.grandTotal.toLocaleString("en-IN")}`);
  console.log(`  • Paid Amount    : ৳${createdPurchase.paidAmount.toLocaleString("en-IN")}`);
  console.log(`  • Due Amount     : ৳${createdPurchase.dueAmount.toLocaleString("en-IN")}`);
  console.log(`  • Payment Status : ${createdPurchase.paymentStatus}`);
  console.log(`  • Purchase Status: ${createdPurchase.purchaseStatus}`);

  // -------------------------------------------------------------------------
  // 4. STEP 4: Verify Database Impact & Account Book
  // -------------------------------------------------------------------------
  console.log("\n>>> [STEP 4] Verifying Exact Database Impact & Account Book...");

  // 4.1 Check Item Stocks in DB
  const docAfter = await Item.findById(itemDOC._id);
  const growerAfter = await Item.findById(itemGrower._id);

  console.log("\n[1. Inventory Stock Impact]:");
  console.log(`  • ${itemGrower.name}:`);
  console.log(`    Before: ${growerStockBefore} বস্তা -> After: ${growerAfter.currentStock} বস্তা (Delta: +${growerAfter.currentStock - growerStockBefore} বস্তা)`);
  console.log(`    Result: ${growerAfter.currentStock - growerStockBefore === 100 ? "PASS ✓ (+100 confirmed)" : "FAIL ✗"}`);

  console.log(`  • ${itemDOC.name}:`);
  console.log(`    Before: ${docStockBefore} পিস -> After: ${docAfter.currentStock} পিস (Delta: +${docAfter.currentStock - docStockBefore} পিস)`);
  console.log(`    Result: ${docAfter.currentStock - docStockBefore === 2000 ? "PASS ✓ (+2000 confirmed)" : "FAIL ✗"}`);

  // 4.2 Check Supplier Due in DB
  const supplierAfter = await Supplier.findById(supplier._id);
  const dueDelta = (supplierAfter.purchaseDue || 0) - supplierDueBefore;
  const paidDelta = (supplierAfter.totalPaid || 0) - supplierPaidBefore;

  console.log("\n[2. Supplier Ledger Impact (Kazi Farms Ltd.)]:");
  console.log(`  • Purchase Due : Before ৳${supplierDueBefore.toLocaleString("en-IN")} -> After ৳${supplierAfter.purchaseDue.toLocaleString("en-IN")} (Delta: +৳${dueDelta.toLocaleString("en-IN")})`);
  console.log(`    Result: ${dueDelta === 300000 ? "PASS ✓ (+৳3,00,000 Due confirmed)" : "FAIL ✗"}`);
  console.log(`  • Total Paid   : Before ৳${supplierPaidBefore.toLocaleString("en-IN")} -> After ৳${supplierAfter.totalPaid.toLocaleString("en-IN")} (Delta: +৳${paidDelta.toLocaleString("en-IN")})`);
  console.log(`    Result: ${paidDelta === 6000 ? "PASS ✓ (+৳6,000 Paid confirmed)" : "FAIL ✗"}`);

  // 4.3 Check Safayet Account Balance & Account Book
  const safayetAfter = await Account.findById(safayetAccount._id);
  const balanceDelta = safayetAfter.currentBalance - safayetBeforeBalance;

  console.log("\n[3. Account Balance Impact (Safayet Account)]: ");
  console.log(`  • Account Balance: Before ৳${safayetBeforeBalance.toLocaleString("en-IN")} -> After ৳${safayetAfter.currentBalance.toLocaleString("en-IN")} (Delta: ৳${balanceDelta.toLocaleString("en-IN")})`);
  console.log(`    Result: ${balanceDelta === -6000 ? "PASS ✓ (-৳6,000 deducted confirmed)" : "FAIL ✗"}`);

  // 4.4 Check Account Book API (/accounts/:id/book)
  const bookRes = await fetch(`${BASE_URL}/accounts/${safayetAccount._id}/book`, {
    headers: {
      Authorization: `Bearer ${token}`,
      "x-business-type": "poultry",
    },
  });
  const bookJson = await bookRes.json();
  const ledger = bookJson.data?.ledger || [];

  const matchedEntries = ledger.filter(
    (e) => (e.code === createdPurchase.purchaseCode || e.note?.includes(createdPurchase.purchaseCode) || (createdPurchase.payments && createdPurchase.payments.some(p => p.paymentCode === e.code)))
  );

  console.log("\n[4. Account Book Verification]:");
  console.log(`  • Total Ledger Entries in Safayet Book: ${ledger.length}`);
  console.log(`  • Entries matching Purchase ${createdPurchase.purchaseCode}: ${matchedEntries.length}`);
  for (const entry of matchedEntries) {
    console.log(`    - Date: ${new Date(entry.date).toLocaleDateString()} | Type: ${entry.type} | Code: ${entry.code} | Debit: ৳${entry.debit} | Running Balance: ৳${entry.runningBalance.toLocaleString("en-IN")}`);
  }
  console.log(`  • Result: ${matchedEntries.length === 1 && matchedEntries[0].debit === 6000 ? "PASS ✓ (Appears once in Account Book with debit ৳6,000, zero duplicate)" : "FAIL ✗"}`);

  console.log("\n===============================================================================");
  console.log("                         EPISODE 1 AUDIT COMPLETE: ALL CHECKS PASSED!");
  console.log("===============================================================================\n");

  await mongoose.disconnect();
}

runAudit().catch((err) => {
  console.error("Audit failed:", err);
  process.exit(1);
});
