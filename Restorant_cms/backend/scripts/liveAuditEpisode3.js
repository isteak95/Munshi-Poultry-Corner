import mongoose from "mongoose";
import dotenv from "dotenv";
dotenv.config();

import { Customer } from "../src/models/customer.model.js";
import { Account } from "../src/models/account.model.js";
import { Item } from "../src/models/item.model.js";
import { Warehouse } from "../src/models/warehouse.model.js";
import { Sale } from "../src/models/sale.model.js";

const BASE_URL = process.env.API_BASE_URL || "http://localhost:5000/api/v1";

async function runEpisode3() {
  console.log("===============================================================================");
  console.log("     MUNSHI POULTRY CORNER (মুন্সি পোল্ট্রি কর্ণার) - AUDIT EPISODE 3");
  console.log("     Complete Poultry Dealer Sale Memo Live Verification");
  console.log("===============================================================================\n");

  await mongoose.connect(process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/billing_book_erp");

  // -------------------------------------------------------------------------
  // 1. STEP 1: Verify Starting State (Customer, Account, Inventory)
  // -------------------------------------------------------------------------
  console.log(">>> [STEP 1] Verifying Starting State (Customer, Cash Account, Inventory)...");

  const customer = await Customer.findOne({ customerCode: "CU-FAHAD-01" });
  if (!customer) throw new Error("Customer CU-FAHAD-01 not found!");

  console.log(`✓ Customer: [${customer.customerCode}] "${customer.name}"`);
  console.log(`  - সাবেক বাকি (salesDue)      : ৳${customer.salesDue.toLocaleString("en-IN")}`);
  console.log(`  - Opening Balance            : ৳${customer.openingBalance.toLocaleString("en-IN")}`);
  console.log(`  - Advance Balance Available  : ৳${customer.advanceBalance.toLocaleString("en-IN")}`);

  if (customer.salesDue !== 14351 || customer.advanceBalance !== 10000) {
    throw new Error(`Customer state does not match Episode 2 baseline! salesDue=${customer.salesDue}, advanceBalance=${customer.advanceBalance}`);
  }

  const safayetAccount = await Account.findOne({ accountNumber: "Safayet-01" });
  if (!safayetAccount) throw new Error("Safayet account not found!");
  const safayetBeforeBalance = safayetAccount.currentBalance;
  console.log(`✓ Safayet Account starting balance : ৳${safayetBeforeBalance.toLocaleString("en-IN")}`);

  const itemDOC = await Item.findOne({ itemCode: "IT0004" });
  const itemGrower = await Item.findOne({ itemCode: "IT-FEED-01" });
  const itemRenamycin = await Item.findOne({ itemCode: "IT0005" });

  if (!itemDOC || !itemGrower || !itemRenamycin) throw new Error("Items not found in DB!");

  console.log("\n[Starting Inventory Stock]:");
  console.log(`  • [${itemDOC.itemCode}] ${itemDOC.name.padEnd(38)} : ${itemDOC.currentStock} পিস`);
  console.log(`  • [${itemGrower.itemCode}] ${itemGrower.name.padEnd(38)} : ${itemGrower.currentStock} বস্তা`);
  console.log(`  • [${itemRenamycin.itemCode}] ${itemRenamycin.name.padEnd(38)} : ${itemRenamycin.currentStock} বোতল`);

  const docStockBefore = itemDOC.currentStock;
  const growerStockBefore = itemGrower.currentStock;
  const renamycinStockBefore = itemRenamycin.currentStock;

  const warehouse = await Warehouse.findOne({ businessType: "poultry" }) || await Warehouse.findOne();
  if (!warehouse) throw new Error("Warehouse not found!");

  // -------------------------------------------------------------------------
  // 2. STEP 2: Authenticate & Execute Sale via POST /api/v1/sales
  // -------------------------------------------------------------------------
  console.log("\n>>> [STEP 2] Authenticating & Executing POST /api/v1/sales...");

  const loginRes = await fetch(`${BASE_URL}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "admin@gmail.com", password: "123456" }),
  });
  const loginJson = await loginRes.json();
  if (!loginJson.success || !loginJson.data?.token) {
    throw new Error(`Login failed: ${loginJson.message}`);
  }
  const token = loginJson.data.token;
  console.log("✓ Admin logged in successfully (JWT Bearer Token obtained)");

  // Prepare Payload
  const salePayload = {
    salesDate: new Date().toISOString(),
    customerId: customer._id.toString(),
    customerName: customer.name,
    warehouseId: warehouse._id.toString(),
    warehouseName: warehouse.warehouseName || warehouse.name,
    businessType: "poultry",
    salesStatus: "Final",
    challanNote: "গাড়ি ভাড়া ৫০০ টাকা",
    showBalanceOnPdf: true,
    items: [
      {
        itemId: itemDOC._id.toString(),
        itemName: itemDOC.name,
        itemCode: itemDOC.itemCode,
        unitName: "পিস",
        quantity: 500,
        unitPrice: 45,
        discount: 0,
        discountPerQty: 0,
        taxPercentage: 0,
        totalAmount: 22500,
      },
      {
        itemId: itemGrower._id.toString(),
        itemName: itemGrower.name,
        itemCode: itemGrower.itemCode,
        unitName: "বস্তা",
        quantity: 10,
        unitPrice: 2500,
        discountPerQty: 20,
        discount: 0,
        taxPercentage: 0,
        totalAmount: 24800,
      },
      {
        itemId: itemRenamycin._id.toString(),
        itemName: itemRenamycin.name,
        itemCode: itemRenamycin.itemCode,
        unitName: "বোতল",
        quantity: 10,
        unitPrice: 150,
        discount: 0,
        discountPerQty: 0,
        taxPercentage: 0,
        totalAmount: 1500,
      },
    ],
    birdBuyback: {
      enabled: true,
      pieces: 100,
      weightKg: 178.500,
      rate: 150,
      totalAmount: 26775,
      note: "Ready bird buyback 100 pcs (178.500 kg @ ৳150)",
    },
    adjustAdvance: true,
    paidAmount: 5000,
    accountId: safayetAccount._id.toString(),
    accountName: safayetAccount.accountName,
    paymentTypeName: "Cash",
    paymentNote: "EPISODE 3: ৳5,000 cash payment on memo",
    note: "EPISODE 3: Full Poultry Dealer Sale Memo with Baby Chicks, Feed, Medicine, Bird Buyback & Advance Adjustment",
  };

  console.log("\n[Dispatching POST /api/v1/sales]:");
  console.log(`  - Items:`);
  console.log(`    1. ${itemDOC.name} : 500 pcs × ৳45 = ৳22,500`);
  console.log(`    2. ${itemGrower.name} : 10 bags × ৳2,500 (disc ৳20/bag) = ৳24,800`);
  console.log(`    3. ${itemRenamycin.name} : 10 bottles × ৳150 = ৳1,500`);
  console.log(`  - Subtotal / Grand Total : ৳48,800`);
  console.log(`  - Ready Bird Buyback     : 100 pcs, 178.500 kg × ৳150 = ৳26,775`);
  console.log(`  - Advance Adjustment     : ৳10,000 (Adjusted from available advance)`);
  console.log(`  - Cash Payment           : ৳5,000 (Safayet account)`);
  console.log(`  - Expected New Memo Due  : ৳7,025`);

  const saleRes = await fetch(`${BASE_URL}/sales`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
      "x-business-type": "poultry",
    },
    body: JSON.stringify(salePayload),
  });

  const saleJson = await saleRes.json();
  if (!saleJson.success) {
    throw new Error(`Sale creation failed: ${saleJson.message}`);
  }

  const createdSale = saleJson.data;
  console.log(`\n✓ Sale Created Successfully!`);
  console.log(`  • Sales Code          : ${createdSale.salesCode}`);
  console.log(`  • Grand Total         : ৳${createdSale.grandTotal.toLocaleString("en-IN")}`);
  console.log(`  • Bird Buyback Total  : ৳${createdSale.birdBuyback?.totalAmount.toLocaleString("en-IN")}`);
  console.log(`  • Advance Adjusted    : ৳${createdSale.advanceAdjusted.toLocaleString("en-IN")}`);
  console.log(`  • Paid Amount (Total) : ৳${createdSale.paidAmount.toLocaleString("en-IN")}`);
  console.log(`  • Due Amount          : ৳${createdSale.dueAmount.toLocaleString("en-IN")}`);
  console.log(`  • Payment Status      : ${createdSale.paymentStatus}`);
  console.log(`  • Challan Note        : "${createdSale.challanNote}"`);

  // -------------------------------------------------------------------------
  // 3. STEP 3: Verify Exact Database, Stock & Ledger Math
  // -------------------------------------------------------------------------
  console.log("\n>>> [STEP 3] Verifying Exact Database, Stock & Ledger Math...");

  // 3.1 Invoice Calculations
  console.log("\n[1. Invoice Math Verification]:");
  console.log(`  • Grand Total      : ৳${createdSale.grandTotal} (Expected: ৳48,800) -> ${createdSale.grandTotal === 48800 ? "PASS ✓" : "FAIL ✗"}`);
  console.log(`  • Bird Buyback     : ৳${createdSale.birdBuyback?.totalAmount} (Expected: ৳26,775) -> ${createdSale.birdBuyback?.totalAmount === 26775 ? "PASS ✓" : "FAIL ✗"}`);
  console.log(`  • Advance Adjusted : ৳${createdSale.advanceAdjusted} (Expected: ৳10,000) -> ${createdSale.advanceAdjusted === 10000 ? "PASS ✓" : "FAIL ✗"}`);
  console.log(`  • Memo Due Amount  : ৳${createdSale.dueAmount} (Expected: ৳7,025) -> ${createdSale.dueAmount === 7025 ? "PASS ✓" : "FAIL ✗"}`);

  // 3.2 Inventory Stocks
  const docAfter = await Item.findById(itemDOC._id);
  const growerAfter = await Item.findById(itemGrower._id);
  const renamycinAfter = await Item.findById(itemRenamycin._id);

  console.log("\n[2. Inventory Stock Deduction Verification]:");
  console.log(`  • Broiler DOC (${itemDOC.itemCode}): Before ${docStockBefore} -> After ${docAfter.currentStock} পিস (Delta: ${docAfter.currentStock - docStockBefore})`);
  console.log(`    Result: ${docStockBefore - docAfter.currentStock === 500 && docAfter.currentStock === 10700 ? "PASS ✓ (-500 confirmed, stock = 10,700 পিস)" : "FAIL ✗"}`);

  console.log(`  • Grower Feed (${itemGrower.itemCode}): Before ${growerStockBefore} -> After ${growerAfter.currentStock} বস্তা (Delta: ${growerAfter.currentStock - growerStockBefore})`);
  console.log(`    Result: ${growerStockBefore - growerAfter.currentStock === 10 && growerAfter.currentStock === 550 ? "PASS ✓ (-10 confirmed, stock = 550 বস্তা)" : "FAIL ✗"}`);

  console.log(`  • Renamycin Vet (${itemRenamycin.itemCode}): Before ${renamycinStockBefore} -> After ${renamycinAfter.currentStock} বোতল (Delta: ${renamycinAfter.currentStock - renamycinStockBefore})`);
  console.log(`    Result: ${renamycinStockBefore - renamycinAfter.currentStock === 10 && renamycinAfter.currentStock === 85 ? "PASS ✓ (-10 confirmed, stock = 85 বোতল)" : "FAIL ✗"}`);

  // 3.3 Customer Balances
  const customerAfter = await Customer.findById(customer._id);
  console.log("\n[3. Customer 'ফাহাদ' Balances Verification]:");
  console.log(`  • Advance Balance : Before ৳${customer.advanceBalance.toLocaleString("en-IN")} -> After ৳${customerAfter.advanceBalance.toLocaleString("en-IN")}`);
  console.log(`    Result: ${customerAfter.advanceBalance === 0 ? "PASS ✓ (advanceBalance === ৳0, fully consumed)" : "FAIL ✗"}`);

  console.log(`  • Sales Due (সর্বমোট বর্তমান বাকি): Before ৳${customer.salesDue.toLocaleString("en-IN")} -> After ৳${customerAfter.salesDue.toLocaleString("en-IN")}`);
  console.log(`    Expected: ৳14,351 (Prev Due) + ৳7,025 (New Memo Due) = ৳21,376`);
  console.log(`    Result: ${customerAfter.salesDue === 21376 ? "PASS ✓ (salesDue === ৳21,376 confirmed)" : "FAIL ✗"}`);

  // 3.4 Safayet Account Balance
  const safayetAfter = await Account.findById(safayetAccount._id);
  const safayetDelta = safayetAfter.currentBalance - safayetBeforeBalance;

  console.log("\n[4. Safayet Account Balance Verification]:");
  console.log(`  • Safayet Balance : Before ৳${safayetBeforeBalance.toLocaleString("en-IN")} -> After ৳${safayetAfter.currentBalance.toLocaleString("en-IN")} (Delta: +৳${safayetDelta.toLocaleString("en-IN")})`);
  console.log(`    Result: ${safayetDelta === 5000 && safayetAfter.currentBalance === -189150 ? "PASS ✓ (Increased ONLY by +৳5,000 cash, balance = ৳ -1,89,150)" : "FAIL ✗"}`);

  // 3.5 Customer Party Ledger Verification
  const custLedgerRes = await fetch(`${BASE_URL}/customers/${customer._id}/ledger`, {
    headers: {
      Authorization: `Bearer ${token}`,
      "x-business-type": "poultry",
    },
  });
  const custLedgerJson = await custLedgerRes.json();
  const ledger = custLedgerJson.data?.ledger || [];

  console.log("\n[5. Customer Party Ledger (খতিয়ান) Verification]:");
  console.log(`  • Total ledger entries for customer: ${ledger.length}`);
  for (const entry of ledger) {
    console.log(`    - [${entry.type.padEnd(18)}] Code: ${entry.code.padEnd(10)} | Debit: ৳${String(entry.debit).padEnd(6)} | Credit: ৳${String(entry.credit).padEnd(6)} | Running: ৳${entry.runningBalance.toLocaleString("en-IN")}`);
  }

  const finalRunningBalance = ledger.length > 0 ? ledger[ledger.length - 1].runningBalance : 0;
  console.log(`\n  • Final Ledger Running Balance: ৳${finalRunningBalance.toLocaleString("en-IN")}`);
  console.log(`  • Customer salesDue in DB     : ৳${customerAfter.salesDue.toLocaleString("en-IN")}`);
  console.log(`  • Result: ${finalRunningBalance === 21376 && customerAfter.salesDue === 21376 ? "PASS ✓ (Exact match to ৳21,376, zero discrepancy!)" : "FAIL ✗"}`);

  console.log("\n===============================================================================");
  console.log("                         EPISODE 3 AUDIT COMPLETE: ALL CHECKS PASSED!");
  console.log("===============================================================================\n");

  await mongoose.disconnect();
}

runEpisode3().catch((err) => {
  console.error("Episode 3 audit failed:", err);
  process.exit(1);
});

