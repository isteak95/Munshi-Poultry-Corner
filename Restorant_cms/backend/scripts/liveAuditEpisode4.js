import mongoose from "mongoose";
import dotenv from "dotenv";
dotenv.config();

import { Customer } from "../src/models/customer.model.js";
import { Supplier } from "../src/models/supplier.model.js";
import { Account } from "../src/models/account.model.js";
import { ExpenseCategory } from "../src/models/expenseCategory.model.js";
import { PartyPayment } from "../src/models/partyPayment.model.js";
import { Expense } from "../src/models/expense.model.js";
import { MoneyTransfer } from "../src/models/moneyTransfer.model.js";

const BASE_URL = process.env.API_BASE_URL || "http://localhost:5000/api/v1";

async function runEpisode4() {
  console.log("===============================================================================");
  console.log("     MUNSHI POULTRY CORNER (মুন্সি পোল্ট্রি কর্ণার) - AUDIT EPISODE 4");
  console.log("     Evening Closing: Due Collection, Expense, Bank Transfer & Reports");
  console.log("===============================================================================\n");

  await mongoose.connect(process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/billing_book_erp");

  // Check if previous run needs cleanup to return to Episode 3 exact baseline
  const customerCheck = await Customer.findOne({ customerCode: "CU-FAHAD-01" });
  if (customerCheck && customerCheck.salesDue === 20000) {
    console.log(">>> [RESET] Resetting Episode 4 actions back to Episode 3 baseline for clean execution...");
    await Customer.updateOne({ customerCode: "CU-FAHAD-01" }, { salesDue: 21376 });
    await Account.updateOne({ accountNumber: "AC0001" }, { currentBalance: 50000 });
    await Account.updateOne({ accountNumber: "ACC-4618" }, { currentBalance: 245000 });
    await PartyPayment.deleteMany({ paymentCode: "PAY0121" });
    await Expense.deleteMany({ expenseCode: "EX0007" });
    await MoneyTransfer.deleteMany({ transferCode: "MT0004" });
    console.log("✓ Reset completed.\n");
  }

  // -------------------------------------------------------------------------
  // 1. STEP 0: Verify Starting State (Customer & Accounts)
  // -------------------------------------------------------------------------
  console.log(">>> [STEP 0] Verifying Baseline State Before Evening Closing...");

  const customer = await Customer.findOne({ customerCode: "CU-FAHAD-01" });
  if (!customer) throw new Error("Customer CU-FAHAD-01 not found!");

  console.log(`✓ Customer: [${customer.customerCode}] "${customer.name}"`);
  console.log(`  - সাবেক বাকি / বর্তমান বাকি (salesDue) : ৳${customer.salesDue.toLocaleString("en-IN")}`);
  console.log(`  - Opening Balance                      : ৳${customer.openingBalance.toLocaleString("en-IN")}`);
  console.log(`  - Advance Balance Available            : ৳${customer.advanceBalance.toLocaleString("en-IN")}`);

  if (customer.salesDue !== 21376) {
    throw new Error(`Customer salesDue must be 21,376 from Episode 3! Found: ${customer.salesDue}`);
  }

  const mainCash = await Account.findOne({ accountNumber: "AC0001" });
  if (!mainCash) throw new Error("Main Cash account AC0001 not found!");
  const mainCashBefore = mainCash.currentBalance;
  console.log(`✓ [Main Cash] (${mainCash.accountNumber}) starting balance : ৳${mainCashBefore.toLocaleString("en-IN")}`);

  const islamiBank = await Account.findOne({ accountNumber: "ACC-4618" });
  if (!islamiBank) throw new Error("Islami Bank account ACC-4618 not found!");
  const islamiBankBefore = islamiBank.currentBalance;
  console.log(`✓ [Islami Bank] (${islamiBank.accountNumber}) starting balance : ৳${islamiBankBefore.toLocaleString("en-IN")}`);

  const safayet = await Account.findOne({ accountNumber: "Safayet-01" });
  if (!safayet) throw new Error("Safayet account not found!");
  console.log(`✓ [Safayet] (${safayet.accountNumber}) current balance : ৳${safayet.currentBalance.toLocaleString("en-IN")}`);

  // -------------------------------------------------------------------------
  // 2. Authenticate Admin User
  // -------------------------------------------------------------------------
  console.log("\n>>> Authenticating Admin for API calls...");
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
  const authHeaders = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${token}`,
  };
  console.log("✓ Admin Bearer token obtained.");

  // -------------------------------------------------------------------------
  // 3. STEP 1: Customer Due Collection (Receive Due)
  // -------------------------------------------------------------------------
  console.log("\n===============================================================================");
  console.log(">>> [STEP 1] Customer Due Collection (Receive Due: ৳1,376)");
  console.log("===============================================================================");
  console.log(`Farmer ফাহাদ pays ৳1,376 due in Cash to Main Cash counter (${mainCash.accountNumber}).`);

  const dueReceiveRes = await fetch(`${BASE_URL}/customers/${customer._id}/receive-due`, {
    method: "POST",
    headers: authHeaders,
    body: JSON.stringify({
      amount: 1376,
      accountId: mainCash._id.toString(),
      accountName: mainCash.accountName,
      paymentTypeName: "Cash",
      note: "Episode 4 Due Collection from Fahad",
    }),
  });
  const dueReceiveJson = await dueReceiveRes.json();
  if (!dueReceiveRes.ok || !dueReceiveJson.success) {
    throw new Error(`Due collection failed: ${JSON.stringify(dueReceiveJson)}`);
  }
  console.log("✓ POST /api/v1/customers/:id/receive-due SUCCESS!");
  console.log(`  Payment Code : ${dueReceiveJson.data?.payment?.paymentCode}`);
  console.log(`  Amount Paid  : ৳${dueReceiveJson.data?.payment?.amount}`);

  // Verify Customer & Main Cash in DB
  const customerAfterDue = await Customer.findById(customer._id);
  const mainCashAfterDue = await Account.findById(mainCash._id);

  console.log("\n[Verification: Customer Balances After Due Collection]");
  console.log(`  • Former salesDue : ৳${customer.salesDue.toLocaleString("en-IN")}`);
  console.log(`  • Payment Amount  : ৳1,376`);
  console.log(`  • New salesDue    : ৳${customerAfterDue.salesDue.toLocaleString("en-IN")}`);
  if (customerAfterDue.salesDue !== 20000) {
    throw new Error(`Assertion failed! salesDue expected 20000, got ${customerAfterDue.salesDue}`);
  }
  console.log("  >>> PASS: Customer remaining salesDue is EXACTLY ৳20,000!");

  console.log("\n[Verification: Main Cash Account Balance]");
  console.log(`  • Starting Main Cash : ৳${mainCashBefore.toLocaleString("en-IN")}`);
  console.log(`  • Inflow (+৳1,376)   : ৳${mainCashAfterDue.currentBalance.toLocaleString("en-IN")}`);
  if (mainCashAfterDue.currentBalance !== 51376) {
    throw new Error(`Assertion failed! Main cash expected 51376, got ${mainCashAfterDue.currentBalance}`);
  }
  console.log("  >>> PASS: Main Cash is EXACTLY ৳51,376!");

  // Verify Customer Ledger via API
  console.log("\n[Verification: Party Ledger for Customer ফাহাদ]");
  const custLedgerRes = await fetch(`${BASE_URL}/customers/${customer._id}/ledger`, {
    headers: authHeaders,
  });
  const custLedgerJson = await custLedgerRes.json();
  const custLedgerEntries = custLedgerJson.data?.ledger || [];
  console.log(`Found ${custLedgerEntries.length} entries in Customer Ledger:`);
  custLedgerEntries.forEach((e, idx) => {
    console.log(
      `  ${idx + 1}. [${new Date(e.date).toLocaleDateString()}] ${e.type.padEnd(20)} | Debit: ${String(e.debit).padStart(7)} | Credit: ${String(e.credit).padStart(7)} | Balance: ৳${e.runningBalance.toLocaleString("en-IN")}`
    );
  });
  const finalCustBalance = custLedgerEntries[custLedgerEntries.length - 1]?.runningBalance;
  console.log(`  >>> Final Party Ledger Running Balance: ৳${finalCustBalance?.toLocaleString("en-IN")}`);
  if (finalCustBalance !== 20000) {
    throw new Error(`Party Ledger balance mismatch! Expected 20000, got ${finalCustBalance}`);
  }
  console.log("  >>> PASS: Party Ledger running balance matches salesDue EXACTLY (৳20,000)!");

  // -------------------------------------------------------------------------
  // 4. STEP 2: Record Daily Shop Expense
  // -------------------------------------------------------------------------
  console.log("\n===============================================================================");
  console.log(">>> [STEP 2] Record Daily Shop Expense (৳500 from Main Cash)");
  console.log("===============================================================================");
  console.log(`Shop incurs ৳500 for "ফিড ও বাচ্চা আনলোড লেবার খরচ (Labor Charge)" paid from Main Cash.`);

  const laborCat = await ExpenseCategory.findOne({ name: /Labor/i }) || await ExpenseCategory.findOne();

  const expenseRes = await fetch(`${BASE_URL}/expenses`, {
    method: "POST",
    headers: authHeaders,
    body: JSON.stringify({
      amount: 500,
      expenseFor: "ফিড ও বাচ্চা আনলোড লেবার খরচ (Labor Charge)",
      categoryId: laborCat ? laborCat._id.toString() : null,
      accountId: mainCash._id.toString(),
      accountName: mainCash.accountName,
      paymentTypeName: "Cash",
      note: "Unloading DOC chicks & grower feed bags",
      businessType: "poultry",
    }),
  });
  const expenseJson = await expenseRes.json();
  if (!expenseRes.ok || !expenseJson.success) {
    throw new Error(`Expense creation failed: ${JSON.stringify(expenseJson)}`);
  }
  console.log("✓ POST /api/v1/expenses SUCCESS!");
  console.log(`  Expense Code : ${expenseJson.data?.expenseCode}`);
  console.log(`  Amount       : ৳${expenseJson.data?.amount}`);
  console.log(`  Category     : ${expenseJson.data?.categoryName}`);

  const mainCashAfterExpense = await Account.findById(mainCash._id);
  console.log("\n[Verification: Main Cash Balance After Expense]");
  console.log(`  • Before Expense : ৳51,376`);
  console.log(`  • Outflow        : -৳500`);
  console.log(`  • After Expense  : ৳${mainCashAfterExpense.currentBalance.toLocaleString("en-IN")}`);
  if (mainCashAfterExpense.currentBalance !== 50876) {
    throw new Error(`Assertion failed! Main cash expected 50876, got ${mainCashAfterExpense.currentBalance}`);
  }
  console.log("  >>> PASS: Main Cash is EXACTLY ৳50,876!");

  // -------------------------------------------------------------------------
  // 5. STEP 3: Cash-to-Bank Money Transfer
  // -------------------------------------------------------------------------
  console.log("\n===============================================================================");
  console.log(">>> [STEP 3] Cash-to-Bank Transfer (৳20,000 from Main Cash to Islami Bank)");
  console.log("===============================================================================");
  console.log(`Transferring ৳20,000 from Main Cash (${mainCash.accountNumber}) to Islami Bank (${islamiBank.accountNumber}).`);

  const transferRes = await fetch(`${BASE_URL}/accounts/transfers`, {
    method: "POST",
    headers: authHeaders,
    body: JSON.stringify({
      debitAccountId: mainCash._id.toString(),
      creditAccountId: islamiBank._id.toString(),
      amount: 20000,
      referenceNo: "CASH-DEP-EVE-001",
      note: "Evening cash balance deposit to bank account",
      businessType: "poultry",
    }),
  });
  const transferJson = await transferRes.json();
  if (!transferRes.ok || !transferJson.success) {
    throw new Error(`Money transfer failed: ${JSON.stringify(transferJson)}`);
  }
  console.log("✓ POST /api/v1/accounts/transfers SUCCESS!");
  console.log(`  Transfer Code : ${transferJson.data?.transferCode}`);
  console.log(`  Amount        : ৳${transferJson.data?.amount}`);
  console.log(`  From (Debit)  : ${transferJson.data?.debitAccountName}`);
  console.log(`  To (Credit)   : ${transferJson.data?.creditAccountName}`);

  const mainCashAfterTransfer = await Account.findById(mainCash._id);
  const islamiBankAfterTransfer = await Account.findById(islamiBank._id);

  console.log("\n[Verification: Balances After Transfer]");
  console.log(`  • Main Cash   : ৳50,876 - ৳20,000 = ৳${mainCashAfterTransfer.currentBalance.toLocaleString("en-IN")}`);
  console.log(`  • Islami Bank : ৳2,45,000 + ৳20,000 = ৳${islamiBankAfterTransfer.currentBalance.toLocaleString("en-IN")}`);

  if (mainCashAfterTransfer.currentBalance !== 30876) {
    throw new Error(`Main Cash mismatch! Expected 30876, got ${mainCashAfterTransfer.currentBalance}`);
  }
  if (islamiBankAfterTransfer.currentBalance !== 265000) {
    throw new Error(`Islami Bank mismatch! Expected 265000, got ${islamiBankAfterTransfer.currentBalance}`);
  }
  console.log("  >>> PASS: Main Cash is ৳30,876 and Islami Bank is ৳2,65,000!");

  // Verify Account Books
  console.log("\n[Verification: Main Cash Account Book]");
  const mcBookRes = await fetch(`${BASE_URL}/accounts/${mainCash._id}/book`, { headers: authHeaders });
  const mcBookJson = await mcBookRes.json();
  const mcLedger = mcBookJson.data?.ledger || [];
  console.log(`Main Cash Ledger Entries (${mcLedger.length}):`);
  mcLedger.forEach((e, idx) => {
    console.log(
      `  ${idx + 1}. [${new Date(e.date).toLocaleDateString()}] ${e.type.padEnd(22)} | Debit: ${String(e.debit).padStart(7)} | Credit: ${String(e.credit).padStart(7)} | Balance: ৳${e.runningBalance.toLocaleString("en-IN")}`
    );
  });
  const mcFinalBal = mcLedger[mcLedger.length - 1]?.runningBalance;
  if (mcFinalBal !== 30876) {
    throw new Error(`Main Cash Account Book final balance mismatch! Expected 30876, got ${mcFinalBal}`);
  }
  console.log(`  >>> PASS: Main Cash Account Book ending balance is EXACTLY ৳${mcFinalBal.toLocaleString("en-IN")}`);

  console.log("\n[Verification: Islami Bank Account Book]");
  const ibBookRes = await fetch(`${BASE_URL}/accounts/${islamiBank._id}/book`, { headers: authHeaders });
  const ibBookJson = await ibBookRes.json();
  const ibLedger = ibBookJson.data?.ledger || [];
  console.log(`Islami Bank Ledger Entries (${ibLedger.length}):`);
  ibLedger.forEach((e, idx) => {
    console.log(
      `  ${idx + 1}. [${new Date(e.date).toLocaleDateString()}] ${e.type.padEnd(22)} | Debit: ${String(e.debit).padStart(7)} | Credit: ${String(e.credit).padStart(7)} | Balance: ৳${e.runningBalance.toLocaleString("en-IN")}`
    );
  });
  const ibFinalBal = ibLedger[ibLedger.length - 1]?.runningBalance;
  if (ibFinalBal !== 265000) {
    throw new Error(`Islami Bank Account Book final balance mismatch! Expected 265000, got ${ibFinalBal}`);
  }
  console.log(`  >>> PASS: Islami Bank Account Book ending balance is EXACTLY ৳${ibFinalBal.toLocaleString("en-IN")}`);

  // -------------------------------------------------------------------------
  // 6. STEP 4: Dashboard & Reports Reconciliation
  // -------------------------------------------------------------------------
  console.log("\n===============================================================================");
  console.log(">>> [STEP 4] Dashboard & Reports Reconciliation");
  console.log("===============================================================================");

  // Dashboard Stats
  const dashRes = await fetch(`${BASE_URL}/dashboard/stats`, { headers: authHeaders });
  const dashJson = await dashRes.json();
  if (!dashRes.ok || !dashJson.success) {
    throw new Error(`Dashboard stats failed: ${JSON.stringify(dashJson)}`);
  }
  const dashStats = dashJson.data?.financialStats || dashJson.data?.summaryCards;
  console.log("[1. Dashboard Key Financials]:");
  console.log(`  • Total Sales Amount       : ৳${dashStats?.totalSales?.toLocaleString("en-IN")}`);
  console.log(`  • Total Purchases Amount   : ৳${dashStats?.totalPurchase?.toLocaleString("en-IN") || dashStats?.totalPurchases?.toLocaleString("en-IN")}`);
  console.log(`  • Total Expenses Amount    : ৳${dashStats?.totalExpenses?.toLocaleString("en-IN")}`);
  console.log(`  • Total Customer Sales Due : ৳${dashStats?.salesDue?.toLocaleString("en-IN")}`);
  console.log(`  • Total Supplier Purch Due : ৳${dashStats?.purchaseDue?.toLocaleString("en-IN")}`);

  // Business Summary Report
  const repSummaryRes = await fetch(`${BASE_URL}/reports/summary`, { headers: authHeaders });
  const repSummaryJson = await repSummaryRes.json();
  if (!repSummaryRes.ok || !repSummaryJson.success) {
    throw new Error(`Report summary failed: ${JSON.stringify(repSummaryJson)}`);
  }
  const repData = repSummaryJson.data;
  console.log("\n[2. Executive Business Summary & P/L Report]:");
  console.log(`  • Net Sales                : ৳${repData.salesSummary?.netSales?.toLocaleString("en-IN")}`);
  console.log(`  • Net Purchases            : ৳${repData.purchaseSummary?.netPurchases?.toLocaleString("en-IN")}`);
  console.log(`  • Gross Profit             : ৳${repData.profitAndLoss?.grossProfit?.toLocaleString("en-IN")}`);
  console.log(`  • Total Expenses           : ৳${repData.expenseSummary?.totalExpenses?.toLocaleString("en-IN")}`);
  console.log(`  • Net Profit               : ৳${repData.profitAndLoss?.netProfit?.toLocaleString("en-IN")}`);
  console.log(`  • Net Margin %             : ${repData.profitAndLoss?.netMarginPercentage}%`);
  console.log(`  • Customer Receivable Baki : ৳${repData.ledgerBalances?.customerReceivableBaki?.toLocaleString("en-IN")}`);
  console.log(`  • Supplier Payable Due     : ৳${repData.ledgerBalances?.supplierPayableDue?.toLocaleString("en-IN")}`);
  console.log(`  • Total Stock Valuation    : ৳${repData.inventoryOverview?.stockValuationAtCost?.toLocaleString("en-IN")}`);

  // Parties Due Report
  const partiesDueRes = await fetch(`${BASE_URL}/reports/parties-due`, { headers: authHeaders });
  const partiesDueJson = await partiesDueRes.json();
  if (!partiesDueRes.ok || !partiesDueJson.success) {
    throw new Error(`Parties due report failed: ${JSON.stringify(partiesDueJson)}`);
  }
  const fahadParty = partiesDueJson.data?.receivableCustomers?.find(
    (c) => c.customerCode === "CU-FAHAD-01" || c.name === "ফাহাদ (Fahad Poultry Farm)"
  );
  const kaziParty = partiesDueJson.data?.payableSuppliers?.find(
    (s) => s.supplierCode === "SP0001" || s.name?.includes("Kazi") || s.supplierName?.includes("Kazi")
  );

  console.log("\n[3. Parties Due Ledger Report Check]:");
  console.log(`  • [${fahadParty?.customerCode || 'CU-FAHAD-01'}] ${fahadParty?.name || fahadParty?.customerName} Due : ৳${fahadParty?.salesDue?.toLocaleString("en-IN")}`);
  console.log(`  • [${kaziParty?.supplierCode || 'SP0001'}] ${kaziParty?.name || kaziParty?.supplierName} Due : ৳${kaziParty?.purchaseDue?.toLocaleString("en-IN")}`);

  if (fahadParty?.salesDue !== 20000) {
    throw new Error(`Fahad due in report expected 20000, got ${fahadParty?.salesDue}`);
  }
  if (kaziParty?.purchaseDue !== 1605000) {
    throw new Error(`Kazi Farms due in report expected 1605000, got ${kaziParty?.purchaseDue}`);
  }
  console.log("  >>> PASS: Parties Due Report matches exact ledger dues!");

  console.log("\n===============================================================================");
  console.log("     🎉 EPISODE 4 LIVE AUDIT VERIFICATION COMPLETED WITH 100% SUCCESS!");
  console.log("===============================================================================\n");

  await mongoose.disconnect();
}

runEpisode4().catch((err) => {
  console.error("❌ Episode 4 Audit Failed:", err);
  process.exit(1);
});
