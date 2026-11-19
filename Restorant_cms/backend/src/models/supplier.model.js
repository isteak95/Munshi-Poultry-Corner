import mongoose from "mongoose";

const supplierSchema = new mongoose.Schema(
  {
    supplierCode: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      index: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
    },
    // Backward compatibility alias getter
    supplierName: {
      type: String,
      trim: true,
    },
    mobile: {
      type: String,
      default: "",
      trim: true,
    },
    phone: {
      type: String,
      default: "",
      trim: true,
    },
    email: {
      type: String,
      default: "",
      trim: true,
      lowercase: true,
    },
    gstNumber: {
      type: String,
      default: "",
      trim: true,
    },
    taxNumber: {
      type: String,
      default: "",
      trim: true,
    },
    attachment: {
      type: String,
      default: "",
      trim: true,
    },
    country: {
      type: String,
      default: "Bangladesh",
      trim: true,
    },
    state: {
      type: String,
      default: "Dhaka",
      trim: true,
    },
    city: {
      type: String,
      default: "",
      trim: true,
    },
    postcode: {
      type: String,
      default: "",
      trim: true,
    },
    address: {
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
    // "regular" = feed / medicine company (purchase memos)
    // "big_chick" = Big Chick (বড় মুরগি) supplier: takes the birds recorded on Big Chick vouchers and is
    // accounted like a customer (a Big Chick row is what the supplier OWES us). Same balance fields,
    // same sign: openingBalance + purchaseDue - advanceBalance > 0 => we owe them; < 0 => they owe us.
    supplierType: {
      type: String,
      enum: ["regular", "big_chick"],
      default: "regular",
      index: true,
    },
    // Ledger Balances
    // Remaining opening payable: shrinks whenever payments / credits are applied to it.
    openingBalance: {
      type: Number,
      default: 0,
    },
    // The ORIGINAL signed opening position (+ = we owed the supplier, - = supplier owed us).
    // Never consumed by payments; the ledger's first row is read from here.
    initialOpeningBalance: {
      type: Number,
    },
    purchaseDue: {
      type: Number,
      default: 0,
    },
    purchaseReturnDue: {
      type: Number,
      default: 0,
    },
    totalPaid: {
      type: Number,
      default: 0,
    },
    advanceBalance: {
      type: Number,
      default: 0,
    },
    status: {
      type: String,
      enum: ["Active", "Inactive", "active", "inactive"],
      default: "Active",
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
      index: true,
    },
  },
  {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  }
);

// Virtual: Total Payable Due = max(0, (openingBalance + purchaseDue) - advanceBalance)
supplierSchema.virtual("totalDue").get(function () {
  const rawDue = (this.openingBalance || 0) + (this.purchaseDue || 0);
  const adv = this.advanceBalance || 0;
  return Math.max(0, Math.round((rawDue - adv) * 100) / 100);
});

// Virtual: Net Surplus Advance Credit with Supplier
supplierSchema.virtual("netAdvance").get(function () {
  const rawDue = (this.openingBalance || 0) + (this.purchaseDue || 0);
  const adv = this.advanceBalance || 0;
  return Math.max(0, Math.round((adv - rawDue) * 100) / 100);
});

// Sync name and supplierName, sanitize and auto-reconcile balances
supplierSchema.pre("save", function () {
  if (this.name && !this.supplierName) {
    this.supplierName = this.name;
  } else if (this.supplierName && !this.name) {
    this.name = this.supplierName;
  }
  if (this.status) {
    this.status = this.status.charAt(0).toUpperCase() + this.status.slice(1).toLowerCase();
  }

  // Capture the true initial opening position once, BEFORE any sanitising / offsetting below
  if (this.isNew && (this.initialOpeningBalance === undefined || this.initialOpeningBalance === null)) {
    this.initialOpeningBalance = Math.round((Number(this.openingBalance) || 0) * 100) / 100;
  }

  // Universal Balance Auto-Reconcile: Supplier cannot have both Due > 0 and Advance > 0
  if (this.openingBalance && this.openingBalance < 0) {
    this.advanceBalance = (this.advanceBalance || 0) + Math.abs(this.openingBalance);
    this.openingBalance = 0;
  }
  if (this.purchaseDue && this.purchaseDue < 0) {
    this.advanceBalance = (this.advanceBalance || 0) + Math.abs(this.purchaseDue);
    this.purchaseDue = 0;
  }
  const rawDue = (this.openingBalance || 0) + (this.purchaseDue || 0);
  const adv = this.advanceBalance || 0;
  if (rawDue > 0 && adv > 0) {
    const offset = Math.min(rawDue, adv);
    const opOffset = Math.min(this.openingBalance || 0, offset);
    this.openingBalance = Math.round(((this.openingBalance || 0) - opOffset) * 100) / 100;
    const remainingOffset = offset - opOffset;
    this.purchaseDue = Math.round(Math.max(0, (this.purchaseDue || 0) - remainingOffset) * 100) / 100;
    this.advanceBalance = Math.round(Math.max(0, adv - offset) * 100) / 100;
  }
});

export const Supplier = mongoose.model("Supplier", supplierSchema);
