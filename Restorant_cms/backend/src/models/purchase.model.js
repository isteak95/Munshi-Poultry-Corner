import mongoose from "mongoose";

const purchaseItemSchema = new mongoose.Schema({
  itemId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Item",
    required: true,
  },
  itemName: {
    type: String,
    required: true,
    trim: true,
  },
  itemCode: {
    type: String,
    default: "",
    trim: true,
  },
  unitName: {
    type: String,
    default: "Piece",
    trim: true,
  },
  brandName: {
    type: String,
    default: "",
    trim: true,
  },
  categoryName: {
    type: String,
    default: "",
    trim: true,
  },
  // Stock of this product in the purchase warehouse BEFORE this purchase was received
  previousStock: {
    type: Number,
    default: 0,
  },
  lotNumber: {
    type: String,
    default: "",
    trim: true,
  },
  expiryDate: {
    type: Date,
    default: null,
  },
  quantity: {
    type: Number,
    required: true,
    min: 0.001,
    default: 1,
  },
  purchasePrice: {
    type: Number,
    required: true,
    default: 0,
  },
  discountType: {
    type: String,
    enum: ["Percentage", "Fixed"],
    default: "Percentage",
  },
  discount: {
    type: Number,
    default: 0,
  },
  taxId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Tax",
    default: null,
  },
  taxName: {
    type: String,
    default: "",
    trim: true,
  },
  taxPercentage: {
    type: Number,
    default: 0,
  },
  taxAmount: {
    type: Number,
    default: 0,
  },
  unitCost: {
    type: Number,
    default: 0,
  },
  totalAmount: {
    type: Number,
    required: true,
    default: 0,
  },
});

const purchasePaymentSchema = new mongoose.Schema(
  {
    paymentCode: {
      type: String,
      required: true,
      trim: true,
    },
    paymentDate: {
      type: Date,
      default: Date.now,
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
    adminId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
      index: true,
    },
    createdBy: {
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
  { timestamps: true }
);

const purchaseSchema = new mongoose.Schema(
  {
    purchaseCode: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      index: true,
    },
    referenceNo: {
      type: String,
      default: "",
      trim: true,
    },
    purchaseDate: {
      type: Date,
      default: Date.now,
      index: true,
    },
    supplierId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Supplier",
      required: true,
      index: true,
    },
    supplierName: {
      type: String,
      required: true,
      trim: true,
    },
    warehouseId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Warehouse",
      required: true,
      index: true,
    },
    warehouseName: {
      type: String,
      default: "",
      trim: true,
    },
    businessType: {
      type: String,
      enum: ["poultry", "medicine", "both"],
      default: "poultry",
      index: true,
    },
    purchaseStatus: {
      type: String,
      enum: ["Received", "Pending", "Ordered"],
      default: "Received",
      index: true,
    },
    items: [purchaseItemSchema],
    totalQuantity: {
      type: Number,
      default: 0,
    },
    subtotal: {
      type: Number,
      default: 0,
    },
    otherCharges: {
      type: Number,
      default: 0,
    },
    otherChargesTaxId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Tax",
      default: null,
    },
    otherChargesTaxPercentage: {
      type: Number,
      default: 0,
    },
    otherChargesTaxAmount: {
      type: Number,
      default: 0,
    },
    discountOnAll: {
      type: Number,
      default: 0,
    },
    discountOnAllType: {
      type: String,
      enum: ["Percentage", "Fixed"],
      default: "Fixed",
    },
    discountOnAllAmount: {
      type: Number,
      default: 0,
    },
    roundOff: {
      type: Number,
      default: 0,
    },
    grandTotal: {
      type: Number,
      required: true,
      default: 0,
    },
    paidAmount: {
      type: Number,
      default: 0,
    },
    dueAmount: {
      type: Number,
      default: 0,
    },
    // Part of paidAmount settled from the supplier's balance (due payment / advance / return
    // credit) instead of a payment row on this memo. Allocation only - it never moves cash.
    balanceAdjusted: {
      type: Number,
      default: 0,
    },
    paymentStatus: {
      type: String,
      enum: ["Paid", "Partial", "Unpaid"],
      default: "Unpaid",
      index: true,
    },
    payments: [purchasePaymentSchema],
    note: {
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
      index: true,
    },
  },
  {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  }
);

// Backward-compatible virtuals for supplier & warehouse aliases
purchaseSchema.virtual("supplier").get(function () {
  return this.supplierId;
});
purchaseSchema.virtual("warehouse").get(function () {
  return this.warehouseId;
});

export const Purchase = mongoose.model("Purchase", purchaseSchema);
