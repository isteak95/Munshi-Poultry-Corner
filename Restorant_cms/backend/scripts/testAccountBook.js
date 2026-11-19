import mongoose from "mongoose";
import dotenv from "dotenv";
dotenv.config();

import { Account } from "../src/models/account.model.js";
import { Sale } from "../src/models/sale.model.js";
import { Purchase } from "../src/models/purchase.model.js";
import { PartyPayment } from "../src/models/partyPayment.model.js";

async function testBook() {
  await mongoose.connect(process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/billing_book_erp");

  const account = await Account.findOne({ accountName: "Safayet" });
  const id = account._id;

  const entries = [];

  entries.push({
    date: account.createdAt || new Date(),
    type: "Opening Balance",
    category: "Initial",
    code: account.accountNumber,
    description: "Opening Account Balance",
    debit: 0,
    credit: account.openingBalance || 0,
    rawAmount: account.openingBalance || 0,
    note: account.note || "Initial Balance",
  });

  const sales = await Sale.find({
    $or: [{ "payments.accountId": id }, { "payments.accountName": account.accountName }],
  }).select("salesCode salesDate customerName payments");

  for (const s of sales) {
    for (const p of s.payments || []) {
      const isMatched =
        (p.accountId && p.accountId.toString() === id.toString()) ||
        (!p.accountId && p.accountName === account.accountName);

      if (isMatched) {
        entries.push({
          date: p.paymentDate || s.salesDate,
          type: "Sales Payment",
          category: "Sales",
          code: p.paymentCode || s.salesCode,
          description: `Sale to ${s.customerName || "Customer"}`,
          debit: 0,
          credit: Number(p.amount) || 0,
          rawAmount: Number(p.amount) || 0,
          note: p.note || `Memo: ${s.salesCode}`,
        });
      }
    }
  }

  const purchases = await Purchase.find({
    $or: [{ "payments.accountId": id }, { "payments.accountName": account.accountName }],
  }).select("purchaseCode purchaseDate supplierName payments");

  for (const pr of purchases) {
    for (const p of pr.payments || []) {
      const isMatched =
        (p.accountId && p.accountId.toString() === id.toString()) ||
        (!p.accountId && p.accountName === account.accountName);

      if (isMatched) {
        entries.push({
          date: p.paymentDate || pr.purchaseDate,
          type: "Purchase Payment",
          category: "Purchase",
          code: p.paymentCode || pr.purchaseCode,
          description: `Purchase from ${pr.supplierName || "Supplier"}`,
          debit: Number(p.amount) || 0,
          credit: 0,
          rawAmount: -Number(p.amount) || 0,
          note: p.note || `PO: ${pr.purchaseCode}`,
        });
      }
    }
  }

  const existingCodes = new Set(entries.map((e) => e.code));

  const partyPayments = await PartyPayment.find({
    $or: [{ accountId: id }, { accountName: account.accountName }],
  });

  let skippedCount = 0;
  for (const pp of partyPayments) {
    if (existingCodes.has(pp.paymentCode)) {
      skippedCount++;
      continue;
    }
    const isIn = pp.direction === "In";
    entries.push({
      date: pp.paymentDate,
      type: isIn ? "Customer Due Receive" : "Supplier Due Payment",
      category: "Party Due",
      code: pp.paymentCode,
      description: `${isIn ? "Received from" : "Paid to"} ${pp.partyName}`,
      debit: isIn ? 0 : Number(pp.amount) || 0,
      credit: isIn ? Number(pp.amount) || 0 : 0,
      rawAmount: isIn ? Number(pp.amount) || 0 : -Number(pp.amount) || 0,
      note: pp.note || (pp.referenceInvoiceNo ? `Ref: ${pp.referenceInvoiceNo}` : "-"),
    });
  }

  console.log("Total entries in getAccountBook after deduplication:", entries.length);
  console.log("Skipped duplicates from partyPayments:", skippedCount);
  console.log("Safayet account.currentBalance in DB:", account.currentBalance);

  let running = 0;
  entries.sort((a, b) => new Date(a.date) - new Date(b.date));
  entries.forEach((e) => {
    running += e.rawAmount;
  });
  console.log("Running balance calculated in getAccountBook:", running);

  await mongoose.disconnect();
}

testBook();
