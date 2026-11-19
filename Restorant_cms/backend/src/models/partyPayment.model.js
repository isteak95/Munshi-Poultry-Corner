import mongoose from "mongoose";

const partyPaymentSchema = new mongoose.Schema(
  {
    paymentCode: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      index: true,
    },
    paymentDate: {
      type: Date,
      default: Date.now,
    },
    partyType: {
      type: String,
      enum: ["Supplier", "Customer"],
      required: true,
      index: true,
    },
    partyId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
      index: true,
    },
    partyName: {
      type: String,
      required: true,
      trim: true,
    },
    businessType: {
      type: String,
      enum: ["poultry", "medicine", "both"],
      default: "both",
      index: true,
    },
    paymentCategory: {
      type: String,
      enum: [
        "DuePayment",
        "ReturnDuePayment",
        "AdvancePayment",
        "BalanceAdd",
        "BalanceWithdraw",
        "CustomerTransferIn",
        "CustomerTransferOut",
        "SupplierTransferIn", // supplier-to-supplier balance transfer (receiver)
        "SupplierTransferOut", // supplier-to-supplier balance transfer (sender)
        "Discount", // Overall Discount (সার্বিক ছাড়): customer credit only, never touches a cashbox
      ],
      default: "DuePayment",
      index: true,
    },
    direction: {
      type: String,
      enum: ["In", "Out"],
      required: true,
    },
    amount: {
      type: Number,
      required: true,
      min: 0.01,
    },
    relatedPartyId: {
      type: mongoose.Schema.Types.ObjectId,
      default: null,
    },
    relatedPartyName: {
      type: String,
      default: "",
      trim: true,
    },
    // Memo-wise payment of one Big Chick line by a Big Chick Buyer: applied to that line first,
    // anything above its due flows into the buyer's oldest-first allocation
    bigChickId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "BigChick",
      default: null,
      index: true,
    },
    bigChickLine: {
      type: Number,
      default: null,
    },
    transferCode: {
      type: String,
      default: "",
      trim: true,
      index: true,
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
    referenceInvoiceNo: {
      type: String,
      default: "",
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
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
  },
  {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  }
);

export const PartyPayment = mongoose.model("PartyPayment", partyPaymentSchema);
