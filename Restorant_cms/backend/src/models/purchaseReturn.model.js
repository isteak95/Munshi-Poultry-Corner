import mongoose from "mongoose";

const purchaseReturnItemSchema = new mongoose.Schema({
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
  lotNumber: {
    type: String,
    default: "",
    trim: true,
  },
  expiryDate: {
    type: Date,
    default: null,
  },
  reason: {
    type: String,
    default: "",
    trim: true,
  },
  quantity: {
    type: Number,
    required: true,
    min: 0.001,
  },
  purchasePrice: {
    type: Number,
    required: true,
    default: 0,
  },
  discount: {
    type: Number,
    default: 0,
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

const purchaseReturnPaymentSchema = new mongoose.Schema(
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
    returnReason: {
      type: String,
      default: "",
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

const purchaseReturnSchema = new mongoose.Schema(
  {
    returnCode: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      index: true,
    },
    purchaseId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Purchase",
      default: null,
      index: true,
    },
    originalPurchaseCode: {
      type: String,
      default: "",
      trim: true,
    },
    referenceNo: {
      type: String,
      default: "",
      trim: true,
    },
    returnDate: {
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
    returnStatus: {
      type: String,
      enum: ["Return", "Cancel"],
      default: "Return",
      index: true,
    },
    items: [purchaseReturnItemSchema],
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
      default: 0, // Refund received from supplier
    },
    dueAmount: {
      type: Number,
      default: 0, // Return due still pending from supplier
    },
    paymentStatus: {
      type: String,
      enum: ["Paid", "Partial", "Unpaid"],
      default: "Unpaid",
      index: true,
    },
    // Why the goods were returned to the supplier (mandatory in the form, shown on invoice + supplier ledger)
    returnReason: {
      type: String,
      default: "",
      trim: true,
    },
    payments: [purchaseReturnPaymentSchema],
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

export const PurchaseReturn = mongoose.model("PurchaseReturn", purchaseReturnSchema);
