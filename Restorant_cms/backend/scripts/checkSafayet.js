import mongoose from "mongoose";
import dotenv from "dotenv";
dotenv.config();

import { Account } from "../src/models/account.model.js";
import { Purchase } from "../src/models/purchase.model.js";
import { Sale } from "../src/models/sale.model.js";
import { PartyPayment } from "../src/models/partyPayment.model.js";
import { Expense } from "../src/models/expense.model.js";

async function run() {
  await mongoose.connect(process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/billing_book_erp");

  const safayet = await Account.findOne({ accountName: "Safayet" });
  console.log("Safayet Account:", safayet);

  const purchases = await Purchase.find({
    $or: [{ "payments.accountId": safayet._id }, { "payments.accountName": "Safayet" }]
  });
  console.log("\nPurchases with Safayet payments:", purchases.length);
  purchases.forEach(p => console.log(`Purchase ${p.purchaseCode}:`, p.payments));

  const sales = await Sale.find({
    $or: [{ "payments.accountId": safayet._id }, { "payments.accountName": "Safayet" }]
  });
  console.log("\nSales with Safayet payments:", sales.length);
  sales.forEach(s => console.log(`Sale ${s.salesCode}:`, s.payments));

  const partyPayments = await PartyPayment.find({
    $or: [{ accountId: safayet._id }, { accountName: "Safayet" }]
  });
  console.log("\nPartyPayments with Safayet:", partyPayments.length);
  partyPayments.forEach(pp => console.log(`PartyPayment ${pp.paymentCode}:`, pp.direction, pp.amount, pp.partyName, pp.referenceInvoiceNo));

  await mongoose.disconnect();
}

run();

