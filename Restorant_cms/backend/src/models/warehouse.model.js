import mongoose from "mongoose";

const warehouseSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      trim: true,
      default: function () {
        return this.warehouseName || "";
      },
    },
    warehouseName: {
      type: String,
      trim: true,
      default: function () {
        return this.name || "";
      },
    },
    mobile: {
      type: String,
      default: "",
    },
    email: {
      type: String,
      default: "",
    },
    address: {
      type: String,
      default: "",
    },
    businessType: {
      type: String,
      enum: ["poultry", "medicine", "both"],
      default: "both",
      index: true,
    },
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
  { timestamps: true, toJSON: { virtuals: true }, toObject: { virtuals: true } }
);

warehouseSchema.pre("save", async function () {
  if (this.name && !this.warehouseName) {
    this.warehouseName = this.name;
  }
  if (this.warehouseName && !this.name) {
    this.name = this.warehouseName;
  }
});

export const Warehouse = mongoose.model("Warehouse", warehouseSchema);
