import mongoose from "mongoose";
import dotenv from "dotenv";
dotenv.config();

import { Item } from "../src/models/item.model.js";
import { Unit } from "../src/models/unit.model.js";
import { Warehouse } from "../src/models/warehouse.model.js";

async function prepare() {
  await mongoose.connect(process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/billing_book_erp");

  // 1. Get or Create Units
  let unitPis = await Unit.findOne({ name: "পিস" });
  if (!unitPis) {
    unitPis = await Unit.create({ name: "পিস", shortName: "পিস", businessType: "poultry" });
  }

  let unitBasta = await Unit.findOne({ name: "বস্তা" });
  if (!unitBasta) {
    unitBasta = await Unit.create({ name: "বস্তা", shortName: "বস্তা", businessType: "poultry" });
  }

  let unitBotol = await Unit.findOne({ name: "বোতল" });
  if (!unitBotol) {
    unitBotol = await Unit.create({ name: "বোতল", shortName: "বোতল", businessType: "medicine" });
  }

  const defaultWh = await Warehouse.findOne({ businessType: "poultry" }) || await Warehouse.findOne();

  // 2. Ensure Item 1: ব্রয়লার ১ দিনের বাচ্চা (Broiler DOC) (Unit: পিস)
  let item1 = await Item.findOne({
    $or: [
      { name: "ব্রয়লার ১ দিনের বাচ্চা (Broiler DOC)" },
      { itemName: "ব্রয়লার ১ দিনের বাচ্চা (Broiler DOC)" },
      { itemCode: "IT0004" },
      { name: /Day Old Broiler Chicks/i }
    ]
  });

  if (item1) {
    item1.name = "ব্রয়লার ১ দিনের বাচ্চা (Broiler DOC)";
    item1.itemName = "ব্রয়লার ১ দিনের বাচ্চা (Broiler DOC)";
    item1.unitId = unitPis._id;
    await item1.save();
    console.log(`Updated Item 1: ${item1.name} [${item1.itemCode}] - currentStock: ${item1.currentStock}`);
  } else {
    item1 = await Item.create({
      itemCode: "IT0004",
      name: "ব্রয়লার ১ দিনের বাচ্চা (Broiler DOC)",
      itemName: "ব্রয়লার ১ দিনের বাচ্চা (Broiler DOC)",
      unitId: unitPis._id,
      warehouseId: defaultWh?._id,
      purchasePrice: 38,
      salesPrice: 55,
      currentStock: 0,
      businessType: "poultry",
      warehouseStocks: defaultWh ? [{ warehouseId: defaultWh._id, quantity: 0 }] : []
    });
    console.log(`Created Item 1: ${item1.name} [${item1.itemCode}] - currentStock: ${item1.currentStock}`);
  }

  // 3. Ensure Item 2: গ্রোয়ার ফিড ৫০ কেজি (Grower Feed) (Unit: বস্তা)
  let item2 = await Item.findOne({
    $or: [
      { name: "গ্রোয়ার ফিড ৫০ কেজি (Grower Feed)" },
      { itemName: "গ্রোয়ার ফিড ৫০ কেজি (Grower Feed)" },
      { itemCode: "IT-FEED-01" },
      { name: /Grower Feed/i }
    ]
  });

  if (item2) {
    item2.name = "গ্রোয়ার ফিড ৫০ কেজি (Grower Feed)";
    item2.itemName = "গ্রোয়ার ফিড ৫০ কেজি (Grower Feed)";
    item2.unitId = unitBasta._id;
    await item2.save();
    console.log(`Updated Item 2: ${item2.name} [${item2.itemCode}] - currentStock: ${item2.currentStock}`);
  } else {
    item2 = await Item.create({
      itemCode: "IT-FEED-01",
      name: "গ্রোয়ার ফিড ৫০ কেজি (Grower Feed)",
      itemName: "গ্রোয়ার ফিড ৫০ কেজি (Grower Feed)",
      unitId: unitBasta._id,
      warehouseId: defaultWh?._id,
      purchasePrice: 2300,
      salesPrice: 2500,
      currentStock: 0,
      businessType: "poultry",
      warehouseStocks: defaultWh ? [{ warehouseId: defaultWh._id, quantity: 0 }] : []
    });
    console.log(`Created Item 2: ${item2.name} [${item2.itemCode}] - currentStock: ${item2.currentStock}`);
  }

  // 4. Ensure Item 3: রেনামাইসিন ১০০ মি.লি. (Renamycin Vet) (Unit: বোতল)
  let item3 = await Item.findOne({
    $or: [
      { name: "রেনামাইসিন ১০০ মি.লি. (Renamycin Vet)" },
      { itemName: "রেনামাইসিন ১০০ মি.লি. (Renamycin Vet)" },
      { itemCode: "IT0005" },
      { name: /Renamycin Vet/i }
    ]
  });

  if (item3) {
    item3.name = "রেনামাইসিন ১০০ মি.লি. (Renamycin Vet)";
    item3.itemName = "রেনামাইসিন ১০০ মি.লি. (Renamycin Vet)";
    item3.unitId = unitBotol._id;
    await item3.save();
    console.log(`Updated Item 3: ${item3.name} [${item3.itemCode}] - currentStock: ${item3.currentStock}`);
  } else {
    const medWh = await Warehouse.findOne({ businessType: "medicine" }) || defaultWh;
    item3 = await Item.create({
      itemCode: "IT0005",
      name: "রেনামাইসিন ১০০ মি.লি. (Renamycin Vet)",
      itemName: "রেনামাইসিন ১০০ মি.লি. (Renamycin Vet)",
      unitId: unitBotol._id,
      warehouseId: medWh?._id,
      purchasePrice: 210,
      salesPrice: 250,
      currentStock: 0,
      businessType: "medicine",
      warehouseStocks: medWh ? [{ warehouseId: medWh._id, quantity: 0 }] : []
    });
    console.log(`Created Item 3: ${item3.name} [${item3.itemCode}] - currentStock: ${item3.currentStock}`);
  }

  await mongoose.disconnect();
}

prepare().catch(err => {
  console.error("Error:", err);
  process.exit(1);
});

