import mongoose from "mongoose";

/**
 * Big Chick (Bird Buyback / Customer Chick Credit)
 * A stand-alone voucher: the shop buys grown birds back from a customer and the net total
 * is CREDITED to that customer's account. It never touches the Cashbox or product stock.
 */
const bigChickRowSchema = new mongoose.Schema(
  {
    description: { type: String, default: "", trim: true }, // Description / Batch / Bird type
    pieces: { type: Number, default: 0, min: 0 },
    weightKg: { type: Number, default: 0, min: 0 },
    rate: { type: Number, default: 0, min: 0 }, // per KG (or per piece when weight is 0)
    charge: { type: Number, default: 0, min: 0 },

// Separate deductions
customerDeduction: {
  type: Number,
  default: 0,
  min: 0,
},

buyerDeduction: {
  type: Number,
  default: 0,
  min: 0,
},

total: { type: Number, default: 0 },
    // "আলাদা রেট": when ON, `rate` is the customer rate and the buyer is charged `buyerRate`.
    // OFF (default / old entries): buyer is charged `total` like before (utils/bigChickRates.js).
    separateRate: { type: Boolean, default: false },
    buyerRate: { type: Number, default: 0, min: 0 },
    buyerTotal: { type: Number, default: 0 }, // (weight||pieces) x buyerRate - charge  (debited to the buyer)
    note: { type: String, default: "", trim: true },
    // Big Chick Supplier who takes this row's birds (debited with `total`) + the day they were sold
    supplierId: { type: mongoose.Schema.Types.ObjectId, ref: "Supplier", default: null, index: true },
    supplierName: { type: String, default: "", trim: true },
    supplierCode: { type: String, default: "", trim: true },
    sellDate: { type: Date, default: null },
  },
  { _id: false }
);

// How each Big Chick Supplier was debited by this voucher (exact reversal on edit / delete)
const supplierAppliedSchema = new mongoose.Schema(
  {
    supplierId: { type: mongoose.Schema.Types.ObjectId, ref: "Supplier" },
    amount: { type: Number, default: 0 },
    fromOpening: { type: Number, default: 0 }, // our payable (opening) reduced
    fromPurchaseDue: { type: Number, default: 0 }, // our payable (purchase due) reduced
    toAdvance: { type: Number, default: 0 }, // added to what the supplier owes us
  },
  { _id: false }
);

// How the credit was distributed, so edit / delete can reverse it exactly
const appliedSaleSchema = new mongoose.Schema(
  {
    saleId: { type: mongoose.Schema.Types.ObjectId, ref: "Sale" },
    salesCode: { type: String, default: "" },
    amount: { type: Number, default: 0 },
  },
  { _id: false }
);

const bigChickSchema = new mongoose.Schema(
  {
    bigChickCode: { type: String, required: true, unique: true, trim: true, index: true },
    bigChickDate: { type: Date, default: Date.now, required: true, index: true },
    warehouseId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Warehouse",
      default: null,
      index: true,
      required: [function () { return this.isNew; }, "Warehouse is required"],
    },
    warehouseName: { type: String, default: "", trim: true },
    customerId: { type: mongoose.Schema.Types.ObjectId, ref: "Customer", required: true, index: true },
    customerName: { type: String, required: true, trim: true },
    customerMobile: { type: String, default: "", trim: true },
    rows: { type: [bigChickRowSchema], default: [] },
    totalPieces: { type: Number, default: 0 },
    totalKg: { type: Number, default: 0 },
    grandTotal: { type: Number, required: true, min: 0.01 },
    note: { type: String, default: "", trim: true },
    applied: {
      toOpening: { type: Number, default: 0 },
      toSales: { type: [appliedSaleSchema], default: [] },
      toAdvance: { type: Number, default: 0 },
    },
    supplierApplied: { type: [supplierAppliedSchema], default: [] },
    supplierIds: { type: [mongoose.Schema.Types.ObjectId], default: [], index: true }, // for fast lookups
    balanceAfter: { type: Number, default: 0 }, // net: >0 due, <0 advance (after this entry)
    businessType: { type: String, enum: ["poultry", "medicine", "both"], default: "poultry", index: true },
    createdByName: { type: String, default: "Administrator", trim: true },
    adminId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
      index: true,
      required: [function () { return this.isNew; }, "Company (adminId) is required"],
    },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null, index: true },
  },
  { timestamps: true, toJSON: { virtuals: true }, toObject: { virtuals: true } }
);

export const BigChick = mongoose.model("BigChick", bigChickSchema);
