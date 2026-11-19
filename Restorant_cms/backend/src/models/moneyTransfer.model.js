import mongoose from "mongoose";

const moneyTransferSchema = new mongoose.Schema(
  {
    transferCode: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      index: true,
    },
    transferDate: {
      type: Date,
      default: Date.now,
      required: true,
    },
    debitAccountId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Account",
      required: true,
      index: true,
    },
    debitAccountName: {
      type: String,
      required: true,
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
    referenceNo: {
      type: String,
      default: "",
      trim: true,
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
    // ── Warehouse-to-Warehouse Transfer Tracking ─────────────────────────────
    fromWarehouseId: {
      required: [function () { return this.isNew; }, "Warehouse is required"],
      type: mongoose.Schema.Types.ObjectId,
      ref: "Warehouse",
      default: null,
      index: true,
    },
    fromWarehouseName: {
      type: String,
      default: "",
      trim: true,
    },
    toWarehouseId: {
      required: [function () { return this.isNew; }, "Warehouse is required"],
      type: mongoose.Schema.Types.ObjectId,
      ref: "Warehouse",
      default: null,
      index: true,
    },
    toWarehouseName: {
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

export const MoneyTransfer = mongoose.model("MoneyTransfer", moneyTransferSchema);
