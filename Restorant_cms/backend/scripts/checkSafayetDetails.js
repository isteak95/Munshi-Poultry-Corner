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

async function run() {
  await mongoose.connect(process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/billing_book_erp");
  const account = await Account.findOne({ accountName: "Safayet" });
  const id = account._id;

  console.log("Safayet Opening:", account.openingBalance, "Current:", account.currentBalance);

  const advances = await CustomerAdvance.find({ $or: [{ accountId: id }, { accountName: "Safayet" }] });
  console.log("CustomerAdvances:", advances.map(a => ({ code: a.advanceCode, amount: a.amount, customer: a.customerName })));

  const expenses = await Expense.find({ $or: [{ accountId: id }, { accountName: "Safayet" }] });
  console.log("Expenses:", expenses.map(e => ({ code: e.expenseCode, amount: e.amount })));

  const transfers = await MoneyTransfer.find({ $or: [{ debitAccountId: id }, { creditAccountId: id }] });
  console.log("Transfers:", transfers.map(t => ({ code: t.transferCode, amount: t.amount, from: t.debitAccountName, to: t.creditAccountName })));

  const deposits = await MoneyDeposit.find({ $or: [{ debitAccountId: id }, { creditAccountId: id }] });
  console.log("Deposits:", deposits.map(d => ({ code: d.depositCode, amount: d.amount })));

  const partyPayments = await PartyPayment.find({ $or: [{ accountId: id }, { accountName: "Safayet" }] });
  console.log("PartyPayments:", partyPayments.map(p => ({ code: p.paymentCode, dir: p.direction, amount: p.amount, ref: p.referenceInvoiceNo })));

  await mongoose.disconnect();
}

run();

