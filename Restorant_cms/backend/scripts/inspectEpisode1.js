import mongoose from "mongoose";
import dotenv from "dotenv";
dotenv.config();

import { Settings } from "../src/models/settings.model.js";
import { Account } from "../src/models/account.model.js";
import { Item } from "../src/models/item.model.js";
import { Supplier } from "../src/models/supplier.model.js";
import { Warehouse } from "../src/models/warehouse.model.js";

async function run() {
  await mongoose.connect(process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/billing_book_erp");

  const settings = await Settings.findOne();
  console.log("=== COMPANY PROFILE ===");
  if (!settings) {
    console.log("No settings document found!");
  } else {
    console.log("Company Name:", settings.companyProfile?.companyName);
    console.log("Poultry Brand:", settings.companyProfile?.poultryBrandName);
    console.log("Proprietor:", settings.companyProfile?.proprietor);
    console.log("Address:", settings.companyProfile?.address);
  }

  const accounts = await Account.find().sort({ createdAt: 1 });
  console.log(`\n=== ACCOUNTS (${accounts.length}) ===`);
  accounts.forEach((a) => {
    console.log(`- [${a.accountNumber}] ${a.accountName} | Opening: ৳${a.openingBalance} | Current: ৳${a.currentBalance} | Status: ${a.status}`);
  });

  const items = await Item.find().sort({ createdAt: 1 });
  console.log(`\n=== ITEMS (${items.length}) ===`);
  items.forEach((i) => {
    console.log(`- [${i.itemCode}] ${i.name} | Stock: ${i.currentStock} | Price: ৳${i.salesPrice} (Purchase: ৳${i.purchasePrice})`);
  });

  const suppliers = await Supplier.find().sort({ createdAt: 1 });
  console.log(`\n=== SUPPLIERS (${suppliers.length}) ===`);
  suppliers.forEach((s) => {
    console.log(`- [${s.supplierCode || s._id}] ${s.name} | Mobile: ${s.mobile} | Purchase Due: ৳${s.purchaseDue} | Total Paid: ৳${s.totalPaid}`);
  });

  const warehouses = await Warehouse.find().sort({ createdAt: 1 });
  console.log(`\n=== WAREHOUSES (${warehouses.length}) ===`);
  warehouses.forEach((w) => {
    console.log(`- [${w._id}] ${w.warehouseName || w.name} (${w.businessType})`);
  });

  await mongoose.disconnect();
}

run().catch((e) => {
  console.error("Error:", e);
  process.exit(1);
});

