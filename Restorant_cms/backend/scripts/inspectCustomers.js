import mongoose from "mongoose";
import dotenv from "dotenv";
dotenv.config();

import { Customer } from "../src/models/customer.model.js";

async function run() {
  await mongoose.connect(process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/billing_book_erp");
  const customers = await Customer.find();
  console.log(`Total customers: ${customers.length}`);
  for (const c of customers) {
    console.log(`- [${c.customerCode}] "${c.name}" | Opening: ৳${c.openingBalance} | SalesDue: ৳${c.salesDue} | Advance: ৳${c.advanceBalance} | Mobile: ${c.mobile}`);
  }
  await mongoose.disconnect();
}

run();

