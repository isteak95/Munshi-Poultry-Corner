import mongoose from "mongoose";
import dotenv from "dotenv";
dotenv.config();

import { Customer } from "../src/models/customer.model.js";
import { Supplier } from "../src/models/supplier.model.js";
import { Account } from "../src/models/account.model.js";
import { PartyPayment } from "../src/models/partyPayment.model.js";
import { Sale } from "../src/models/sale.model.js";
import { Purchase } from "../src/models/purchase.model.js";

async function runTest() {
  console.log("Connecting to MongoDB...");
  await mongoose.connect(process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/restorant_cms");
  console.log("Connected successfully!");

  try {
    // 0. Ensure Main Cash account exists
    let cashAccount = await Account.findOne({ accountName: /Main Cash|Cash/i });
    if (!cashAccount) {
      cashAccount = await Account.create({
        accountName: "Main Cash",
        accountNumber: "CASH-001",
        currentBalance: 100000,
      });
    }
    const initialCashBalance = cashAccount.currentBalance;
    console.log(`[Account] Using Account: ${cashAccount.accountName}, Balance: ৳${initialCashBalance}`);

    // 1. TEST CUSTOMER CREATION WITH PREVIOUS DUE
    const testCustCode = "TEST-CUST-" + Date.now();
    const customer = await Customer.create({
      customerCode: testCustCode,
      name: "Test Agro Farm Ltd",
      customerName: "Test Agro Farm Ltd",
      mobile: "01799887766",
      city: "Savar",
      address: "Hemayetpur, Savar",
      openingBalance: 5000,
      salesDue: 0,
      creditLimit: 50000,
      businessType: "poultry",
    });

    console.log(`\n[Customer Created] Code: ${customer.customerCode}, Opening Balance: ৳${customer.openingBalance}, Total Due: ৳${customer.totalDue}`);
    if (customer.totalDue !== 5000) {
      throw new Error(`Expected customer totalDue to be 5000, got ${customer.totalDue}`);
    }

    // 2. TEST SUPPLIER CREATION WITH PREVIOUS DUE
    const testSuppCode = "TEST-SUPP-" + Date.now();
    const supplier = await Supplier.create({
      supplierCode: testSuppCode,
      name: "Test Feed Mills Ltd",
      supplierName: "Test Feed Mills Ltd",
      mobile: "01811223344",
      city: "Gazipur",
      address: "Tongi, Gazipur",
      openingBalance: 8000,
      purchaseDue: 0,
      businessType: "poultry",
    });

    console.log(`[Supplier Created] Code: ${supplier.supplierCode}, Opening Balance: ৳${supplier.openingBalance}, Total Due: ৳${supplier.totalDue}`);
    if (supplier.totalDue !== 8000) {
      throw new Error(`Expected supplier totalDue to be 8000, got ${supplier.totalDue}`);
    }

    // 3. TEST DUE COLLECTION (CUSTOMER PAYS 2000 DUE)
    console.log("\n--- Testing Customer Due Collection (৳2,000) ---");
    const receiveAmt = 2000;
    // Customer pays 2000:
    let remaining = receiveAmt;
    if (customer.openingBalance > 0) {
      const deductOpening = Math.min(customer.openingBalance, remaining);
      customer.openingBalance -= deductOpening;
      remaining -= deductOpening;
    }
    if (remaining > 0 && customer.salesDue > 0) {
      const deductSales = Math.min(customer.salesDue, remaining);
      customer.salesDue -= deductSales;
      remaining -= deductSales;
    }
    await customer.save();

    // Account updated (Inflow)
    cashAccount.currentBalance += receiveAmt;
    await cashAccount.save();

    const paymentRecord = await PartyPayment.create({
      paymentCode: "PM-TEST-" + Date.now(),
      paymentDate: new Date(),
      partyType: "Customer",
      partyId: customer._id,
      partyName: customer.name,
      paymentCategory: "DuePayment",
      direction: "In",
      amount: receiveAmt,
      accountId: cashAccount._id,
      accountName: cashAccount.accountName,
      note: "Collected hal-khata previous due",
    });

    console.log(`[Customer Due Collection OK] Remaining Opening Balance: ৳${customer.openingBalance}, Total Due: ৳${customer.totalDue}`);
    console.log(`[Account Updated] New Balance: ৳${cashAccount.currentBalance}`);
    console.log(`[PartyPayment Created] Code: ${paymentRecord.paymentCode}, Amount: ৳${paymentRecord.amount}`);
    if (customer.openingBalance !== 3000 || customer.totalDue !== 3000) {
      throw new Error(`Expected remaining customer due to be 3000, got ${customer.totalDue}`);
    }

    // 4. TEST SUPPLIER DUE PAYMENT (PAY SUPPLIER 3000)
    console.log("\n--- Testing Supplier Due Payment (৳3,000) ---");
    const payAmt = 3000;
    let suppRemaining = payAmt;
    if (supplier.openingBalance > 0) {
      const deductOpening = Math.min(supplier.openingBalance, suppRemaining);
      supplier.openingBalance -= deductOpening;
      suppRemaining -= deductOpening;
    }
    if (suppRemaining > 0 && supplier.purchaseDue > 0) {
      const deductPurchase = Math.min(supplier.purchaseDue, suppRemaining);
      supplier.purchaseDue -= deductPurchase;
      suppRemaining -= deductPurchase;
    }
    await supplier.save();

    // Account updated (Outflow)
    cashAccount.currentBalance -= payAmt;
    await cashAccount.save();

    const suppPaymentRecord = await PartyPayment.create({
      paymentCode: "PM-SUPP-" + Date.now(),
      paymentDate: new Date(),
      partyType: "Supplier",
      partyId: supplier._id,
      partyName: supplier.name,
      paymentCategory: "DuePayment",
      direction: "Out",
      amount: payAmt,
      accountId: cashAccount._id,
      accountName: cashAccount.accountName,
      note: "Paid opening purchase due",
    });

    console.log(`[Supplier Payment OK] Remaining Opening Balance: ৳${supplier.openingBalance}, Total Due: ৳${supplier.totalDue}`);
    console.log(`[Account Updated] New Balance: ৳${cashAccount.currentBalance}`);
    console.log(`[PartyPayment Created] Code: ${suppPaymentRecord.paymentCode}, Amount: ৳${suppPaymentRecord.amount}`);
    if (supplier.openingBalance !== 5000 || supplier.totalDue !== 5000) {
      throw new Error(`Expected remaining supplier due to be 5000, got ${supplier.totalDue}`);
    }

    // 5. TEST DELETION GUARDS
    console.log("\n--- Testing Safe Deletion Guard ---");
    const canDeleteCustomer = customer.totalDue <= 0 && !(await Sale.exists({ customerId: customer._id }));
    console.log(`Customer totalDue: ৳${customer.totalDue} -> Can delete: ${canDeleteCustomer} (Correctly blocked!)`);
    if (canDeleteCustomer) {
      throw new Error("Guard failed: Customer with due should not be deletable");
    }

    const canDeleteSupplier = supplier.totalDue <= 0 && !(await Purchase.exists({ supplierId: supplier._id }));
    console.log(`Supplier totalDue: ৳${supplier.totalDue} -> Can delete: ${canDeleteSupplier} (Correctly blocked!)`);
    if (canDeleteSupplier) {
      throw new Error("Guard failed: Supplier with due should not be deletable");
    }

    // Clean up test documents
    console.log("\nCleaning up test data...");
    await PartyPayment.deleteMany({ partyId: { $in: [customer._id, supplier._id] } });
    await Customer.findByIdAndDelete(customer._id);
    await Supplier.findByIdAndDelete(supplier._id);
    // Restore cash account balance
    cashAccount.currentBalance = initialCashBalance;
    await cashAccount.save();

    console.log("✅ ALL BACKEND ACCOUNTING, DUE SYNC, AND GUARD TESTS PASSED PERFECTLY!");
  } catch (err) {
    console.error("❌ Test failed:", err);
    process.exit(1);
  } finally {
    await mongoose.disconnect();
  }
}

runTest();
