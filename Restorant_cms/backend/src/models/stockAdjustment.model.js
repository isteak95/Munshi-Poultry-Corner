import mongoose from "mongoose";

const stockAdjustmentSchema = new mongoose.Schema(
  {
    referenceNo: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      index: true,
    },
    adjustmentDate: {
      type: Date,
      default: Date.now,
    },
    warehouseId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Warehouse",
      required: true,
    },
    businessType: {
      type: String,
      enum: ["poultry", "medicine", "both"],
      default: "both",
      index: true,
    },
    reasonType: {
      type: String,
      enum: [
        "Normal Adjustment",
        "Poultry Mortality (মুরগি মারা যাওয়া)",
        "Weight Loss / Shrinkage",
        "Expired Medicine (মেয়াদোত্তীর্ণ ওষুধ)",
        "Damaged Goods",
      ],
      default: "Normal Adjustment",
    },
    items: [
      {
        itemId: {
          type: mongoose.Schema.Types.ObjectId,
          ref: "Item",
          required: true,
        },
        itemName: {
          type: String,
          required: true,
        },
        itemCode: {
          type: String,
          default: "",
        },
        quantity: {
          type: Number,
          required: true,
          min: 1,
        },
        unit: {
          type: String,
          default: "Piece",
        },
        type: {
          type: String,
          enum: ["Addition", "Subtraction"],
          default: "Subtraction",
        },
        // Purchase cost per unit at the time of the adjustment (used by Profit & Loss)
        unitCost: {
          type: Number,
          default: 0,
        },
        categoryName: {
          type: String,
          default: "",
        },
        brandName: {
          type: String,
          default: "",
        },
      },
    ],
    totalQuantity: {
      type: Number,
      default: 0,
    },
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
    },
  },
  {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  }
);

export const StockAdjustment = mongoose.model("StockAdjustment", stockAdjustmentSchema);
