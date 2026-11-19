import mongoose from "mongoose";

const customerSchema = new mongoose.Schema(
  {
    customerCode: {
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
    customerName: {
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
    creditLimit: {
      type: Number,
      default: 0,
    },
    locationLink: {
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
      default: "both",
      index: true,
    },
    // Ledger Balances
    // Remaining opening due: shrinks whenever payments / credits are applied to it.
    openingBalance: {
      type: Number,
      default: 0,
    },
    // The ORIGINAL signed opening position (+ = customer owed us, - = customer had a credit).
    // Never consumed by payments - the ledger's first row ("Opening Due" / "Opening Advance")
    // is read from this field instead of being derived backwards from the live balance.
    initialOpeningBalance: {
      type: Number,
    },
    // Opening Advance (প্রারম্ভিক জমা) exactly as entered on the customer form. A record of the input only:
    // the money itself lives in advanceBalance (and is offset against dues like any other advance), and
    // it is mirrored into initialOpeningBalance as a negative amount so the ledger opens with it.
    openingAdvance: {
      type: Number,
      default: 0,
      min: 0,
    },
    salesDue: {
      type: Number,
      default: 0,
    },
    salesReturnDue: {
      type: Number,
      default: 0,
    },
    totalReceived: {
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

// Virtual: Total Receivable Due = max(0, (openingBalance + salesDue) - advanceBalance)
customerSchema.virtual("totalDue").get(function () {
  const rawDue = (this.openingBalance || 0) + (this.salesDue || 0);
  const adv = this.advanceBalance || 0;
  return Math.max(0, Math.round((rawDue - adv) * 100) / 100);
});

// Virtual: Net Surplus Advance Credit
customerSchema.virtual("netAdvance").get(function () {
  const rawDue = (this.openingBalance || 0) + (this.salesDue || 0);
  const adv = this.advanceBalance || 0;
  return Math.max(0, Math.round((adv - rawDue) * 100) / 100);
});

// Sync name and customerName, sanitize and auto-reconcile balances
customerSchema.pre("save", function () {
  if (this.name && !this.customerName) {
    this.customerName = this.name;
  } else if (this.customerName && !this.name) {
    this.name = this.customerName;
  }
  if (this.status) {
    this.status = this.status.charAt(0).toUpperCase() + this.status.slice(1).toLowerCase();
  }

  // Capture the true initial opening position once, BEFORE any sanitising / offsetting below
  if (this.isNew && (this.initialOpeningBalance === undefined || this.initialOpeningBalance === null)) {
    this.initialOpeningBalance = Math.round((Number(this.openingBalance) || 0) * 100) / 100;
  }

  // Universal Balance Auto-Reconcile: Contact cannot have both Due > 0 and Advance > 0
  if (this.openingBalance && this.openingBalance < 0) {
    this.advanceBalance = (this.advanceBalance || 0) + Math.abs(this.openingBalance);
    this.openingBalance = 0;
  }
  if (this.salesDue && this.salesDue < 0) {
    this.advanceBalance = (this.advanceBalance || 0) + Math.abs(this.salesDue);
    this.salesDue = 0;
  }
  const rawDue = (this.openingBalance || 0) + (this.salesDue || 0);
  const adv = this.advanceBalance || 0;
  if (rawDue > 0 && adv > 0) {
    const offset = Math.min(rawDue, adv);
    const opOffset = Math.min(this.openingBalance || 0, offset);
    this.openingBalance = Math.round(((this.openingBalance || 0) - opOffset) * 100) / 100;
    const remainingOffset = offset - opOffset;
    this.salesDue = Math.round(Math.max(0, (this.salesDue || 0) - remainingOffset) * 100) / 100;
    this.advanceBalance = Math.round(Math.max(0, adv - offset) * 100) / 100;
  }
});

export const Customer = mongoose.model("Customer", customerSchema);
