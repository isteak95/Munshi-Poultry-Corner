import mongoose from "mongoose";
import dotenv from "dotenv";
dotenv.config();

async function run() {
  await mongoose.connect(process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/billing_book_erp");
  const customersCol = mongoose.connection.db.collection("customers");

  // Ensure CU0000 has isWalkIn: true
  await customersCol.updateOne(
    { $or: [{ customerCode: "CU0000" }, { name: /walk-in/i }] },
    { $set: { isWalkIn: true } }
  );

  // Unset isWalkIn for any non-walk-in customers like CU0001
  const updateRes = await customersCol.updateMany(
    { customerCode: { $ne: "CU0000" }, name: { $not: /walk-in/i } },
    { $unset: { isWalkIn: "" } }
  );

  console.log("DB update result for non-walk-in customers:", updateRes);

  const all = await customersCol.find({}, { projection: { customerCode: 1, name: 1, isWalkIn: 1 } }).toArray();
  console.log("All customers in DB:", all);

  await mongoose.disconnect();
}

run();

