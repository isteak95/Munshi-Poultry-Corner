import mongoose from "mongoose";

const quotationItemSchema = new mongoose.Schema(
  {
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
      enum: ["Percentage", "Fixed"],
      default: "Percentage",
    },
    discount: {
      type: Number,
      default: 0,
      min: 0,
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
    totalAmount: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
    },
  },
  { _id: true }
);

const quotationSchema = new mongoose.Schema(
  {
    quotationCode: {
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
    quotationDate: {
      type: Date,
      default: Date.now,
      required: true,
    },
    expireDate: {
      type: Date,
      default: null,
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
    quotationStatus: {
      type: String,
      enum: ["Quotation", "Converted", "Cancelled"],
      default: "Quotation",
      index: true,
    },
    convertedSaleId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Sale",
      default: null,
    },
    items: [quotationItemSchema],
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

quotationSchema.virtual("customer", {
  ref: "Customer",
  localField: "customerId",
  foreignField: "_id",
  justOne: true,
});

quotationSchema.virtual("warehouse", {
  ref: "Warehouse",
  localField: "warehouseId",
  foreignField: "_id",
  justOne: true,
});

export const Quotation = mongoose.model("Quotation", quotationSchema);
