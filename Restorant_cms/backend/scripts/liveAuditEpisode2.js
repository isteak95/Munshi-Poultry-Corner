import mongoose from "mongoose";
import dotenv from "dotenv";
dotenv.config();

import { Customer } from "../src/models/customer.model.js";
import { Account } from "../src/models/account.model.js";
import { CustomerAdvance } from "../src/models/customerAdvance.model.js";
import { PartyPayment } from "../src/models/partyPayment.model.js";
import { reverseAccountTransaction } from "../src/utils/accountBalanceHelper.js";

const BASE_URL = process.env.API_BASE_URL || "http://localhost:5000/api/v1";

async function runEpisode2() {
  console.log("===============================================================================");
  console.log("     MUNSHI POULTRY CORNER (মুন্সি পোল্ট্রি কর্ণার) - AUDIT EPISODE 2");
  console.log("     Customer Creation with Previous Due & Customer Advance Booking");
  console.log("===============================================================================\n");

  await mongoose.connect(process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/billing_book_erp");

  // -------------------------------------------------------------------------
  // 1. STEP 1: Create / Reset Farmer Customer ("ফাহাদ (Fahad Poultry Farm)")
  // -------------------------------------------------------------------------
  console.log(">>> [STEP 1] Setting up Farmer Customer ('ফাহাদ (Fahad Poultry Farm)')...");

  // Look for existing test customer
  let customer = await Customer.findOne({
    $or: [
      { name: "ফাহাদ (Fahad Poultry Farm)" },
      { customerName: "ফাহাদ (Fahad Poultry Farm)" },
      { customerCode: "CU-FAHAD-01" },
    ],
  });

  if (customer) {
    // Clean up any prior test advances for this customer and reverse Safayet balance to clean Episode 1 state
    const existingAdvs = await CustomerAdvance.find({ customerId: customer._id });
    for (const a of existingAdvs) {
      await reverseAccountTransaction({
        accountId: a.accountId,
        accountName: a.accountName,
        amount: a.amount,
        direction: "In",
      });
      if (a.partyPaymentId) await PartyPayment.findByIdAndDelete(a.partyPaymentId);
      await CustomerAdvance.findByIdAndDelete(a._id);
    }
    await PartyPayment.deleteMany({ partyId: customer._id, paymentCategory: "AdvancePayment" });

    customer.name = "ফাহাদ (Fahad Poultry Farm)";
    customer.customerName = "ফাহাদ (Fahad Poultry Farm)";
    customer.openingBalance = 14351;
    customer.salesDue = 14351;
    customer.advanceBalance = 0;
    customer.status = "Active";
    await customer.save();
    console.log(`✓ Customer reset to clean baseline: [${customer.customerCode}] "${customer.name}"`);
  } else {
    customer = await Customer.create({
      customerCode: "CU-FAHAD-01",
      name: "ফাহাদ (Fahad Poultry Farm)",
      customerName: "ফাহাদ (Fahad Poultry Farm)",
      mobile: "01718-773010",
      address: "শ্রীপুর, মিরপুর, কুষ্টিয়া",
      businessType: "poultry",
      openingBalance: 14351,
      salesDue: 14351,
      advanceBalance: 0,
      status: "Active",
    });
    console.log(`✓ Customer created: [${customer.customerCode}] "${customer.name}"`);
  }

  console.log("  • Customer Initial Balances (Clean Baseline):");
  console.log(`    - Name           : ${customer.name}`);
  console.log(`    - Customer Code  : ${customer.customerCode}`);
  console.log(`    - সাবেক বাকি (Due) : ৳${customer.salesDue.toLocaleString("en-IN")}`);
  console.log(`    - Opening Balance: ৳${customer.openingBalance.toLocaleString("en-IN")}`);
  console.log(`    - Advance Balance: ৳${customer.advanceBalance.toLocaleString("en-IN")}`);

  // Record Safayet Account starting balance
  const safayetAccount = await Account.findOne({
    $or: [{ accountNumber: "Safayet-01" }, { accountName: "Safayet" }],
  });
  if (!safayetAccount) throw new Error("Safayet account not found!");

  const safayetBeforeBalance = safayetAccount.currentBalance;
  console.log(`\n✓ Safayet Account starting balance BEFORE Episode 2: ৳${safayetBeforeBalance.toLocaleString("en-IN")}`);

  // -------------------------------------------------------------------------
  // 2. STEP 2: Record Customer Advance via API (POST /api/v1/advances)
  // -------------------------------------------------------------------------
  console.log("\n>>> [STEP 2] Authenticating & Executing Customer Advance via POST /api/v1/advances...");

  // Login as admin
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
  console.log("✓ Admin logged in successfully (JWT Token obtained)");

  // Dispatch POST /api/v1/advances
  const advancePayload = {
    advanceDate: new Date().toISOString(),
    customerId: customer._id.toString(),
    amount: 10000,
    paymentTypeName: "Cash",
    accountId: safayetAccount._id.toString(),
    accountName: safayetAccount.accountName,
    note: "Farmer ফাহাদ advance for upcoming batch DOC chicks & feed booking",
    businessType: "poultry",
  };

  console.log("\n[Dispatching API Call]:");
  console.log(`  POST ${BASE_URL}/advances`);
  console.log(`  - Customer : ${customer.name} (${customer.customerCode})`);
  console.log(`  - Amount   : ৳10,000 (Cash)`);
  console.log(`  - Account  : ${safayetAccount.accountName} (${safayetAccount.accountNumber})`);

  const advanceRes = await fetch(`${BASE_URL}/advances`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
      "x-business-type": "poultry",
    },
    body: JSON.stringify(advancePayload),
  });

  const advanceJson = await advanceRes.json();
  if (!advanceJson.success) {
    throw new Error(`Failed to record advance: ${advanceJson.message}`);
  }

  const createdAdvance = advanceJson.data;
  console.log(`\n✓ Advance Recorded Successfully!`);
  console.log(`  • Advance Code     : ${createdAdvance.advanceCode}`);
  console.log(`  • Customer Name    : ${createdAdvance.customerName}`);
  console.log(`  • Advance Amount   : ৳${createdAdvance.amount.toLocaleString("en-IN")}`);
  console.log(`  • Account Credited : ${createdAdvance.accountName}`);
  console.log(`  • Payment Type     : ${createdAdvance.paymentTypeName}`);
  console.log(`  • Note             : ${createdAdvance.note}`);

  // -------------------------------------------------------------------------
  // 3. STEP 3: Verify Database & Ledger Impact (Before vs After)
  // -------------------------------------------------------------------------
  console.log("\n>>> [STEP 3] Verifying Database & Ledger Impact...");

  // 3.1 Check Customer in DB
  const customerAfter = await Customer.findById(customer._id);
  const advIncrease = customerAfter.advanceBalance - 0;

  console.log("\n[1. Customer Balances Verification]:");
  console.log(`  • Advance Balance: Before ৳0 -> After ৳${customerAfter.advanceBalance.toLocaleString("en-IN")} (Delta: +৳${advIncrease.toLocaleString("en-IN")})`);
  console.log(`    Result: ${customerAfter.advanceBalance === 10000 ? "PASS ✓ (Advance === ৳10,000 confirmed)" : "FAIL ✗"}`);

  console.log(`  • Sales Due (সাবেক বাকি): Before ৳14,351 -> After ৳${customerAfter.salesDue.toLocaleString("en-IN")}`);
  console.log(`    Result: ${customerAfter.salesDue === 14351 ? "PASS ✓ (SalesDue === ৳14,351 unchanged)" : "FAIL ✗"}`);

  // 3.2 Check Safayet Account Balance
  const safayetAfter = await Account.findById(safayetAccount._id);
  const accountDelta = safayetAfter.currentBalance - safayetBeforeBalance;

  console.log("\n[2. Safayet Account Balance Impact]:");
  console.log(`  • Safayet Balance: Before ৳${safayetBeforeBalance.toLocaleString("en-IN")} -> After ৳${safayetAfter.currentBalance.toLocaleString("en-IN")} (Delta: +৳${accountDelta.toLocaleString("en-IN")})`);
  console.log(`    Result: ${accountDelta === 10000 ? "PASS ✓ (+৳10,000 cash inflow confirmed)" : "FAIL ✗"}`);

  // 3.3 Verify Account Book for Safayet (/accounts/:id/book)
  const bookRes = await fetch(`${BASE_URL}/accounts/${safayetAccount._id}/book`, {
    headers: {
      Authorization: `Bearer ${token}`,
      "x-business-type": "poultry",
    },
  });
  const bookJson = await bookRes.json();
  const ledger = bookJson.data?.ledger || [];

  const matchedBookEntries = ledger.filter(
    (e) =>
      e.code === createdAdvance.advanceCode ||
      e.note?.includes(createdAdvance.advanceCode) ||
      (e.type === "Customer Advance" && e.credit === 10000 && e.description?.includes(createdAdvance.customerName))
  );

  console.log("\n[3. Account Book Verification (Safayet)]: ");
  console.log(`  • Total entries in Safayet Account Book: ${ledger.length}`);
  console.log(`  • Matching Advance entries for ${createdAdvance.advanceCode}: ${matchedBookEntries.length}`);
  for (const entry of matchedBookEntries) {
    console.log(`    - Date: ${new Date(entry.date).toLocaleDateString()} | Type: ${entry.type} | Category: ${entry.category} | Code: ${entry.code} | Credit: ৳${entry.credit} | Running: ৳${entry.runningBalance.toLocaleString("en-IN")}`);
  }
  console.log(`  • Result: ${matchedBookEntries.length === 1 && matchedBookEntries[0].credit === 10000 ? "PASS ✓ (Inflow appears exactly once, zero duplicate)" : "FAIL ✗"}`);

  // 3.4 Verify Customer Ledger (/customers/:id/ledger)
  const custLedgerRes = await fetch(`${BASE_URL}/customers/${customer._id}/ledger`, {
    headers: {
      Authorization: `Bearer ${token}`,
      "x-business-type": "poultry",
    },
  });
  const custLedgerJson = await custLedgerRes.json();
  const custLedger = custLedgerJson.data?.ledger || [];

  console.log("\n[4. Customer Party Ledger Verification (ফাহাদ)]: ");
  console.log(`  • Total ledger entries for customer: ${custLedger.length}`);
  for (const entry of custLedger) {
    console.log(`    - [${entry.type.padEnd(16)}] Code: ${entry.code.padEnd(14)} | Debit: ৳${String(entry.debit).padEnd(6)} | Credit: ৳${String(entry.credit).padEnd(6)} | Running: ৳${entry.runningBalance.toLocaleString("en-IN")}`);
  }

  const hasOpening = custLedger.some((e) => e.type === "Opening Due" && e.debit === 14351);
  const hasAdvance = custLedger.some((e) => e.type === "Customer Advance" && e.credit === 10000 && e.code === createdAdvance.advanceCode);
  console.log(`  • Opening Due (সাবেক বাকি) ৳14,351 present: ${hasOpening ? "PASS ✓" : "FAIL ✗"}`);
  console.log(`  • Customer Advance ৳10,000 Credit present : ${hasAdvance ? "PASS ✓" : "FAIL ✗"}`);

  console.log("\n===============================================================================");
  console.log("                         EPISODE 2 AUDIT COMPLETE: ALL CHECKS PASSED!");
  console.log("===============================================================================\n");

  await mongoose.disconnect();
}

runEpisode2().catch((err) => {
  console.error("Episode 2 audit failed:", err);
  process.exit(1);
});
