import mongoose from "mongoose";
import dotenv from "dotenv";
dotenv.config();

import { User } from "../src/models/user.model.js";
import { Role } from "../src/models/role.model.js";
import { Customer } from "../src/models/customer.model.js";
import { Supplier } from "../src/models/supplier.model.js";
import { Item } from "../src/models/item.model.js";
import { Category } from "../src/models/category.model.js";
import { Brand } from "../src/models/brand.model.js";
import { Warehouse } from "../src/models/warehouse.model.js";
import { Sale } from "../src/models/sale.model.js";
import { SalesReturn } from "../src/models/salesReturn.model.js";
import { Purchase } from "../src/models/purchase.model.js";
import { PurchaseReturn } from "../src/models/purchaseReturn.model.js";
import { Account } from "../src/models/account.model.js";
import { Expense } from "../src/models/expense.model.js";
import { ExpenseCategory } from "../src/models/expenseCategory.model.js";
import { Quotation } from "../src/models/quotation.model.js";
import { PartyPayment } from "../src/models/partyPayment.model.js";
import { CustomerAdvance } from "../src/models/customerAdvance.model.js";
import { MoneyDeposit } from "../src/models/moneyDeposit.model.js";
import { MoneyTransfer } from "../src/models/moneyTransfer.model.js";
import { MoneyWithdrawal } from "../src/models/moneyWithdrawal.model.js";
import { StockAdjustment } from "../src/models/stockAdjustment.model.js";
import { StockTransfer } from "../src/models/stockTransfer.model.js";
import { Service } from "../src/models/service.model.js";
import { Unit } from "../src/models/unit.model.js";
import { Tax } from "../src/models/tax.model.js";
import { Variant } from "../src/models/variant.model.js";

async function run() {
  await mongoose.connect(process.env.MONGODB_URI);
  console.log("Connected to MongoDB");

  const primaryAdmin = await User.findOne({ email: "admin@gmail.com" });
  const admin1 = await User.findOne({ email: "isteakahamed56@gmail.com" });
  const admin2 = await User.findOne({ email: "fahad@gmail.com" });
  const staffSafayet = await User.findOne({ email: "safayet@gmail.com" });

  console.log("Found primaryAdmin:", primaryAdmin?._id, primaryAdmin?.email);
  console.log("Found admin1:", admin1?._id, admin1?.email);
  console.log("Found admin2:", admin2?._id, admin2?.email);
  console.log("Found staffSafayet:", staffSafayet?._id, staffSafayet?.email);

  if (primaryAdmin) {
    await User.updateOne({ _id: primaryAdmin._id }, { $set: { adminId: primaryAdmin._id } });
  }

  if (admin1) {
    await User.updateOne({ _id: admin1._id }, { $set: { adminId: admin1._id } });
  }

  if (admin2) {
    await User.updateOne({ _id: admin2._id }, { $set: { adminId: admin2._id } });
  }

  if (staffSafayet && admin1) {
    await User.updateOne(
      { _id: staffSafayet._id },
      { $set: { adminId: admin1._id, createdBy: admin1._id } }
    );
    console.log("Linked Safayet under admin1:", admin1.email);
  }

  const rootAdminId = primaryAdmin?._id;
  if (!rootAdminId) {
    console.error("No primary admin found! Aborting data backfill.");
    process.exit(1);
  }

  const modelsToBackfill = [
    { name: "Customer", model: Customer },
    { name: "Supplier", model: Supplier },
    { name: "Item", model: Item },
    { name: "Category", model: Category },
    { name: "Brand", model: Brand },
    { name: "Warehouse", model: Warehouse },
    { name: "Sale", model: Sale },
    { name: "SalesReturn", model: SalesReturn },
    { name: "Purchase", model: Purchase },
    { name: "PurchaseReturn", model: PurchaseReturn },
    { name: "Account", model: Account },
    { name: "Expense", model: Expense },
    { name: "ExpenseCategory", model: ExpenseCategory },
    { name: "Quotation", model: Quotation },
    { name: "PartyPayment", model: PartyPayment },
    { name: "CustomerAdvance", model: CustomerAdvance },
    { name: "MoneyDeposit", model: MoneyDeposit },
    { name: "MoneyTransfer", model: MoneyTransfer },
    { name: "MoneyWithdrawal", model: MoneyWithdrawal },
    { name: "StockAdjustment", model: StockAdjustment },
    { name: "StockTransfer", model: StockTransfer },
    { name: "Service", model: Service },
    { name: "Unit", model: Unit },
    { name: "Tax", model: Tax },
    { name: "Variant", model: Variant },
  ];

  for (const { name, model } of modelsToBackfill) {
    const res = await model.updateMany(
      { $or: [{ adminId: null }, { adminId: { $exists: false } }] },
      { $set: { adminId: rootAdminId, createdBy: rootAdminId } }
    );
    console.log(`Backfilled ${name}: ${res.modifiedCount} documents assigned to primaryAdmin`);
  }

  console.log("Migration complete!");
  process.exit(0);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});

