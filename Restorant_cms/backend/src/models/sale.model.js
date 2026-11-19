import mongoose from "mongoose";
import { salePaymentType, FROM_BALANCE } from "../utils/salePaymentType.js";

const saleLineItemSchema = new mongoose.Schema(
  {
    // Required for every normal product line. Baby-chick lines are NON-STOCK (sold live, never held as
    // inventory), so they carry no product id - they live on the invoice only by name / qty / price.
    itemId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Item",
      default: null,
      required: function () {
        return !this.isBabyChick;
      },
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
    lotNumber: {
      type: String,
      default: "",
      trim: true,
    },
    expiryDate: {
      type: Date,
      default: null,
    },
    availableStock: {
      type: Number,
      default: 0,
    },
    quantity: {
      type: Number,
      required: true,
      min: 0.001,
    },
    unitPrice: {
      type: Number,
      required: true,
      min: 0,
    },
    discountType: {
      type: String,
      enum: ["Percentage", "Fixed", "PerUnit"],
      default: "Percentage",
    },
    discount: {
      type: Number,
      default: 0,
      min: 0,
    },
    discountPerQty: {
      type: Number,
      default: 0,
      min: 0,
    },
    isBabyChick: {
      type: Boolean,
      default: false,
    },
    categoryName: {
      type: String,
      default: "",
      trim: true,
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
      min: 0,
    },
    taxAmount: {
      type: Number,
      default: 0,
      min: 0,
    },
    unitCost: {
      type: Number,
      default: 0,
      min: 0,
    },
    // TRUE purchase cost per unit of the stock that left the warehouse for this line (FEFO batches).
    // `unitCost` above is the net SELLING price per unit - it must never be used as a cost.
    costPrice: {
      type: Number,
      default: 0,
      min: 0,
    },
    costCaptured: {
      type: Boolean,
      default: false,
    },
    totalAmount: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
    },
  },
  { _id: true }
);

const salePaymentSchema = new mongoose.Schema(
  {
    paymentCode: {
      type: String,
      default: "",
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
    note: {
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
    adjustAdvance: {
      type: Boolean,
      default: false,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    partyPaymentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "PartyPayment",
      default: null,
    },
  },
  { _id: true, timestamps: true }
);

const saleSchema = new mongoose.Schema(
  {
    salesCode: {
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
    salesDate: {
      type: Date,
      default: Date.now,
      required: true,
    },
    dueDate: {
      type: Date,
      default: null,
    },
    challanNote: {
      type: String,
      default: "",
      trim: true,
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
    salesStatus: {
      type: String,
      enum: ["Final", "Quotation"],
      default: "Final",
      index: true,
    },
    quotationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Quotation",
      default: null,
    },
    items: [saleLineItemSchema],
    totalQuantity: {
      type: Number,
      default: 0,
      min: 0,
    },
    subtotal: {
      type: Number,
      default: 0,
      min: 0,
    },
    otherCharges: {
      type: Number,
      default: 0,
      min: 0,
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
    transportFare: {
      type: Number,
      default: 0,
      min: 0,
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
      min: 0,
    },
    birdBuyback: {
      enabled: {
        type: Boolean,
        default: false,
      },
      pieces: {
        type: Number,
        default: 0,
      },
      weightKg: {
        type: Number,
        default: 0,
      },
      rate: {
        type: Number,
        default: 0,
      },
      totalAmount: {
        type: Number,
        default: 0,
      },
      note: {
        type: String,
        default: "",
        trim: true,
      },
    },
    previousDue: {
      type: Number,
      default: 0,
    },
    totalDueAfterSale: {
      type: Number,
      default: 0,
    },
    showBalanceOnPdf: {
      type: Boolean,
      default: true,
    },
    adjustAdvance: {
      type: Boolean,
      default: false,
    },
    // Credit allocated to this memo right now (advance / receipts / surplus) - rebuilt from the ledger
    advanceAdjusted: {
      type: Number,
      default: 0,
    },
    // Print snapshot: advance used when the memo was saved (previousDue / previousAdvance /
    // totalDueAfterSale / remainingAdvance are snapshots of the same moment). Never re-allocated.
    advanceUsedAtSale: {
      type: Number,
      default: null,
    },
    previousAdvance: {
      type: Number,
      default: 0,
    },
    remainingAdvance: {
      type: Number,
      default: 0,
    },
    paidAmount: {
      type: Number,
      default: 0,
      min: 0,
    },
    dueAmount: {
      type: Number,
      default: 0,
      min: 0,
    },
    paymentStatus: {
      type: String,
      enum: ["Paid", "Partial", "Unpaid"],
      default: "Unpaid",
      index: true,
    },
    payments: [salePaymentSchema],
    // Invoice Payment Method (how the memo itself is settled, e.g. "Balance" or "Cash").
    // Kept separate from the method of each cash/bank/bKash adjustment row in `payments`.
    invoicePaymentTypeId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "PaymentType",
      default: null,
    },
    // Only "From Balance" exists (client rule); the cash / bank / bKash part comes from payments[]
    invoicePaymentTypeName: {
      type: String,
      default: FROM_BALANCE,
      trim: true,
    },
    sendSms: {
      type: Boolean,
      default: false,
    },
    note: {
      type: String,
      default: "",
      trim: true,
    },
    termsAndConditions: {
      type: String,
      default: "",
      trim: true,
    },
    hasReturn: {
      type: Boolean,
      default: false,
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

// Virtual for backward compatibility
saleSchema.virtual("customer", {
  ref: "Customer",
  localField: "customerId",
  foreignField: "_id",
  justOne: true,
});

saleSchema.virtual("warehouse", {
  ref: "Warehouse",
  localField: "warehouseId",
  foreignField: "_id",
  justOne: true,
});

// Payment Type shown on the Sale Memo List, exports and ledgers:
// "From Balance" or "<instant payment method> / From Balance" (see utils/salePaymentType.js)
saleSchema.virtual("paymentType").get(function () {
  return salePaymentType(this);
});

export const Sale = mongoose.model("Sale", saleSchema);
