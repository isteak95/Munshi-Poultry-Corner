import mongoose from "mongoose";
import dotenv from "dotenv";
dotenv.config();

import { Customer } from "../src/models/customer.model.js";
import { Supplier } from "../src/models/supplier.model.js";
import { Sale } from "../src/models/sale.model.js";
import { Purchase } from "../src/models/purchase.model.js";
import { PartyPayment } from "../src/models/partyPayment.model.js";

async function verifyLedgerLogic() {
  await mongoose.connect(process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/restorant_cms");

  const customer = await Customer.findOne();
  if (customer) {
    console.log(`Found Customer: ${customer.name || customer.customerName} (${customer.customerCode})`);
    const sales = await Sale.find({ customerId: customer._id });
    const payments = await PartyPayment.find({ partyId: customer._id, partyType: "Customer" });
    console.log(`- Sales: ${sales.length}, Party Payments: ${payments.length}`);
  }

  const supplier = await Supplier.findOne();
  if (supplier) {
    console.log(`Found Supplier: ${supplier.name || supplier.supplierName} (${supplier.supplierCode})`);
    const purchases = await Purchase.find({ supplierId: supplier._id });
    const payments = await PartyPayment.find({ partyId: supplier._id, partyType: "Supplier" });
    console.log(`- Purchases: ${purchases.length}, Party Payments: ${payments.length}`);
  }

  console.log("Ledger verification completed!");
  await mongoose.disconnect();
}

verifyLedgerLogic();

