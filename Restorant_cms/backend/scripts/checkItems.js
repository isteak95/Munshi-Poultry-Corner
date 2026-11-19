import mongoose from "mongoose";
import dotenv from "dotenv";
dotenv.config();

import { Item } from "../src/models/item.model.js";
import { Unit } from "../src/models/unit.model.js";

async function run() {
  await mongoose.connect(process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/billing_book_erp");

  const items = await Item.find().populate("unitId");
  console.log("All items currently in DB:");
  for (const it of items) {
    console.log(`- ID: ${it._id} | Code: ${it.itemCode} | Name: "${it.name}" | Unit: "${it.unitId?.name}" (${it.unitId?.shortName}) | Stock: ${it.currentStock}`);
  }

  const units = await Unit.find();
  console.log("\nAll Units:");
  for (const u of units) {
    console.log(`- ID: ${u._id} | Name: "${u.name}" | Short: "${u.shortName}"`);
  }

  await mongoose.disconnect();
}

run();

