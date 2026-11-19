import mongoose from "mongoose";
import dotenv from "dotenv";
import jwt from "jsonwebtoken";
dotenv.config();

import { User } from "./src/models/user.model.js";
import { Role } from "./src/models/role.model.js";
import { Customer } from "./src/models/customer.model.js";
import { Sale } from "./src/models/sale.model.js";
import { userHasPermission } from "./src/utils/permissionHelper.js";
import { reconcileContactBalances, reconcileCustomerWithInvoices } from "./src/utils/reconcileHelper.js";

async function runTests() {
  console.log("=== STARTING AUTOMATED RBAC & RECONCILIATION TEST SUITE ===");

  await mongoose.connect(process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/billing_book_erp");

  // TEST 1: RBAC Permission Evaluation
  console.log("\n[TEST 1] Testing RBAC Normalization & Role Permissions...");

  // Mock Admin User
  const adminUser = { roleName: "Admin", permissions: ["all"] };
  if (!userHasPermission(adminUser, "sales", "delete")) {
    throw new Error("Admin should have sales.delete permission!");
  }
  if (!userHasPermission(adminUser, "quotations.delete")) {
    throw new Error("Admin should have quotations.delete permission!");
  }
  console.log("✓ Admin bypass verified: 100% access to all modules and actions");

  // Mock Store Manager User with limited permissions
  const managerUser = {
    roleName: "Store Manager",
    permissions: ["sales_view", "sales_add", "sales_edit", "customers_view", "customers_add"],
  };

  // Manager CAN edit sales
  if (!userHasPermission(managerUser, "sales", "edit")) {
    throw new Error("Store Manager should be allowed to edit sales!");
  }
  if (!userHasPermission(managerUser, "sales.edit")) {
    throw new Error("Store Manager should resolve 'sales.edit' dot variant!");
  }
  console.log("✓ Store Manager granted permission for permitted action: sales_edit");

  // Manager CANNOT delete sales
  if (userHasPermission(managerUser, "sales", "delete")) {
    throw new Error("Store Manager must NOT have sales_delete permission!");
  }
  if (userHasPermission(managerUser, "sales.delete")) {
    throw new Error("Store Manager must NOT resolve 'sales.delete'!");
  }
  if (userHasPermission(managerUser, "quotations", "delete")) {
    throw new Error("Store Manager must NOT have quotations.delete permission!");
  }
  console.log("✓ Store Manager successfully BLOCKED from unauthorized DELETE actions");

  // TEST 2: Customer Due + Advance Auto-Offset Math (3050 due + 10000 advance = 0 due & 6950 advance)
  console.log("\n[TEST 2] Testing Customer Due vs. Advance Auto-Offset Math (3050 due + 10000 advance)...");

  const testCustomer = new Customer({
    customerCode: "TEST_CU_" + Date.now(),
    name: "Auto Offset Verification Contact",
    openingBalance: 3050,
    salesDue: 0,
    advanceBalance: 10000,
  });

  reconcileContactBalances(testCustomer, "customer");

  console.log(`  Opening Balance: ${testCustomer.openingBalance}`);
  console.log(`  Sales Due: ${testCustomer.salesDue}`);
  console.log(`  Total Due: ${testCustomer.totalDue}`);
  console.log(`  Advance Balance: ${testCustomer.advanceBalance}`);
  console.log(`  Net Advance: ${testCustomer.netAdvance}`);

  if (testCustomer.totalDue !== 0) {
    throw new Error(`Expected totalDue to be 0, but got ${testCustomer.totalDue}`);
  }
  if (testCustomer.advanceBalance !== 6950) {
    throw new Error(`Expected advanceBalance to be 6950, but got ${testCustomer.advanceBalance}`);
  }
  console.log("✓ Math Verified: 3,050 Due + 10,000 Advance => EXACTLY ৳ 0.00 Due & ৳ 6,950.00 Advance Credit!");

  // TEST 3: Negative Number Sanitization (Ensure negative dues never exist)
  console.log("\n[TEST 3] Testing Negative Number Sanitization...");
  const negCustomer = new Customer({
    customerCode: "TEST_NEG_" + Date.now(),
    name: "Negative Contact",
    openingBalance: -2500,
    salesDue: 0,
    advanceBalance: 1000,
  });
  reconcileContactBalances(negCustomer, "customer");
  if (negCustomer.openingBalance !== 0 || negCustomer.advanceBalance !== 3500) {
    throw new Error("Negative opening balance was not properly converted to advance!");
  }
  console.log("✓ Negative -৳2,500 converted to positive Advance Credit: ৳ 3,500.00");

  console.log("\n=== ALL RBAC & RECONCILIATION TESTS PASSED 100% SUCCESSFULLY ===");
  process.exit(0);
}

runTests().catch((err) => {
  console.error("Test failed with error:", err);
  process.exit(1);
});

