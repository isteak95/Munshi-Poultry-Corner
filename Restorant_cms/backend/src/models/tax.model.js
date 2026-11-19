import mongoose from "mongoose";

const taxSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
    },
    taxPercentage: {
      type: Number,
      required: true,
      default: 0,
    },
    isGroup: {
      type: Boolean,
      default: false,
    },
    subTaxes: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Tax",
      },
    ],
    status: {
      type: String,
      enum: ["Active", "Inactive"],
      default: "Active",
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
  { timestamps: true }
);

export const Tax = mongoose.model("Tax", taxSchema);
