import mongoose from "mongoose";

const moneyDepositSchema = new mongoose.Schema(
  {
    depositCode: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      index: true,
    },
    depositDate: {
      type: Date,
      default: Date.now,
      required: true,
    },
    referenceNo: {
      type: String,
      default: "",
      trim: true,
    },
    debitAccountId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Account",
      default: null,
      index: true,
    },
    debitAccountName: {
      type: String,
      default: "",
      trim: true,
    },
    creditAccountId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Account",
      required: true,
      index: true,
    },
    creditAccountName: {
      type: String,
      required: true,
      trim: true,
    },
    amount: {
      type: Number,
      required: true,
      min: 0.01,
    },
    note: {
      type: String,
      default: "",
      trim: true,
    },
    businessType: {
      type: String,
      enum: ["poultry", "medicine", "both", "all"],
      default: "both",
      index: true,
    },
    createdBy: {
      type: String,
      default: "Administrator",
      trim: true,
    },
    adminId: {
      required: [function () { return this.isNew; }, "Company (adminId) is required"],
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
      index: true,
    },
    // ── Extended fields for BD Cash Memo ────────────────────────────────────
    sourceName: {
      type: String,
      default: "",
      trim: true,
    },
    paymentType: {
      type: String,
      default: "Cash",
      trim: true,
    },
    warehouseId: {
      required: [function () { return this.isNew; }, "Warehouse is required"],
      type: mongoose.Schema.Types.ObjectId,
      ref: "Warehouse",
      default: null,
      index: true,
    },
    warehouseName: {
      type: String,
      default: "",
      trim: true,
    },
  },
  {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  }
);

export const MoneyDeposit = mongoose.model("MoneyDeposit", moneyDepositSchema);
