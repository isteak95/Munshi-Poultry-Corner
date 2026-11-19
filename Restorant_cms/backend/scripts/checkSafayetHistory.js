import mongoose from "mongoose";
import dotenv from "dotenv";
dotenv.config();

import { Account } from "../src/models/account.model.js";
import { CustomerAdvance } from "../src/models/customerAdvance.model.js";
import { Expense } from "../src/models/expense.model.js";
import { MoneyTransfer } from "../src/models/moneyTransfer.model.js";
import { MoneyDeposit } from "../src/models/moneyDeposit.model.js";
import { Purchase } from "../src/models/purchase.model.js";
import { Sale } from "../src/models/sale.model.js";
import { PartyPayment } from "../src/models/partyPayment.model.js";
import { PurchaseReturn } from "../src/models/purchaseReturn.model.js";
import { SalesReturn } from "../src/models/salesReturn.model.js";

async function run() {
  await mongoose.connect(process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/billing_book_erp");
  const account = await Account.findOne({ accountName: "Safayet" });
  const id = account._id;

  const pr = await PurchaseReturn.find({ $or: [{ "payments.accountId": id }, { "payments.accountName": "Safayet" }] });
  console.log("Purchase Returns:", pr.length);

  const sr = await SalesReturn.find({ $or: [{ "payments.accountId": id }, { "payments.accountName": "Safayet" }] });
  console.log("Sales Returns:", sr.length);

  const allPP = await PartyPayment.find({ $or: [{ accountId: id }, { accountName: "Safayet" }] });
  console.log("All PartyPayments:", allPP);

  await mongoose.disconnect();
}

run();

