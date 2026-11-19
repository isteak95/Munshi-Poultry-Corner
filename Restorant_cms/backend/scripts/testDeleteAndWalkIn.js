import mongoose from "mongoose";
import dotenv from "dotenv";
dotenv.config();

import { Customer } from "../src/models/customer.model.js";
import { Supplier } from "../src/models/supplier.model.js";

async function testLogic() {
  await mongoose.connect(process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/billing_book_erp");

  // 1. Verify Bismillah Poultry Farm (CU0001)
  const bismillah = await Customer.findOne({ customerCode: "CU0001" });
  console.log("Bismillah Customer:", {
    code: bismillah?.customerCode,
    name: bismillah?.name,
    isWalkIn: bismillah?.isWalkIn,
  });
  if (bismillah?.isWalkIn) {
    throw new Error("Bismillah should not have isWalkIn flag!");
  }

  // 2. Verify Walk-in (CU0000)
  const walkin = await Customer.findOne({ customerCode: "CU0000" });
  console.log("Walk-in Customer:", {
    code: walkin?.customerCode,
    name: walkin?.name,
    isWalkIn: walkin?.isWalkIn,
  });

  // 3. Test Create & Delete with 0 balance
  const testCustomer = await Customer.create({
    customerCode: "TEST-TEMP-" + Date.now(),
    name: "Temporary Zero Balance Customer",
    mobile: "01700009999",
    openingBalance: 0,
    salesDue: 0,
  });
  console.log("Created temp customer with 0 balance:", testCustomer.customerCode);
  await Customer.findByIdAndDelete(testCustomer._id);
  console.log("Deleted temp customer successfully!");

  // 4. Test Create & Delete Supplier with 0 balance
  const testSupplier = await Supplier.create({
    supplierCode: "TEST-SUPP-" + Date.now(),
    name: "Temporary Zero Balance Supplier",
    mobile: "01800009999",
    openingBalance: 0,
    purchaseDue: 0,
  });
  console.log("Created temp supplier with 0 balance:", testSupplier.supplierCode);
  await Supplier.findByIdAndDelete(testSupplier._id);
  console.log("Deleted temp supplier successfully!");

  console.log("✅ All checks passed successfully!");
  await mongoose.disconnect();
}

testLogic();

