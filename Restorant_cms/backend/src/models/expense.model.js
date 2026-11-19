import mongoose from "mongoose";

const expenseSchema = new mongoose.Schema(
  {
    expenseCode: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    expenseDate: {
      type: Date,
      default: Date.now,
      required: true,
    },
    categoryId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "ExpenseCategory",
    },
    categoryName: {
      type: String,
      required: true,
      default: "General Expense",
    },
    warehouseId: {
      required: [function () { return this.isNew; }, "Warehouse is required"],
      type: mongoose.Schema.Types.ObjectId,
      ref: "Warehouse",
    },
    expenseFor: {
      type: String,
      default: "",
      trim: true,
    },
    paymentTypeId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "PaymentType",
    },
    paymentTypeName: {
      type: String,
      default: "Cash",
    },
    accountId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Account",
      default: null,
    },
    accountName: {
      type: String,
      default: "Cash Counter",
      trim: true,
    },
    amount: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
    },
    referenceNo: {
      type: String,
      default: "",
      trim: true,
    },
    note: {
      type: String,
      default: "",
    },
    businessType: {
      type: String,
      enum: ["poultry", "medicine", "both"],
      default: "poultry",
      index: true,
    },
    // ── Link to a Sales Memo (auto-created Vehicle Rent / গাড়ি ভাড়া expense) ──
    // sourceType "SaleTransport" = created and maintained by the sale it belongs to.
    sourceType: {
      type: String,
      default: "",
      trim: true,
    },
    saleId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Sale",
      default: null,
      index: true,
    },
    salesCode: {
      type: String,
      default: "",
      trim: true,
    },
    customerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Customer",
      default: null,
    },
    customerName: {
      type: String,
      default: "",
      trim: true,
    },
    customerCode: {
      type: String,
      default: "",
      trim: true,
    },
    adminId: {
      required: [function () { return this.isNew; }, "Company (adminId) is required"],
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
      index: true,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
    },
  },
  { timestamps: true }
);

export const Expense = mongoose.model("Expense", expenseSchema);
