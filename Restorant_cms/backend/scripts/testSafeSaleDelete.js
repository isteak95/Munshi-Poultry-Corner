import mongoose from "mongoose";
import { User } from "../src/models/user.model.js";
import { Customer } from "../src/models/customer.model.js";
import { Item } from "../src/models/item.model.js";
import { Warehouse } from "../src/models/warehouse.model.js";
import { Account } from "../src/models/account.model.js";
import { Sale } from "../src/models/sale.model.js";
import { PartyPayment } from "../src/models/partyPayment.model.js";

async function run() {
  await mongoose.connect("mongodb://127.0.0.1:27017/billing_book_erp");
  console.log("===============================================================================");
  console.log("       TESTING SAFE SALE DELETION & ATOMIC TRANSACTION ROLLBACK               ");
  console.log("===============================================================================\n");

  // Get Admin token
  const loginRes = await fetch("http://localhost:5000/api/v1/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "admin@gmail.com", password: "123456" }),
  });
  const loginData = await loginRes.json();
  const token = loginData.data.token;

  // 1. Pick test customer, warehouse, item, account
  let warehouse = await Warehouse.findOne({ status: "Active" });
  if (!warehouse) warehouse = await Warehouse.findOne({});

  let customer = await Customer.findOne({ customerName: { $regex: /fahad/i } });
  if (!customer) customer = await Customer.findOne({});

  let item = await Item.findOne({ currentStock: { $gt: 20 } });
  if (!item) item = await Item.findOne({});

  let account = await Account.findOne({ status: "Active" });

  console.log(`Using Customer: ${customer.name || customer.customerName} (ID: ${customer._id})`);
  console.log(`Using Item: ${item.name || item.itemName} (ID: ${item._id})`);
  console.log(`Using Account: ${account.accountName} (ID: ${account._id})`);

  // Give customer a temporary advance balance of 500 for testing advance adjustment refund
  const initialCustomerAdvance = customer.advanceBalance || 0;
  customer.advanceBalance = initialCustomerAdvance + 500;
  await customer.save();

  // Snapshot BEFORE sale creation
  const stockBeforeSale = item.currentStock;
  const custDueBeforeSale = customer.salesDue;
  const custAdvanceBeforeSale = customer.advanceBalance;
  const accBalBeforeSale = account.currentBalance;

  console.log("\n>>> [1] SNAPSHOT BEFORE SALE CREATION:");
  console.log(`  - Item Stock:        ${stockBeforeSale}`);
  console.log(`  - Customer salesDue: ${custDueBeforeSale}`);
  console.log(`  - Customer Advance:  ${custAdvanceBeforeSale}`);
  console.log(`  - Account Balance:   ${accBalBeforeSale}`);

  // 2. Create a test sale
  const salePayload = {
    customerId: customer._id,
    warehouseId: warehouse._id,
    salesDate: new Date(),
    salesStatus: "Final",
    businessType: "poultry",
    items: [
      {
        itemId: item._id,
        itemName: item.name || item.itemName,
        quantity: 5,
        unitPrice: 100,
        subTotal: 500,
      },
    ],
    grandTotal: 500,
    paidAmount: 200, // 200 paid in cash into account
    paymentTypeId: null,
    paymentTypeName: "Cash",
    accountId: account._id,
    accountName: account.accountName,
    adjustAdvance: true, // 300 remaining will adjust from advance
  };

  const createRes = await fetch("http://localhost:5000/api/v1/sales", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(salePayload),
  });
  const createData = await createRes.json();
  if (!createData.success) {
    throw new Error(`Failed to create test sale: ${createData.message}`);
  }
  const createdSale = createData.data;
  console.log(`\n>>> [2] SALE CREATED: ${createdSale.salesCode} (ID: ${createdSale._id})`);
  console.log(`  - Grand Total:     ৳${createdSale.grandTotal}`);
  console.log(`  - Cash Paid:       ৳${createdSale.paidAmount}`);
  console.log(`  - Advance Adjusted:৳${createdSale.advanceAdjusted}`);
  console.log(`  - Due Amount:      ৳${createdSale.dueAmount}`);

  // Fetch updated states
  const itemAfterSale = await Item.findById(item._id);
  const custAfterSale = await Customer.findById(customer._id);
  const accAfterSale = await Account.findById(account._id);

  console.log("\n>>> [3] STATE AFTER SALE CREATION (IMPACTED):");
  console.log(`  - Item Stock:        ${itemAfterSale.currentStock} (Decreased by -5)`);
  console.log(`  - Customer salesDue: ${custAfterSale.salesDue}`);
  console.log(`  - Customer Advance:  ${custAfterSale.advanceBalance} (Decreased by -${createdSale.advanceAdjusted})`);
  console.log(`  - Account Balance:   ${accAfterSale.currentBalance} (Increased by +${createdSale.paidAmount})`);

  // Verify PartyPayment exists
  const partyPayments = await PartyPayment.find({ referenceInvoiceNo: createdSale.salesCode });
  console.log(`  - Linked PartyPayments: ${partyPayments.length} records`);

  // 3. Now execute DELETE /api/v1/sales/:id
  console.log(`\n>>> [4] EXECUTING SAFE DELETE on ${createdSale.salesCode}...`);
  const delRes = await fetch(`http://localhost:5000/api/v1/sales/${createdSale._id}`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${token}` },
  });
  const delData = await delRes.json();
  if (!delData.success) {
    throw new Error(`Delete failed: ${delData.message}`);
  }
  console.log(`✓ Backend Response: ${delData.message}`);

  // 4. Verify Database State AFTER Deletion
  const itemAfterDel = await Item.findById(item._id);
  const custAfterDel = await Customer.findById(customer._id);
  const accAfterDel = await Account.findById(account._id);
  const saleAfterDel = await Sale.findById(createdSale._id);
  const partyPaymentsAfterDel = await PartyPayment.find({ referenceInvoiceNo: createdSale.salesCode });

  console.log("\n>>> [5] VERIFYING REVERSAL & ROLLBACK MATH:");
  console.log(`  - Sale Doc exists?       ${saleAfterDel ? "YES (FAIL)" : "NO (DELETED)"}`);
  console.log(`  - PartyPayments count:   ${partyPaymentsAfterDel.length} (Expected 0)`);
  console.log(`  - Item Stock Reverted:   ${itemAfterDel.currentStock} (Expected ${stockBeforeSale})`);
  console.log(`  - Customer Due Reverted: ${custAfterDel.salesDue} (Expected ${custDueBeforeSale})`);
  console.log(`  - Advance Re-funded:     ${custAfterDel.advanceBalance} (Expected ${custAdvanceBeforeSale})`);
  console.log(`  - Account Bal Reverted:  ${accAfterDel.currentBalance} (Expected ${accBalBeforeSale})`);

  let allPassed = true;
  if (saleAfterDel !== null) {
    console.error("FAIL: Sale was not deleted!");
    allPassed = false;
  }
  if (partyPaymentsAfterDel.length !== 0) {
    console.error("FAIL: PartyPayment records were not cleaned up!");
    allPassed = false;
  }
  if (itemAfterDel.currentStock !== stockBeforeSale) {
    console.error(`FAIL: Item stock mismatch! Expected ${stockBeforeSale}, got ${itemAfterDel.currentStock}`);
    allPassed = false;
  }
  if (custAfterDel.salesDue !== custDueBeforeSale) {
    console.error(`FAIL: Customer salesDue mismatch! Expected ${custDueBeforeSale}, got ${custAfterDel.salesDue}`);
    allPassed = false;
  }
  if (custAfterDel.advanceBalance !== custAdvanceBeforeSale) {
    console.error(`FAIL: Customer advanceBalance mismatch! Expected ${custAdvanceBeforeSale}, got ${custAfterDel.advanceBalance}`);
    allPassed = false;
  }
  if (accAfterDel.currentBalance !== accBalBeforeSale) {
    console.error(`FAIL: Account currentBalance mismatch! Expected ${accBalBeforeSale}, got ${accAfterDel.currentBalance}`);
    allPassed = false;
  }

  // Cleanup temporary advance adjustment on customer
  custAfterDel.advanceBalance = initialCustomerAdvance;
  await custAfterDel.save();

  if (allPassed) {
    console.log("\n===============================================================================");
    console.log("   🎉 PERFECT 100% ROLLBACK VERIFIED: ALL STOCK, DUES & ACCOUNTS BALANCED!     ");
    console.log("===============================================================================\n");
  } else {
    throw new Error("One or more rollback verifications failed!");
  }

  await mongoose.disconnect();
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});

