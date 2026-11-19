import mongoose from "mongoose";

const customerAdvanceSchema = new mongoose.Schema(
  {
    advanceCode: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      index: true,
    },
    advanceDate: {
      type: Date,
      default: Date.now,
      required: true,
    },
    customerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Customer",
      required: true,
      index: true,
    },
    customerName: {
      type: String,
      required: true,
      trim: true,
    },
    amount: {
      type: Number,
      required: true,
      min: 0.01,
    },
    paymentTypeId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "PaymentType",
      default: null,
    },
    paymentTypeName: {
      type: String,
      default: "Cash",
      trim: true,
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
    note: {
      type: String,
      default: "",
      trim: true,
    },
    businessType: {
      type: String,
      enum: ["poultry", "medicine", "both"],
      default: "both",
      index: true,
    },
    createdBy: {
      type: String,
      default: "Administrator",
      trim: true,
    },
    warehouseId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Warehouse",
      default: null,
      index: true,
      required: [function () { return this.isNew; }, "Warehouse is required"],
    },
    warehouseName: {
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
    partyPaymentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "PartyPayment",
      default: null,
    },
  },
  {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  }
);

export const CustomerAdvance = mongoose.model(
  "CustomerAdvance",
  customerAdvanceSchema
);

